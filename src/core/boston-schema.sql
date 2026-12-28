CREATE TABLE IF NOT EXISTS boston_contacts_config (
  id uuid PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  logged_by text NOT NULL CHECK (logged_by IN ('dylan_collyge','clarissa_collyge')),
  role text NOT NULL UNIQUE CHECK (role IN ('FATHER','MOTHER','CHILD','STEPMOTHER')),
  name text NOT NULL, numbers text[] NOT NULL CHECK (cardinality(numbers)>0)
);

CREATE TABLE IF NOT EXISTS boston_time_logs (
  id uuid PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  logged_by text NOT NULL CHECK (logged_by IN ('dylan_collyge','clarissa_collyge')),
  log_date date NOT NULL UNIQUE,
  overnight_with text NOT NULL CHECK (overnight_with IN ('US','MOM','OTHER')),
  hours_with_us numeric NOT NULL DEFAULT 0 CHECK (hours_with_us>=0),
  hours_at_school numeric NOT NULL DEFAULT 0 CHECK (hours_at_school>=0),
  hours_with_mom numeric NOT NULL DEFAULT 0 CHECK (hours_with_mom>=0),
  schedule_status text NOT NULL CHECK (schedule_status IN ('NORMAL','EXTRA_TIME_COVERED_FOR_MOM',
    'MOM_CANCELLED_OR_LATE','MOM_SCHEDULE_CHANGE_WITHDRAWN','FATHER_TIME_DENIED','HOLIDAY_SWAP')),
  handoff_notes text, updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (hours_with_us + hours_at_school + hours_with_mom <= 24)
);

CREATE TABLE IF NOT EXISTS boston_comm_logs (
  id uuid PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  logged_by text NOT NULL CHECK (logged_by IN ('dylan_collyge','clarissa_collyge')),
  dedupe_key text NOT NULL UNIQUE, event_timestamp timestamptz NOT NULL,
  comm_type text NOT NULL CHECK (comm_type IN ('CALL','TEXT')),
  pair text NOT NULL CHECK (pair IN ('FATHER_CHILD','CHILD_MOTHER','FATHER_MOTHER','STEPMOTHER_CHILD','STEPMOTHER_MOTHER','OTHER')),
  initiator text NOT NULL CHECK (initiator IN ('FATHER','MOTHER','CHILD','STEPMOTHER','OTHER')),
  recipient text NOT NULL CHECK (recipient IN ('FATHER','MOTHER','CHILD','STEPMOTHER','OTHER')),
  direction text NOT NULL CHECK (direction IN ('INCOMING','OUTGOING')),
  status text NOT NULL CHECK ((comm_type='CALL' AND status IN ('ANSWERED','MISSED','NO_ANSWER_VOICEMAIL','DECLINED_OR_BLOCKED'))
    OR (comm_type='TEXT' AND status IN ('SENT','RECEIVED'))),
  duration_seconds integer NOT NULL DEFAULT 0 CHECK (duration_seconds>=0),
  response_delay_minutes numeric CHECK (response_delay_minutes>=0), was_returned boolean,
  flags text[] NOT NULL DEFAULT '{}', source text NOT NULL CHECK (source IN ('VERIZON_IMPORT','MANUAL')),
  summary_notes text, attachment_url text, CHECK (initiator<>recipient)
);

CREATE TABLE IF NOT EXISTS boston_care_and_incidents (
  id uuid PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  logged_by text NOT NULL CHECK (logged_by IN ('dylan_collyge','clarissa_collyge')),
  event_date date NOT NULL, event_time text,
  entry_type text NOT NULL CHECK (entry_type IN ('SCHEDULE_CHANGE_WITHDRAWN','EXCHANGE_ISSUE',
    'PO_PETITIONER_INITIATED_CONTACT','PO_COMPLIANCE_PROOF','COMMUNICATION_DENIAL','SCHOOL_ACTIVITY',
    'MEDICAL_DENTAL','POSITIVE_MILESTONE','OTHER')),
  who_handled text NOT NULL CHECK (who_handled IN ('FATHER','MOTHER','BOTH','STEPMOTHER')),
  title text NOT NULL, factual_details text NOT NULL, witnesses text,
  linked_comm_id uuid REFERENCES boston_comm_logs(id), attachment_url text
);

CREATE TABLE IF NOT EXISTS boston_expenses (
  id uuid PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  logged_by text NOT NULL CHECK (logged_by IN ('dylan_collyge','clarissa_collyge')),
  expense_date date NOT NULL,
  category text NOT NULL CHECK (category IN ('CLOTHES_SHOES','SCHOOL_SUPPLIES','CELL_PHONE','MEDICAL_DENTAL',
    'FOOD_ACTIVITIES','CHILD_SUPPORT_PAID','LEGAL_DEFENSE','OTHER')),
  description text NOT NULL, amount numeric NOT NULL CHECK (amount>0), vendor text,
  is_shared_decree_expense boolean NOT NULL DEFAULT false,
  mother_owed_pct numeric NOT NULL DEFAULT 0 CHECK (mother_owed_pct BETWEEN 0 AND 100),
  mother_reimbursed_amount numeric NOT NULL DEFAULT 0 CHECK (mother_reimbursed_amount>=0),
  receipt_photo_url text, notes text
);

CREATE TABLE IF NOT EXISTS boston_court_orders (
  id uuid PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  logged_by text NOT NULL CHECK (logged_by IN ('dylan_collyge','clarissa_collyge')),
  doc_type text NOT NULL CHECK (doc_type IN ('DIVORCE_DECREE','PROTECTIVE_ORDER','CHILD_SUPPORT_ORDER','MODIFICATION_FILING','OTHER')),
  title text NOT NULL, case_number text, effective_date date, end_date date,
  status text NOT NULL CHECK (status IN ('ACTIVE','CONTESTED_PENDING','DISMISSED_OR_EXPIRED')),
  terms_json jsonb NOT NULL DEFAULT '{"ordered_monthly_support":600}' CHECK (jsonb_typeof(terms_json)='object'),
  document_text text, file_data_url text, file_name text, CHECK (end_date>=effective_date)
);

CREATE OR REPLACE FUNCTION boston_preserve_origin() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.id, NEW.created_at, NEW.logged_by) IS DISTINCT FROM (OLD.id, OLD.created_at, OLD.logged_by) THEN
    RAISE EXCEPTION 'Original author, ID and creation time are immutable';
  END IF;
  RETURN NEW;
END $$;

DO $$
DECLARE relation text;
BEGIN
  FOREACH relation IN ARRAY ARRAY['boston_contacts_config','boston_time_logs','boston_comm_logs',
    'boston_care_and_incidents','boston_expenses','boston_court_orders']
  LOOP
    EXECUTE format('CREATE OR REPLACE TRIGGER boston_origin BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION boston_preserve_origin()', relation);
  END LOOP;
END $$;
