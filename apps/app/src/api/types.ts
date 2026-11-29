// Mirrors the BFF response shapes (apps/bff/src/routes). Keep in sync until shared types are extracted.

export interface Me {
  sub: string;
  name?: string;
  email?: string;
  preferredUsername?: string;
}

export type ConnectionStatus =
  | { status: "disconnected" }
  | { status: "pending"; login: string }
  | { status: "awaiting_claim" }
  | {
      status: "connected";
      loginName: string;
      displayName: string | null;
      server: string;
      /** Set only when an anonymous embedded flow completes — the einring session token. */
      sessionToken?: string;
    };

/** `flow` identifies the pending login flow; echo it back on poll and claim. */
export interface LoginFlowStart {
  login: string;
  flow: string;
}

export interface TableColumn {
  id: number;
  title: string;
  type: string;
  subtype?: string;
  options?: { id: number; label: string }[];
  /** BFF-computed read-only column (e.g. aufmass restmenge) — never editable. */
  computed?: boolean;
  /** Aufmaß: view `columnSettings.readonly` — display as text, no editor. */
  readonly?: boolean;
  /** Tables/view `mandatory` flag — required input in the add-row form. */
  mandatory?: boolean;
  /** Column width in px from Tables `customSettings.width` — absent on older releases. */
  width?: number;
}

export interface TableRow {
  id: number;
  /** Raw cell values keyed by columnId — resolve labels via `TableColumn.options`. */
  cells: Record<string, unknown>;
  /** Tables row meta (createdBy/lastEditBy carry user ids; the BFF resolves *DisplayName). */
  createdAt?: string;
  createdBy?: string;
  createdByDisplayName?: string;
  lastEditAt?: string;
  lastEditBy?: string;
  lastEditByDisplayName?: string;
  /** Aufmaß only: hidden `original` marker column checked — imported row, no user delete. */
  original?: boolean;
}

export type TableNodeType = "view" | "table";

export interface TableNode {
  type: TableNodeType;
  id: number;
  title: string;
}

/** A Nextcloud Tables application (context) and its nodes (D40). */
export interface TablesApplication {
  name: string;
  nodes: TableNode[];
  /** aufmass only: group-view suffixes assigned to the user via their NC groups
   *  (`MODULE_AUFMASS_ROLE_GROUP_MAP`; unmatched suffixes match same-named groups). */
  roles?: string[];
}

export interface TableView {
  kind: TableNodeType;
  id: number;
  title: string;
  emoji?: string;
  /** Aufmaß only: column ids of the planned/installed quantity columns. */
  plannedColumnId?: number;
  verbautColumnId?: number;
  columns: TableColumn[];
  /** Aufmaß views only: full table column list for the add-row form. */
  allColumns?: TableColumn[];
  rows: TableRow[];
}

/** A module enabled on the BFF; `requires` lists the services it consumes. */
export interface ModuleInfo {
  id: string;
  /** Semver feature level from the module manifest (D69). */
  version: string;
  requires: string[];
  /** Deployment display-name override from `MODULE_<ID>_TITLE` (D67). */
  title?: string;
}

export interface ModuleRegistry {
  modules: ModuleInfo[];
  /** The raw MODULES list; absent (undefined) means every module is enabled. */
  enabled?: string[];
}

export interface ServerHealth {
  version: string | null;
  webserver: string | null;
  phpVersion: string | null;
  database: { type: string | null; version: string | null; sizeBytes: number | null } | null;
  cpuLoad: number[] | null;
  memory: { totalBytes: number; freeBytes: number } | null;
  swap: { totalBytes: number; freeBytes: number } | null;
  freeSpaceBytes: number | null;
  users: {
    total: number | null;
    last5min: number | null;
    last1h: number | null;
    last24h: number | null;
  };
  apps: { installed: number | null; updatesAvailable: number | null };
}

