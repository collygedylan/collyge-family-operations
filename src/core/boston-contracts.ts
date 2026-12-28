export type Actor = 'dylan_collyge' | 'clarissa_collyge';
export type Role = 'FATHER' | 'MOTHER' | 'CHILD' | 'STEPMOTHER';
export type Party = Role | 'OTHER';
export type Pair = 'FATHER_CHILD' | 'CHILD_MOTHER' | 'FATHER_MOTHER' | 'STEPMOTHER_CHILD' | 'STEPMOTHER_MOTHER' | 'OTHER';
export type Status = 'ANSWERED' | 'MISSED' | 'NO_ANSWER_VOICEMAIL' | 'DECLINED_OR_BLOCKED' | 'SENT' | 'RECEIVED';
export type Overnight = 'US' | 'MOM' | 'OTHER';
export type Schedule = 'NORMAL' | 'EXTRA_TIME_COVERED_FOR_MOM' | 'MOM_CANCELLED_OR_LATE' |
  'MOM_SCHEDULE_CHANGE_WITHDRAWN' | 'FATHER_TIME_DENIED' | 'HOLIDAY_SWAP';
export type Category = 'CLOTHES_SHOES' | 'SCHOOL_SUPPLIES' | 'CELL_PHONE' | 'MEDICAL_DENTAL' |
  'FOOD_ACTIVITIES' | 'CHILD_SUPPORT_PAID' | 'LEGAL_DEFENSE' | 'OTHER';
export type IncidentType = 'SCHEDULE_CHANGE_WITHDRAWN' | 'EXCHANGE_ISSUE' | 'PO_PETITIONER_INITIATED_CONTACT' |
  'PO_COMPLIANCE_PROOF' | 'COMMUNICATION_DENIAL' | 'SCHOOL_ACTIVITY' | 'MEDICAL_DENTAL' | 'POSITIVE_MILESTONE' | 'OTHER';
export type DocumentType = 'DIVORCE_DECREE' | 'PROTECTIVE_ORDER' | 'CHILD_SUPPORT_ORDER' | 'MODIFICATION_FILING' | 'OTHER';
type Optional = string | null;
interface Stamp {
  readonly id: string;
  readonly logged_by: Actor;
  readonly created_at: string;
}
export interface Contact extends Stamp {
  role: Role;
  name: string;
  numbers: string[];
}
export interface Day extends Stamp {
  log_date: string;
  overnight_with: Overnight;
  hours_with_us: number;
  hours_at_school: number;
  hours_with_mom: number;
  schedule_status: Schedule;
  handoff_notes: Optional;
  updated_at: string;
}
export interface EventInput {
  event_timestamp: string;
  comm_type: 'CALL' | 'TEXT';
  initiator: Party;
  recipient: Party;
  direction: 'OUTGOING' | 'INCOMING';
  duration_seconds: number;
  status: Status;
  source: 'VERIZON_IMPORT' | 'MANUAL';
  flags: string[];
  summary_notes: Optional;
  attachment_url: Optional;
}
export interface Message extends Stamp, EventInput {
  pair: Pair;
  dedupe_key: string;
  response_delay_minutes: number | null;
  was_returned: boolean | null;
}
export interface Incident extends Stamp {
  event_date: string;
  event_time: Optional;
  entry_type: IncidentType;
  who_handled: 'FATHER' | 'MOTHER' | 'STEPMOTHER' | 'BOTH';
  title: string;
  factual_details: string;
  witnesses: Optional;
  linked_comm_id: Optional;
  attachment_url: Optional;
}
export interface Expense extends Stamp {
  expense_date: string;
  category: Category;
  description: string;
  amount: number;
  vendor: Optional;
  is_shared_decree_expense: boolean;
  mother_owed_pct: number;
  mother_reimbursed_amount: number;
  receipt_photo_url: Optional;
  notes: Optional;
}
export interface Terms {
  ordered_father_overnight_pct: number | null;
  ordered_monthly_support: number;
  mother_medical_school_split_pct: number;
  phone_access_clause: Optional;
  po_communication_carveout_notes: Optional;
  exchange_rules: Optional;
}
export interface Order extends Stamp {
  doc_type: DocumentType;
  title: string;
  case_number: Optional;
  effective_date: Optional;
  end_date: Optional;
  status: 'ACTIVE' | 'CONTESTED_PENDING' | 'DISMISSED_OR_EXPIRED';
  terms_json: Terms;
  document_text: Optional;
  file_data_url: Optional;
  file_name: Optional;
}
export interface Tracker {
  contacts: Contact[];
  days: Day[];
  messages: Message[];
  incidents: Incident[];
  expenses: Expense[];
  orders: Order[];
}
export interface Seed {
  contacts: Pick<Contact, 'role'|'name'|'numbers'>[];
  date: string;
  time: string;
  title: string;
  summary: string;
}
