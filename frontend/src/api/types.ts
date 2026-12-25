/**
 * Wire types, written from backend/app/schemas.py and the routers.
 * Conventions: Decimal arrives as a string ("125000.00"), datetime as ISO 8601, date as "YYYY-MM-DD".
 * Response types are what the server sends; *In / *Patch types are what the SPA may send.
 */

export type Money = string;
export type IsoDateTime = string;
export type IsoDate = string;

export type Role = "admin" | "manager" | "viewer";
export const ROLES: readonly Role[] = ["admin", "manager", "viewer"];

export type Page<T> = { items: T[]; total: number; page: number; page_size: number };
/** Legacy alias of Page. */
export type Paged<T> = Page<T>;

// ------------------------------------------------------------------------------------------------ auth, profile
export type User = {
  id: number;
  username: string;
  email: string;
  role: Role;
  is_active: boolean;
  max_discount_pct: number;
  webhook_url?: string | null;
  full_name?: string | null;
  phone?: string | null;
  last_login_at?: IsoDateTime | null;
  /** Signed in with a temporary password: everything but the password change answers 403. */
  must_change_password?: boolean;
};

/** What GET /api/users/directory tells everyone about a colleague. */
export type Colleague = Pick<User, "id" | "username" | "full_name" | "role" | "is_active">;

export type AuthOut = { user: User };

/** PATCH /api/auth/me. There is deliberately no `role` here: the profile form never sends it. */
export type ProfilePatch = {
  email?: string;
  phone?: string | null;
  full_name?: string | null;
  webhook_url?: string | null;
};

/** `current_password` is left out only while a temporary password is in force. */
export type PasswordChangeIn = { current_password?: string; new_password: string };

/** POST /api/auth/link/check: whose one-time link this is. */
export type AccountLinkInfo = { username: string; full_name: string | null; purpose: "invite" | "reset"; expires_at: IsoDateTime };

export type SessionOut = {
  id: number;
  ip: string | null;
  user_agent: string | null;
  created_at: IsoDateTime;
  last_seen_at: IsoDateTime | null;
  expires_at: IsoDateTime;
  current: boolean;
};

export type WebhookTestOut = { status_code: number; preview: string | null };

export type StatusOk = { status: "ok" };

export type StandPublic = { stand_ui: boolean; company?: string };

// ------------------------------------------------------------------------------------------------------ users
export type UserAdmin = User & {
  clients_count: number;
  open_tasks: number;
  open_sessions: number;
  /** Set while sign-in is paused after too many wrong passwords. */
  locked_until: IsoDateTime | null;
  created_at: IsoDateTime | null;
};

export type UserCreate = {
  username: string;
  email: string;
  role?: Role;
  full_name?: string | null;
  phone?: string | null;
  max_discount_pct?: number;
};

export type UserAdminPatch = {
  email?: string;
  role?: Role;
  is_active?: boolean;
  full_name?: string | null;
  phone?: string | null;
  max_discount_pct?: number;
};

/** The temporary password is shown once and never stored by the SPA. */
export type UserCreated = { user: UserAdmin; temporary_password: string; link_path: string; link_expires_at: IsoDateTime };

// -------------------------------------------------------------------------------------------- clients, notes
export type Client = {
  id: number;
  name: string;
  iin: string;
  phone: string | null;
  email: string | null;
  birth_date?: IsoDate | null;
  owner_id: number;
  created_at: IsoDateTime;
  updated_at: IsoDateTime;
};

export type ClientList = Page<Client>;

export type ClientCreate = { name: string; iin: string; phone?: string | null; email?: string | null; birth_date?: IsoDate | null };
export type ClientUpdate = { name?: string; phone?: string | null; email?: string | null; birth_date?: IsoDate | null };

/** GET /customers/{id}/tax proxies an outside service; its body is not ours to type. */
export type TaxStatus = Record<string, unknown>;

export type Note = { id: number; client_id: number; author_id: number; body: string; created_at: IsoDateTime };

export type DocumentKind = "passport" | "contract" | "receipt" | "other";
export const DOCUMENT_KINDS: readonly DocumentKind[] = ["passport", "contract", "receipt", "other"];

export type ClientDocument = {
  id: number;
  client_id: number;
  filename: string;
  content_type: string;
  size: number;
  kind: string;
  uploaded_by: number;
  created_at: IsoDateTime;
};

// ------------------------------------------------------------------------------------------ catalog, commerce
export type Course = { id: number; code: string; title: string; description: string | null; price_kzt: Money; is_active: boolean };

export type Package = { id: number; code: string; title: string; price_kzt: Money; is_active: boolean; course_ids: number[] };