export interface ServerBasics {
  product: string | null;
  version: string | null;
  quota: { usedBytes: number; freeBytes: number; totalBytes: number | null } | null;
  apps: { talk: string | null; userStatus: boolean; collectives: boolean; tables: boolean };
}

export interface ServerHealthResponse {
  available: boolean;
  health: ServerHealth | null;
  basics: ServerBasics | null;
}

export interface TalkUserStatus {
  userId: string;
  displayName: string | null;
  status: string;
  message: string | null;
  icon: string | null;
  groups: string[];
  /** Epoch ms of the user's last login; null when the account lacks admin access. */
  lastSeenAt: number | null;
}

export interface WikiPageMeta {
  path: string;
  title: string;
  collective: string;
  mtime: string | null;
}

export interface WikiTree {
  syncedAt: string | null;
  pages: WikiPageMeta[];
}

export interface WikiPage extends WikiPageMeta {
  content: string;
}

export interface WikiSearchResult extends WikiPageMeta {
  snippet: string;
}

export interface WikiSyncResult {
  syncedAt: string;
  pages: number;
}

export interface WikiLlmStatus {
  configured: boolean;
  indexing: boolean;
  pages: number;
  indexedPages: number;
  chunks: number;
}

export interface WikiIndexResult {
  pages: number;
  embeddedPages: number;
  chunks: number;
}

export interface WikiAskResult {
  answer: string;
  sources: { path: string; title: string }[];
}

export interface CsvFileMeta {
  id: number;
  name: string;
  headers: string[];
  rowCount: number;
  createdAt: string;
}

export interface CsvRow {
  id: number;
  cells: string[];
  done: boolean;
}

export interface CsvFile extends CsvFileMeta {
  rows: CsvRow[];
}

export interface TalkStatus {
  users: TalkUserStatus[];
  groups: string[];
  /** "all" = server admin, "partial" = group admin sees managed groups only, "none" = no group data. */
  groupsScope: "all" | "partial" | "none";
}

/** A client-held chat turn — the BFF is stateless, history re-sends each message (D41). */
export interface EinChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface EinChatStatus {
  configured: boolean;
  /** Deployment-scoped input placeholder (MODULE_EINCHAT_PLACEHOLDER); unset = i18n default. */
  placeholder?: string;
  /** Tool names offered by enabled provider modules (e.g. yamtrack_search_media). */
  tools: string[];
}

export interface EinChatReply {
  reply: string;
}

/** A provider-module tool, with the user's enabled flag (EinChat data connections). */
export interface EinChatTool {
  name: string;
  /** Owning module id — the app groups and labels tools by it. */
  module: string;
  enabled: boolean;
}

export interface EinChatTools {
  tools: EinChatTool[];
}

/** MCP access token metadata — never the token itself, only its sha256 hash. */
export interface McpToken {
  tokenHash: string;
  label: string;
  createdAt?: string;
  revokedAt?: string | null;
}

export interface McpTokens {
  tokens: McpToken[];
}

/** POST /einchat-mcp/tokens response — `token` is shown exactly once at creation. */
export interface McpTokenCreated extends McpToken {
  token: string;
}

/** Connector-module connection state (yamtrack, audiobookshelf, navidrome, trek, email). */
export interface ConnectorStatus {
  connected: boolean;
  /** Connected instance URL, or the deployment default when not yet connected. */
  url: string | null;
}

export interface EmailAddress {
  name: string | null;
  address: string | null;
}

export interface EmailSummary {
  /** Composite `accountId|messageId` (D60). */
  id: string;
  /** Owning account id — "default" for the legacy single connection. */
  account?: string;
  subject: string | null;
  from: EmailAddress | null;
  date: string | null;
}

export interface EmailAccount {
  id: string;
  username: string;
  url: string | null;
}

export interface EmailAccounts {
  accounts: EmailAccount[];
}

