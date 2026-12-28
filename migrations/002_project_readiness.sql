BEGIN;

CREATE FUNCTION "evaluateProjectReadiness"() RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  -- Stock on different items can change concurrently. Serialize decisions before
  -- reading quantities in a fresh READ COMMITTED statement. Allow FK key shares.
  PERFORM id FROM projects
    WHERE status IN ('WAITING_ON_SUPPLIES', 'READY_TO_START')
    ORDER BY id FOR NO KEY UPDATE;

  WITH coverage AS (
    SELECT p.id, CASE WHEN count(r.id) > 0 AND bool_and(i.qty_on_hand >= r.required_qty)
      THEN 'READY_TO_START' ELSE 'WAITING_ON_SUPPLIES' END AS next_status
    FROM projects p
    LEFT JOIN project_requirements r ON r.project_id = p.id
    LEFT JOIN inventory_items i ON i.id = r.inventory_item_id
    WHERE p.status IN ('WAITING_ON_SUPPLIES', 'READY_TO_START')
    GROUP BY p.id
  )
  UPDATE projects p
    SET status = c.next_status,
        ready_notified_at = CASE WHEN c.next_status = 'READY_TO_START' THEN now() END
    FROM coverage c
    WHERE p.id = c.id AND p.status <> c.next_status
      AND p.status IN ('WAITING_ON_SUPPLIES', 'READY_TO_START');
END;
$$;

CREATE FUNCTION refresh_project_readiness() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM "evaluateProjectReadiness"();
  RETURN NULL;
END;
$$;

CREATE TRIGGER stock_readiness AFTER UPDATE OF qty_on_hand ON inventory_items
  FOR EACH STATEMENT EXECUTE FUNCTION refresh_project_readiness();

CREATE TRIGGER requirement_readiness AFTER INSERT OR DELETE OR UPDATE OR TRUNCATE ON project_requirements
  FOR EACH STATEMENT EXECUTE FUNCTION refresh_project_readiness();

-- Notify only for a transition that is still current at commit. Keep titles out
-- of the database-wide channel and resolve them through the project reader.
CREATE FUNCTION emit_project_ready() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT FROM projects WHERE id = NEW.id AND status = 'READY_TO_START'
             AND ready_notified_at = NEW.ready_notified_at) THEN
    PERFORM pg_notify('project_ready', json_build_object(
      'type', 'PROJECT_READY', 'active', true, 'project_id', NEW.id,
      'ready_notified_at', NEW.ready_notified_at
    )::text);
  END IF;
  RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER project_ready_banner AFTER UPDATE ON projects
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
  WHEN (OLD.status = 'WAITING_ON_SUPPLIES' AND NEW.status = 'READY_TO_START')
  EXECUTE FUNCTION emit_project_ready();

COMMIT;