export type CourseCreate = { code: string; title: string; description?: string | null; price_kzt: Money };
export type CoursePatch = Partial<Omit<CourseCreate, "code">> & { is_active?: boolean };
export type PackageCreate = { code: string; title: string; price_kzt: Money; course_ids: number[] };
export type PackagePatch = Partial<Omit<PackageCreate, "code">> & { is_active?: boolean };

export type EnrollIn = { client_id: number; course_id?: number | null; package_id?: number | null; discount_pct?: number; price_kzt?: Money | null };

export type Enrollment = {
  id: number;
  client_id: number;
  course_id: number;
  contract_id: number | null;
  package_id: number | null;
  price_kzt: Money;
  discount_pct: number;
  created_at: IsoDateTime;
  /** The study group this enrollment has a seat in. */
  group_id: number | null;
  group_name: string | null;
};

// ------------------------------------------------------------------------------------------ schedule
export type Group = {
  id: number;
  name: string;
  course_id: number;
  course_code: string;
  course_title: string;
  teacher: string;
  /** null: an online group. */
  room: string | null;
  capacity: number;
  is_active: boolean;
  members_count: number;
  lessons_total: number;
  lessons_left: number;
  next_lesson_at: IsoDateTime | null;
};

/** `date` (YYYY-MM-DD), `start` and `end` (HH:MM) are Almaty time, ready to show; `starts_at` is UTC. */
export type Lesson = {
  id: number;
  group_id: number;
  group_name: string;
  course_id: number;
  course_title: string;
  teacher: string;
  room: string | null;
  date: string;
  start: string;
  end: string;
  starts_at: IsoDateTime;
  duration_min: number;
  topic: string | null;
  cancelled: boolean;
};

export type GroupMember = {
  enrollment_id: number;
  client_id: number;
  client_name: string;
  contract_id: number | null;
  contract_number: string | null;
  contract_status: ContractStatus | null;
};

/** `hidden_members`: seats of clients that belong to other managers, counted but not named. */
export type GroupDetail = Group & { lessons: Lesson[]; members: GroupMember[]; hidden_members: number };

export type GroupCreate = { course_id: number; name: string; teacher: string; room: string | null; capacity: number };
export type GroupPatch = Partial<Omit<GroupCreate, "course_id">> & { is_active?: boolean };
/** weekdays: 0 = Monday; an empty list is a single lesson on first_date. */
export type LessonSeriesIn = { first_date: string; start: string; duration_min: number; weekdays: number[]; count: number; topic: string | null };
export type LessonPatch = { date?: string; start?: string; duration_min?: number; topic?: string | null; cancelled?: boolean };

export type ContractStatus = "draft" | "active" | "completed" | "cancelled";
export type PaymentStatus = "pending" | "paid" | "failed" | "refunded";
export type InstallmentStatus = "scheduled" | "paid" | "overdue" | "cancelled";

export type ContractCreate = { client_id: number; number: string; enrollment_ids: number[]; discount_pct?: number };

export type Contract = {
  id: number;
  number: string;
  client_id: number;
  status: ContractStatus;
  total_kzt: Money;
  discount_pct: number;
  created_at: IsoDateTime;
  signed_at: IsoDateTime | null;
};

export type InstallmentPlanIn = { months: 3 | 6 | 12; first_due?: IsoDate | null };

export type InstallmentOut = {
  id: number;
  contract_id: number;
  seq: number;
  due_date: IsoDate;
  amount_kzt: Money;
  status: InstallmentStatus;
};

export type Payment = {
  id: number;
  contract_id: number;
  amount_kzt: Money;
  status: PaymentStatus;
  card_last4: string | null;
  external_id?: string | null;
  paid_at: IsoDateTime | null;
};

// ---------------------------------------------------------------------------------------- reports (desk lists)
export type PaymentRow = {
  id: number;
  contract_id: number;
  contract_number: string;
  client_id: number;
  client_name: string;
  amount_kzt: Money;
  status: PaymentStatus;
  card_last4: string | null;
  paid_at: IsoDateTime | null;
  created_at: IsoDateTime;
  refunded_kzt?: Money;
};

export type DueRow = {
  installment_id: number;
  contract_id: number;
  contract_number: string;
  client_id: number;
  client_name: string;
  seq: number;
  due_date: IsoDate;
  amount_kzt: Money;
  overdue: boolean;
};

export type Dashboard = {
  clients_total: number;
  clients_new_30d: number;
  contracts_active: number;
  contracts_draft: number;
  revenue_month_kzt: Money;
  revenue_prev_month_kzt: Money;
  overdue_count: number;
  overdue_kzt: Money;
  revenue_by_month: { month: string; amount_kzt: Money }[];
  top_courses: { code: string; title: string; enrollments: number }[];
  recent_payments: PaymentRow[];
  upcoming: DueRow[];
};