export interface StalwartPrincipal {
  id: string;
  name: string | null;
  email: string | null;
  description: string | null;
}

export interface StalwartPrincipals {
  accounts: StalwartPrincipal[];
  groups: StalwartPrincipal[];
  lists: StalwartPrincipal[];
  roles: StalwartPrincipal[];
  domains: StalwartPrincipal[];
  mailDomains: { id: string; name: string }[];
}

export interface StalwartInfo {
  capabilities: string[];
  apiUrl: string;
  accountIds: string[];
}

export interface EmailList {
  emails: EmailSummary[];
}

export interface EmailMessage {
  subject: string | null;
  from: EmailAddress | null;
  date: string | null;
  text: string | null;
  html: string | null;
}

export interface GotifyMessage {
  id: number;
  appId: number;
  title: string | null;
  message: string;
  date: string;
  priority: number;
  /** e.g. "text/markdown" — lifted from extras["client::display"]. */
  contentType: string | null;
}

export interface GotifyMessages {
  messages: GotifyMessage[];
}

export interface GotifyApplication {
  id: number;
  name: string;
  description: string | null;
  /** The sender token — needed to configure posting clients (curl, scripts). */
  token: string;
}

export interface GotifyApplications {
  applications: GotifyApplication[];
}

export interface GotifyUser {
  name: string;
  admin: boolean;
}

export interface EinHubNotificationI18n {
  titleKey?: string;
  titleParams?: Record<string, unknown>;
  bodyKey?: string;
  bodyParams?: Record<string, unknown>;
}

/** One hub notification collected from a source module (D42). */
export interface EinHubNotification {
  id: number;
  /** Source module id (gotify, email, …). */
  module: string;
  title: string;
  body: string | null;
  /** Upstream event time (ISO). */
  at: string;
  read: boolean;
  /** Optional structured translation metadata; title/body are plain-text fallbacks. */
  i18n?: EinHubNotificationI18n;
}

export interface EinHubFeed {
  notifications: EinHubNotification[];
  unread: number;
}

export interface EinpillRevision {
  effectiveDate: string;
  pillsPerPackage: number;
  dailyUsage: number;
  intervalDays: number;
}

export interface EinpillPause {
  id: string;
  startDate: string;
  /** Null while the pause is still open. */
  endDate: string | null;
}

export interface EinpillPackage {
  id: string;
  addedDate: string;
  remainingPills: number | null;
  pauses: EinpillPause[];
}

export interface EinpillProjection {
  state: "untracked" | "active" | "paused" | "exhausted";
  currentPackageId: string | null;
  currentStartedDate: string | null;
  currentRemainingPills: number;
  sparePackages: number;
  totalRemainingPills: number;
  /** Null while the current package is paused. */
  remainingDays: number | null;
  runoutDate: string | null;
}

export interface EinpillMedication {
  id: string;
  name: string;
  /** Values effective at the BFF evaluation date. */
  pillsPerPackage: number;
  dailyUsage: number;
  intervalDays: number;
  /** Unpaused-day budget before the current package auto-pauses; null = no cycle. */
  cycleDays: number | null;
  archived: boolean;
  revisions: EinpillRevision[];
  packages: EinpillPackage[];
  projection: EinpillProjection;
}

export interface EinpillMedications {
  medications: EinpillMedication[];
}

export interface EinpillMedicationResponse {
  medication: EinpillMedication;
}

export interface EinpillDosageInput {
  pillsPerPackage: number;
  dailyUsage: number;
  intervalDays?: number;
}

export interface EinpillMedicationInput extends EinpillDosageInput {
  name: string;
  effectiveDate?: string;
  /** Optional whole-day cycle; null/omitted means no cycle. */
  cycleDays?: number | null;
}

export interface EinpillRevisionInput extends EinpillDosageInput {
  effectiveDate: string;
}

