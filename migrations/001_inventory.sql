BEGIN;

CREATE TABLE inventory_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  top_tab text NOT NULL CHECK (top_tab IN ('TOOLS', 'SUPPLIES', 'HOLIDAY_DECOR')),
  department text NOT NULL CHECK (btrim(department) <> ''),
  department_icon text NOT NULL CHECK (btrim(department_icon) <> ''),
  subcategory text NOT NULL CHECK (btrim(subcategory) <> ''),
  sort_order integer NOT NULL DEFAULT 0,
  UNIQUE (top_tab, department, subcategory)
);

CREATE TABLE inventory_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  primary_category_id uuid NOT NULL REFERENCES inventory_categories(id),
  cross_listed_category_ids uuid[] NOT NULL DEFAULT '{}',
  name text NOT NULL CHECK (btrim(name) <> ''),
  brand text,
  item_number text,
  model_number text,
  upc text,
  qty_on_hand numeric NOT NULL DEFAULT 0 CHECK (qty_on_hand >= 0 AND qty_on_hand < 'Infinity'),
  unit_label text NOT NULL CHECK (unit_label IN (
    'units', 'boxes', 'rolls', 'stakes', 'cords', 'kits', 'tubes', 'cans', 'boards', 'packs'
  )),
  length_ft_each numeric CHECK (length_ft_each >= 0 AND length_ft_each < 'Infinity'),
  total_length_ft numeric GENERATED ALWAYS AS (qty_on_hand * coalesce(length_ft_each, 0)) STORED,
  specs_json jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(specs_json) = 'object'),
  storage_location text NOT NULL DEFAULT 'Wood Shop',
  raw_photo_url text,
  stock_photo_url text,
  photo_status text NOT NULL DEFAULT 'NONE' CHECK (photo_status IN ('NONE', 'QUEUED', 'CLEANING', 'READY', 'USE_RAW')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (array_position(cross_listed_category_ids, primary_category_id) IS NULL)
);

CREATE INDEX inventory_primary_category ON inventory_items (primary_category_id);
CREATE INDEX inventory_cross_listings ON inventory_items USING gin (cross_listed_category_ids);

-- Lock the referenced categories until commit, just as a scalar foreign key would.
CREATE FUNCTION check_inventory_item() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  matched integer;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    NEW.updated_at := now();
  END IF;
  IF cardinality(NEW.cross_listed_category_ids) = 0 THEN
    RETURN NEW;
  END IF;
  PERFORM id FROM inventory_categories
    WHERE id = ANY(NEW.cross_listed_category_ids) FOR KEY SHARE;
  GET DIAGNOSTICS matched = ROW_COUNT;
  IF matched <> cardinality(NEW.cross_listed_category_ids) THEN
    RAISE EXCEPTION 'Cross-listings must be distinct, existing categories' USING ERRCODE = '23503';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER inventory_item_validation BEFORE INSERT OR UPDATE ON inventory_items
  FOR EACH ROW EXECUTE FUNCTION check_inventory_item();

CREATE FUNCTION protect_inventory_category() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.id = OLD.id THEN
    RETURN NULL;
  END IF;
  IF EXISTS (SELECT FROM inventory_items WHERE cross_listed_category_ids @> ARRAY[OLD.id]) THEN
    RAISE EXCEPTION 'Category is still cross-listed' USING ERRCODE = '23503';
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER category_references AFTER DELETE OR UPDATE OF id ON inventory_categories
  FOR EACH ROW EXECUTE FUNCTION protect_inventory_category();

CREATE TABLE projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (btrim(title) <> ''),
  description text,
  status text NOT NULL DEFAULT 'WAITING_ON_SUPPLIES'
    CHECK (status IN ('WAITING_ON_SUPPLIES', 'READY_TO_START', 'IN_PROGRESS', 'COMPLETED')),
  ready_notified_at timestamptz
);

CREATE TABLE project_requirements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  inventory_item_id uuid NOT NULL REFERENCES inventory_items(id),
  required_qty numeric NOT NULL CHECK (required_qty > 0 AND required_qty < 'Infinity'),
  is_consumable boolean NOT NULL DEFAULT true,
  UNIQUE (project_id, inventory_item_id)
);

CREATE INDEX project_requirements_item ON project_requirements (inventory_item_id);

CREATE TABLE inventory_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_type text NOT NULL CHECK (source_type IN ('RAPID_AUDIT', 'SINGLE_PHOTO', 'RECEIPT_SCAN', 'MANUAL_STEPPER')),
  vendor text,
  receipt_image_url text,
  payload_json jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

COMMIT;