export type ContractRow = {
  id: number;
  number: string;
  client_id: number;
  client_name: string;
  status: ContractStatus;
  total_kzt: Money;
  paid_kzt: Money;
  discount_pct: number;
  created_at: IsoDateTime;
  signed_at: IsoDateTime | null;
  next_due: IsoDate | null;
  overdue: boolean;
  /** Last download for 1C, null when there was none. */
  exported_1c_at: IsoDateTime | null;
};

export type InstallmentRow = {
  id: number;
  seq: number;
  due_date: IsoDate;
  amount_kzt: Money;
  status: InstallmentStatus;
  overdue: boolean;
};
/** Legacy alias of InstallmentRow. */
export type Installment = InstallmentRow;

export type ContractDetail = ContractRow & {
  installments: InstallmentRow[];
  payments: PaymentRow[];
  enrollments: { id: number; course_code: string; course_title: string; price_kzt: Money; discount_pct: number }[];
};

export type PaymentMethod = "cash" | "kaspi" | "card";
export type DeskPaymentIn = { amount_kzt: Money; method: PaymentMethod };

export type PaymentPage = Page<PaymentRow> & { sum_kzt: Money };

// ------------------------------------------------------------------------------------------------- billing
export type RefundIn = { amount_kzt: Money; reason?: string | null };
export type Refund = { id: number; payment_id: number; amount_kzt: Money; reason: string | null; created_by: number; created_at: IsoDateTime };
/** Managers get 403 above this amount (backend MANAGER_REFUND_LIMIT). */
export const MANAGER_REFUND_LIMIT_KZT = 100_000;
export type ShareLink = { url: string };
/** GET /api/public/contracts/{id}: what the client sees by the link, without signing in. */
export type SharedContract = {
  number: string;
  status: ContractStatus;
  signed_at: string | null;
  /** When the link stops working; null on the stand, where links do not expire. */
  expires_at: string | null;
  total_kzt: string;
  discount_pct: number;
  paid_kzt: string;
  client: { name: string } | null;
  courses: { title: string; price_kzt: string }[];
  schedule: { seq: number; due_date: string; amount_kzt: string; status: InstallmentStatus }[];
  school: string;
};

// --------------------------------------------------------------------------------------------------- leads
export type LeadStage = "new" | "contacted" | "trial" | "offer" | "won" | "lost";
export const LEAD_STAGES: readonly LeadStage[] = ["new", "contacted", "trial", "offer", "won", "lost"];

export type Lead = {
  id: number;
  name: string;
  phone: string | null;
  email: string | null;
  source: string;
  stage: LeadStage;
  comment: string | null;
  course_id: number | null;
  owner_id: number;
  client_id: number | null;
  created_at: IsoDateTime;
  updated_at: IsoDateTime;
};

export type LeadCreate = { name: string; phone?: string | null; email?: string | null; source?: string; comment?: string | null; course_id?: number | null };
export type LeadPatch = Partial<LeadCreate> & { stage?: LeadStage };
export type LeadConvertIn = { iin: string; birth_date?: IsoDate | null };
export type LeadFunnel = { stages: Record<LeadStage, number>; created_30d: number; conversion_pct: number | null };

// --------------------------------------------------------------------------------------------------- tasks
export type TaskPriority = "low" | "normal" | "high";
export type TaskStatus = "open" | "done";

export type Task = {
  id: number;
  title: string;
  description: string | null;
  due_date: IsoDate | null;
  priority: TaskPriority;
  status: TaskStatus;
  client_id: number | null;
  client_name: string | null;
  assignee_id: number;
  assignee_name: string | null;
  created_by: number;
  created_at: IsoDateTime;
  completed_at: IsoDateTime | null;
  overdue: boolean;
  comments_count: number;
};

export type TaskCreate = {
  title: string;
  description?: string | null;
  due_date?: IsoDate | null;
  priority?: TaskPriority;
  client_id?: number | null;
  assignee_id?: number | null;
};

export type TaskPatch = {
  title?: string;
  description?: string | null;
  due_date?: IsoDate | null;
  priority?: TaskPriority;
  status?: TaskStatus;
  assignee_id?: number;
};

export type TaskComment = { id: number; task_id: number; author_id: number; author_name: string | null; body: string; created_at: IsoDateTime };

// --------------------------------------------------------------------------------------------------- audit
export type AuditEntry = {
  id: number;
  user_id: number | null;
  username: string | null;
  action: string;
  detail: string | null;
  request_id: string | null;
  created_at: IsoDateTime;
};