/** One pending GitLab todo — GitLab's API-side notification surface (D43). */
export interface GitLabTodo {
  id: number;
  project: string | null;
  author: string | null;
  /** action_name verbatim: assigned, mentioned, approval_required, build_failed, … */
  action: string;
  targetType: string;
  title: string;
  /** Upstream URL to the target (MR/issue/…). */
  url: string | null;
  createdAt: string;
}

export interface GitLabTodos {
  todos: GitLabTodo[];
}

/** One itsaplan board — a project the connected user is a member of. */
export interface ItsaplanBoard {
  id: number;
  key: string;
  /** '<teamRef>.<key>' — how upstream routes name the project. */
  ref: string;
  name: string;
  teamName: string;
  teamRef: string;
  /** Link to the board in the itsaplan web UI. */
  url: string | null;
  archived: boolean;
  lastActivityAt: string | null;
  /** The project's "time estimate" toggle (Settings → Estimates). */
  timeEstimateEnabled: boolean;
}

export interface ItsaplanBoards {
  boards: ItsaplanBoard[];
}

/** A state column on an itsaplan board (the state switcher's options). */
export interface ItsaplanColumn {
  id: number;
  name: string;
  stateType: string | null;
  color: string | null;
}

/** One open itsaplan ticket currently assigned to the connected user. */
export interface ItsaplanTicket {
  id: number;
  identifier: string;
  title: string;
  projectKey: string;
  projectRef: string;
  projectName: string;
  teamName: string;
  columnId: number;
  /** Column name on the board, or null when the lookup failed. */
  column: string | null;
  /** backlog | unstarted | started (the open state types). */
  stateType: string | null;
  priority: string | null;
  dueDate: string | null;
  /** Link to the ticket in the itsaplan web UI. */
  url: string | null;
  updatedAt: string;
  /** Time estimate in whole minutes (null when unset or the project disables it). */
  estimateMinutes: number | null;
}

export interface ItsaplanTickets {
  tickets: ItsaplanTicket[];
  /** State columns of every referenced board, keyed by projectRef — the state switcher's options. */
  columns: Record<string, ItsaplanColumn[]>;
}

/** One EinTime entry as the BFF serves it — `end` null marks the running timer. */
export interface EintimeEntry {
  id: string;
  start: string;
  end: string | null;
  description: string;
  provider: string | null;
  projectExternalId: string | null;
  taskExternalId: string | null;
  clientName: string | null;
  projectName: string | null;
  taskName: string | null;
  billable: boolean;
  origin: string;
  running: boolean;
  tags: string[];
}

/** An entry expanded into a per-day segment by the BFF midnight splitter (spec eintime FR-005). */
export interface EintimeSegment extends EintimeEntry {
  entryId: string;
  /** Local day key `YYYY-MM-DD` this segment belongs to. */
  day: string;
  segStart: string;
  segEnd: string;
}

export interface EintimeEntries {
  entries: EintimeSegment[];
}

export interface EintimeTimer {
  running: EintimeEntry | null;
}

/** Mapped client from the provider layer (itsaplan: team). */
export interface EintimeClient {
  provider: string;
  externalId: string;
  name: string;
}

/** Mapped project (itsaplan: board). */
export interface EintimeProject {
  provider: string;
  externalId: string;
  clientExternalId: string | null;
  name: string;
}

/** Mapped task (itsaplan: assigned open ticket). */
export interface EintimeTask {
  provider: string;
  externalId: string;
  projectExternalId: string;
  name: string;
  url: string | null;
}

export interface EintimeProjects {
  providers: string[];
  clients: EintimeClient[];
  projects: EintimeProject[];
  tasks: EintimeTask[];
}

export interface EintimeTag {
  id: string;
  name: string;
}

export interface EintimeTags {
  tags: EintimeTag[];
}

export interface EintimeEntryResponse {
  entry: EintimeEntry;
}

export interface EintimeReportGroup {
  key: string;
  name: string | null;
  minutes: number;
  entryCount: number;
}

export interface EintimeReportEntry extends EintimeEntry {
  minutes: number;
  member: string;
}

export interface EintimeReport {
  range: { from: string | null; to: string | null };
  member: { sub: string; name: string | null };
  groupBy: "project" | "task" | "client";
  groups: EintimeReportGroup[];
  totalMinutes: number;
  entries: EintimeReportEntry[];
}

/** One GitHub notification thread (D44). */
export interface GitHubNotification {
  id: string;
  unread: boolean;
  /** Why notified: mention, review_requested, assigned, ci_activity, … */
  reason: string;
  title: string;
  /** Issue, PullRequest, Commit, Release, Discussion, CheckSuite, … */
  type: string;
  repo: string | null;
  /** Web link to the subject. */
  url: string | null;
  updatedAt: string;
}

export interface GitHubNotifications {
  notifications: GitHubNotification[];
}

/** One Authentik event entry (D45). */
export interface AuthentikEvent {
  action: string;
  created: string;
  app: string | null;
  user: string | null;
}

/**
 * Aggregated Authentik health snapshot (D45) — every field independently
 * nullable; the token's permissions decide what the instance reports.
 */
export interface AuthentikStatus {
  account: { username: string; name: string | null } | null;
  version: { current: string | null; latest: string | null; outdated: boolean | null } | null;
  counts: {
    users: number | null;
    groups: number | null;
    applications: number | null;
    outposts: number | null;
  };
  workers: number | null;
  tasks: { total: number; failed: number; failedNames: string[] } | null;
  events: { loginFailedTotal: number | null; recent: AuthentikEvent[] } | null;
  fetchedAt: string;
}

/** Per-user Nextcloud feature toggles (D46) — all default true. */
export interface NextcloudFeatures {
  monitorTalk: boolean;
  monitorServer: boolean;
  tables: boolean;
  wiki: boolean;
}

export interface NextcloudSettingsResponse {
  settings: NextcloudFeatures;
}

/** Per-user disabled-module set (D47) — module ids the user has switched off. */
export interface ModulePrefs {
  disabled: string[];
}

/** An uploaded MP3 (D48). */
export interface EinMusicTrack {
  id: number;
  title: string;
  bytes: number;
  createdAt: string;
}

export interface EinMusicTracks {
  tracks: EinMusicTrack[];
}

export interface EinMusicPlaylist {
  id: number;
  name: string;
  createdAt: string;
  trackCount?: number;
}

export interface EinMusicPlaylists {
  playlists: EinMusicPlaylist[];
}

export interface EinMusicPlaylistDetail {
  playlist: EinMusicPlaylist;
  tracks: EinMusicTrack[];
}

/** A playlist on the connected Navidrome server (D48). */
export interface NavidromePlaylist {
  id: string;
  name: string;
  songCount: number;
}

export interface NavidromePlaylists {
  playlists: NavidromePlaylist[];
}

export interface NavidromeTrack {
  id: string;
  title: string;
  artist: string | null;
  album: string | null;
  duration: number | null;
}

export interface NavidromePlaylistDetail {
  playlist: { id: string; name: string };
  tracks: NavidromeTrack[];
}

/** Passman vault as returned by `/api/v2/vaults` (D50 — pass-through). */
export interface PassmanVault {
  vault_id: number;
  guid: string;
  name: string;
  created?: number;
  last_access?: number;
  /** SJCL-encrypted challenge; decrypting it with the vault password verifies the key. */
  challenge_password?: string;
}

export interface PassmanVaults {
  vaults: PassmanVault[];
}

/**
 * A Passman credential as returned by `/api/v2/vaults/:guid` — secret fields
 * (`password`, `url`, `description`, `custom_fields`, `files`, `otp`) are still
 * SJCL-encrypted base64; only the app decrypts them (D50).
 */