export type AuditPage = Page<AuditEntry> & { actions: string[] };

// --------------------------------------------------------------------------------------------------- stand
export type CrmMode = "clean" | "experiment" | "vuln";
/** GET/PATCH /api/stand: crm_mode plus FAULT_* and VULN_* booleans (keys come from the backend). */
export type StandState = Record<string, boolean | string>;
export type StandPatch = { crm_mode?: CrmMode } & Record<string, boolean | string | undefined>;

export type SimulateScenario = {
  id: string;
  title_ru: string;
  title_en: string;
  description_ru: string;
  description_en: string;
  attack: string;
  default_events: number;
  max_events: number;
};

export type SimulateResult = { scenario: string; attack: string; events: number; request_ids: string[]; shipped: boolean };

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "HEAD" | "OPTIONS";

export type CustomLogIn = {
  message: string;
  level?: "info" | "warning" | "error";
  method?: HttpMethod;
  path?: string;
  status_code?: number;
  action?: string;
  attack?: string | null;
  client_ip?: string | null;
  user_id?: string | null;
  query?: string | null;
  body?: string | null;
  user_agent?: string | null;
  count?: number;
  extra?: Record<string, string | number | boolean | null> | null;
};

// ------------------------------------------------------------------------------------------ assignments (DL)
/** One artifact JSON written by a notebook; null = "not run yet" (missing or unreadable file). */
export type Artifact<T> = { generated_at: string; data: T } | null;

export type DlArtifactName = "audit" | "splits" | "baselines" | "mlp" | "test_metrics" | "leakage";
export const DL_ARTIFACT_NAMES: readonly DlArtifactName[] = ["audit", "splits", "baselines", "mlp", "test_metrics", "leakage"];

/** GET /api/deep-learning/results: every whitelisted artifact by name. Inner shapes belong to the assignment page. */
export type DlResults = Record<DlArtifactName, Artifact<unknown>>;

/** GET /api/deep-learning/assignment-2: plain JSON written by the notebooks, without an envelope. */
export type Dl2Results = Record<"part1" | "part2", unknown>;

// ------------------------------------------------------------------------------------- security / ML (W6)
/**
 * Mirrors backend/app/ml/contract.py (anomaly scoring of the CRM's own requests, PLAN.md decision 6).
 * Bounds of every field live in api/ml.ts (ML_BOUNDS) and must match the pydantic Field constraints.
 */
/** `authenticated`: a verified session whose role the middleware does not know; `anonymous`: no session. */
export type MlRole = Role | "authenticated" | "anonymous";
export type MlBand = "low" | "medium" | "high";

/** One finished request of the CRM. No personal data: no raw path, query, body, user id or address. */
export type RequestFeatures = {
  method: HttpMethod;
  /** Route template ("/api/customers/{client_id}") or "<unmatched>"; never a raw path. 1..200 chars. */
  route: string;
  /** HTTP status sent to the client, integer 100..599. */
  status: number;
  /** Milliseconds to response start, 0..3 600 000 (float). */
  latency_ms: number;
  /** Content-Length of the response, integer 0..10 GiB. */
  response_bytes: number;
  role: MlRole;
  /** Hour of the request in UTC, integer 0..23 (Almaty is UTC+5). */
  hour: number;
};

/** Share of the anomaly distance explained by one feature, 0..1. */
export type FeatureContribution = { name: string; contribution: number };

/** POST /api/ml/score */
export type ScoreResult = {
  /** 0..1 */
  score: number;
  band: MlBand;
  top_features: FeatureContribution[];
  model_id: string;
  model_version: string;
  latency_ms: number;
};

/** One buffered request with its score; request_id joins it with the ECS line (trace.id). */
export type ScoredRequest = {
  request_id: string | null;
  /** ISO datetime */
  at: string;
  features: RequestFeatures;
  score: number;
  band: MlBand;
  top_features: FeatureContribution[];
};

/** Body of POST /api/ml/score/recent; limit 1..500, default 50. */
export type ScoreRecentRequest = { limit?: number };

/** POST /api/ml/score/recent: items most anomalous first. */
export type RecentScoresResult = {
  items: ScoredRequest[];
  buffer_size: number;
  model_id: string;
  model_version: string;
  latency_ms: number;
};

/** GET /api/ml/status: always 200; a broken model shows as loaded=false with load_error "<kind>: <message>". */
export type MlStatus = {
  model_id: string | null;
  version: string | null;
  feature_version: string;
  features: string[];
  loaded: boolean;
  load_error: string | null;
  buffer_size: number;
  buffer_capacity: number;
  timeout_ms: number;
  max_concurrency: number;
};