export interface PassmanCredential {
  credential_id: number;
  label?: string;
  username?: string;
  email?: string;
  description?: string | null;
  password?: string | null;
  url?: string | null;
  custom_fields?: string | null;
  files?: string | null;
  otp?: string | null;
  favicon?: string | null;
  /**
   * Shape varies with PHP serialization: `{text}[]`, a single `{text}` object,
   * an assoc-array object `{"0":{text}}`, or a JSON string — normalize via `passmanTags`.
   */
  tags?: unknown;
  hidden?: boolean;
  created?: number;
  changed?: number;
}

export interface PassmanVaultDetail {
  vault: {
    guid?: string;
    name?: string;
    credentials?: PassmanCredential[];
  };
}

/** A Talk conversation (D51). */
export interface TalkRoom {
  token: string;
  name: string;
  displayName: string;
  type: number;
  unread: number;
  lastActivity: number;
  lastMessage: string | null;
  /** `false` on allowlisted rooms (MODULE_TALK_ROOMS) the user hasn't joined (D67). */
  member?: boolean;
}

export interface TalkRooms {
  rooms: TalkRoom[];
}

/** A spreed chat message; `messageParameters` carries rich objects (files). */
export interface TalkMessage {
  id: number;
  token?: string;
  actorType?: string;
  actorId?: string;
  actorDisplayName?: string;
  timestamp?: number;
  systemMessage?: string;
  messageType?: string;
  message?: string;
  messageParameters?: Record<string, TalkFileParam | Record<string, unknown>>;
}

/** A `file` rich-object parameter on a chat message. */
export interface TalkFileParam {
  type?: string;
  id?: string;
  name?: string;
  path?: string;
  mimetype?: string;
  link?: string;
  size?: number | string;
}

export interface TalkMessages {
  messages: TalkMessage[];
}

/** A joined Matrix room (D52). */
export interface MatrixRoom {
  id: string;
  name: string | null;
}

export interface MatrixRooms {
  rooms: MatrixRoom[];
}

/** A mapped `/messages` chunk entry — newest first from the BFF (dir=b). */
export interface MatrixMessage {
  id?: string;
  sender: string;
  senderName: string;
  ts: number;
  type: string;
  msgtype: string | null;
  body: string;
  url: string | null;
  info: { mimetype?: string; size?: number } | null;
}

export interface MatrixMessages {
  end: string | null;
  messages: MatrixMessage[];
}

export interface MatrixSelf {
  userId: string | null;
}

// -- EinDAV (D54) -------------------------------------------------------------

export interface EinDavAddressbook {
  href: string;
  name: string;
}

export interface EinDavContact {
  href: string;
  etag: string | null;
  uid: string | null;
  fn: string;
  emails: string[];
  tels: string[];
  note: string | null;
  vcard: string;
}

export interface EinDavContactInput {
  book: string;
  href?: string;
  uid?: string;
  fn: string;
  emails: string[];
  tels: string[];
  note?: string;
}

export interface EinDavCalendar {
  href: string;
  name: string;
  color: string | null;
}

export interface EinDavEvent {
  href: string;
  etag: string | null;
  uid: string | null;
  summary: string;
  description: string | null;
  location: string | null;
  start: string;
  end: string;
  allDay: boolean;
  ics: string;
}

export interface EinDavEventInput {
  cal: string;
  href?: string;
  uid?: string;
  summary: string;
  description?: string;
  location?: string;
  start: string;
  end?: string;
}

export interface EinDavFileEntry {
  name: string;
  path: string;
  isDir: boolean;
  size: number | null;
  mtime: string | null;
}

// -- Recipes (D55) ------------------------------------------------------------

export interface RecipeListItem {
  id: string;
  name: string;
  description: string | null;
  hasImage: boolean;
  keywords: string[];
  category: string | null;
  cuisine: string | null;
  servings: string | null;
  totalTime: string | null;
  ingredients: string[];
}

export interface Recipe extends RecipeListItem {
  prepTime: string | null;
  cookTime: string | null;
  instructions: string[];
}

// -- School (D56) -------------------------------------------------------------

export type SchoolRole = "admin" | "teacher" | "parent" | "student";
export type SchoolPersonKind = "student" | "guardian" | "teacher" | "staff";

export interface SchoolPerson {
  id: string;
  sub: string | null;
  kind: SchoolPersonKind;
  name: string;
  email: string | null;
  phone: string | null;
  birthdate: string | null;
  matrixId: string | null;
  active: number;
  notes: string | null;
  billingMode: "flat" | "per_lesson" | "per_scheduled" | "none";
  flatCents: number | null;
  lessonCents: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface SchoolMe {
  roles: SchoolRole[];
  person: SchoolPerson | null;
  peers: string[];
}

export interface SchoolUser {
  sub: string;
  name: string | null;
  email: string | null;
  lastSeen: string;
  personId: string | null;
}

export interface SchoolHousehold {
  id: string;
  name: string;
  address: string | null;
  iban: string | null;
  discount_pct: number;
  discountPct?: number;
  notes: string | null;
  members?: { personId: string; relation: "guardian" | "student"; name?: string }[];
}

export interface SchoolLessonType {
  id: string;
  name: string;
  durationMin: number;
  defaultRateCents: number;
  active: number;
}

export interface SchoolSeries {
  id: string;
  teacherId: string;
  teacherName?: string;
  lessonTypeId: string | null;
  typeName?: string | null;
  weekday: number;
  startTime: string;
  durationMin: number;
  validFrom: string;
  validUntil: string | null;
  location: string | null;
  title: string | null;
  notes: string | null;
  students?: { id: string; name: string }[];
}

export type SchoolAttendance = "attended" | "absent_excused" | "absent_unexcused" | "cancelled";

export interface SchoolLessonStudent {
  studentId: string;
  studentName?: string;
  attendance: SchoolAttendance | null;
  privateNote?: string | null;
  publicNote?: string | null;
  practice?: string | null;
}

export interface SchoolLesson {
  id: string;
  seriesId: string | null;
  teacherId: string;
  teacherName?: string;
  substituteTeacherId: string | null;
  substituteName?: string | null;
  lessonTypeId: string | null;
  typeName?: string | null;
  date: string;
  startTime: string;
  durationMin: number;
  location: string | null;
  status: "scheduled" | "cancelled_school" | "cancelled_teacher" | "cancelled_parent" | "done";
  cancelReason: string | null;
  isMakeup: number;
  notes: string | null;
  students: SchoolLessonStudent[];
}

export interface SchoolConflict {
  kind:
    | "teacher_double_booking"
    | "student_double_booking"
    | "teacher_absent"
    | "holiday"
    | "outside_availability";
  detail: string;
}

export interface SchoolHoliday {
  id: string;
  name: string;
  startDate?: string;
  endDate?: string;
  start_date?: string;
  end_date?: string;
  kind: "holiday" | "closure";
}

export interface SchoolInstrument {
  id: string;
  name: string;
  category: string | null;
  serialNo?: string | null;
  serial_no?: string | null;
  monthlyRateCents?: number;
  monthly_rate_cents?: number;
  status: string;
  condition?: string | null;
  notes: string | null;
}

export interface SchoolRental {
  id: string;
  instrumentId?: string;
  instrument_id?: string;
  studentId?: string;
  student_id?: string;
  instrumentName?: string;
  studentName?: string;
  startDate?: string;
  start_date?: string;
  endDate?: string | null;
  end_date?: string | null;
  monthlyRateCents?: number;
  monthly_rate_cents?: number;
  status: string;
}

export interface SchoolInvoice {
  id: string;
  householdId: string;
  householdName?: string;
  period: string;
  number: string;
  status: "draft" | "issued" | "paid" | "cancelled";
  totalCents: number;
  issuedAt: string | null;
  dueDate: string | null;
}

export interface SchoolInvoiceLine {
  id: string;
  kind: string;
  description: string;
  amountCents: number;
}

export interface SchoolPayment {
  id: string;
  paidAt: string;
  amountCents: number;
  method: string | null;
  note: string | null;
}

export interface SchoolInvoiceDetail extends SchoolInvoice {
  lines: SchoolInvoiceLine[];
  payments: SchoolPayment[];
  paidCents?: number;
  notes?: string | null;
}

export interface SchoolThread {
  id: string;
  kind: "direct" | "announcement";
  title: string | null;
  audience: string | null;
  createdAt: string;
  lastBody: string | null;
  lastAt: string | null;
  memberCount: number;
  unread: boolean;
}

export interface SchoolMessage {
  id: string;
  senderSub: string;
  senderName?: string | null;
  body: string;
  createdAt: string;
}

export interface SchoolContact {
  sub: string;
  name: string | null;
}

export interface SchoolEvent {
  id: string;
  kind: "concert" | "recital" | "exam" | "other";
  title: string;
  date: string;
  startTime: string | null;
  endTime: string | null;
  location: string | null;
  description: string | null;
  teacherId: string | null;
  teacherName: string | null;
  participants: {
    studentId: string;
    studentName: string;
    piece: string | null;
    status: "invited" | "confirmed" | "declined";
    note: string | null;
  }[];
  rehearsals: {
    id: string;
    date: string;
    startTime: string;
    durationMin: number;
    location: string | null;
    note: string | null;
  }[];
}

export interface SchoolMakeupRequest {
  id: string;
  lessonId: string;
  studentId: string;
  studentName?: string;
  reason: string | null;
  status: "open" | "scheduled" | "declined";
  createdAt?: string;
}

export interface SchoolHomework {
  id: string;
  teacherId: string;
  teacherName: string | null;
  title: string;
  body: string;
  musicxml?: string | null;
  musicxmlName: string | null;
  hasMusicxml?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SchoolHomeworkSubmission {
  id: string;
  message: string;
  mediaName: string | null;
  mediaMime: string | null;
  mediaBytes: number | null;
  createdAt: string;
}

export interface SchoolHomeworkAssignment {
  id: string;
  homeworkId: string;
  homeworkTitle: string;
  teacherId: string;
  teacherName: string | null;
  studentId: string;
  studentName: string;
  note: string | null;
  dueDate: string | null;
  status: "assigned" | "submitted" | "reviewed";
  feedback: string | null;
  createdAt: string;
  submissions: SchoolHomeworkSubmission[];
}

export interface PostgesStatus {
  connected: boolean;
  url: string | null;
  readOnly: boolean;
}

export interface PostgesTable {
  schema: string;
  name: string;
  kind: "table" | "view" | "materialized view";
  rowEstimate: number;
}

export interface PostgesColumn {
  name: string;
  type: string;
  /** Embedding/internal columns are never rendered or editable. */
  internal: boolean;
  nullable: boolean;
  /** 1-based primary-key position; 0 = not part of the pk. */
  pk: number;
}

export interface PostgesRows {
  columns: PostgesColumn[];
  rows: Record<string, unknown>[];
  total: number;
  offset: number;
  limit: number;
}

export interface MusicdlItem {
  url: string;
  title?: string;
  videoId?: string;
  ok: boolean;
  deduped?: boolean;
  trackId?: number;
  error?: string;
}

export interface MusicdlJob {
  id: number;
  url: string;
  state: "pending" | "running" | "done" | "failed";
  total: number;
  done: number;
  items: MusicdlItem[];
  error: string | null;
  createdAt: string;
  finishedAt: string | null;
}

export interface MusicdlJobs {
  jobs: MusicdlJob[];
}

export interface MusicdlJobResponse {
  job: MusicdlJob;
}
