import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";

export interface NextcloudCredential {
  sub: string;
  server: string;
  /** Nextcloud's internal user id — opaque hash under SSO backends; not for display. */
  loginName: string;
  /** Human-readable name from `ocs/v2.php/cloud/user`; null until resolved. */
  displayName?: string | null;
  appPasswordSealed: string;
}

export interface PendingLoginFlow {
  sub: string;
  pollToken: string;
  pollEndpoint: string;
  /** Validated upstream login URL the user is sent to. */
  upstreamLogin?: string | null;
  /** Sub of the caller that initiated the flow (null for anonymous). */
  initiatorSub?: string | null;
  /** sha256 of the claim code — set once the upstream login completed. */
  claimHash?: string | null;
  /** Upstream login name after a completed flow. */
  loginName?: string | null;
  /** Upstream server base URL after a completed flow. */
  server?: string | null;
  /** Sealed app password parked on the flow until claimed. */
  appPasswordSealed?: string | null;
}

/** A mirrored Collectives page. `path` is relative to the Collectives root ("Handbook/Intro.md"). */
export interface WikiPageRow {
  sub: string;
  path: string;
  title: string;
  content: string;
  etag: string;
  mtime: string | null;
  syncedAt: string;
}

/** An embedded chunk of a mirrored wiki page (RAG index, D39). `embedding` is a Float32 blob. */
export type WikiChunkRow = {
  sub: string;
  path: string;
  chunkIdx: number;
  text: string;
  embedding: Buffer | null;
  /** Page etag at embed time — stale chunks are re-embedded on the next index run. */
  etag: string;
};

/** An imported CSV file; `headers` is a JSON array of column names. */
export interface CsvFileRow {
  id: number;
  sub: string;
  name: string;
  headers: string;
  createdAt: string;
}

/** A CSV data row; `cells` is a JSON array aligned to the file's headers. `done` is einring-level row state. */
export type CsvRowRow = {
  id: number;
  fileId: number;
  cells: string;
  done: number;
};

/** A per-user credential for an external service connector (D41) — `service` is the module id. */
export interface ServiceCredential {
  sub: string;
  service: string;
  url: string | null;
  secretSealed: string;
}

/** A hub notification (D42): one upstream event, deduped by (sub, module, source_id). */
export interface NotificationRow {
  id: number;
  sub: string;
  module: string;
  sourceId: string;
  title: string;
  body: string | null;
  /** Upstream event time (ISO). */
  at: string;
  read: number;
  /** Optional JSON translation metadata for React surfaces (D42 additive contract). */
  i18n?: string | null;
}

/** An uploaded MP3's metadata — audio bytes live under DATA_DIR/einmusic/<id>.mp3 (D48). */
export interface MusicTrackRow {
  id: number;
  sub: string;
  title: string;
  bytes: number;
  /** YouTube video id when the track came from musicdl (dedupe key); null for uploads. */
  sourceVideoId: string | null;
  createdAt: string;
}

/** musicdl download job (spec einmusic-ytdl): `items` is a JSON array of per-video results. */
export interface MusicdlJobRow {
  id: number;
  sub: string;
  url: string;
  state: string;
  total: number;
  items: string;
  error: string | null;
  createdAt: string;
  finishedAt: string | null;
}

export interface MusicPlaylistRow {
  id: number;
  sub: string;
  name: string;
  createdAt: string;
}

/** EinTime entry (spec eintime): `end` null = the running timer; *_name fields are snapshots. */
export interface TimeEntryRow {
  id: string;
  sub: string;
  start: string;
  end: string | null;
  description: string;
  provider: string | null;
  projectExternalId: string | null;
  taskExternalId: string | null;
  clientName: string | null;
  projectName: string | null;
  taskName: string | null;
  billable: number;
  origin: string;
  createdAt: string;
  updatedAt: string;
}

/** Editable fields of a time entry; `end: null` is not assignable here (a stopped entry stays stopped). */
export interface TimeEntryPatch {
  start?: string;
  end?: string;
  description?: string;
  provider?: string | null;
  projectExternalId?: string | null;
  taskExternalId?: string | null;
  clientName?: string | null;
  projectName?: string | null;
  taskName?: string | null;
  billable?: number;
}

export interface TimeTagRow {
  id: string;
  sub: string;
  name: string;
}

export interface McpTokenRow {
  sub: string;
  tokenHash: string;
  label: string;
  createdAt: string;
  revokedAt?: string | null;
}

/** EinPill medication identity (spec einpill); dosage/package values live in revisions. */
export interface EinpillMedicationRow {
  id: string;
  sub: string;
  name: string;
  archived: number;
  /** Unpaused-day budget before the current package auto-pauses; null means no cycle. */
  cycleDays: number | null;
  createdAt: string;
  updatedAt: string;
}

/** Effective-dated EinPill dosage/package-format values. */
export interface EinpillRevisionRow {
  id: string;
  sub: string;
  medicationId: string;
  effectiveDate: string;
  pillsPerPackage: number;
  usageMilli: number;
  intervalDays: number;
  createdAt: string;
  updatedAt: string;
}

/** One package added to an EinPill medication; null remainingPills means a full package. */
export interface EinpillPackageRow {
  id: string;
  sub: string;
  medicationId: string;
  addedDate: string;
  remainingPills: number | null;
  createdAt: string;
  updatedAt: string;
}

/** One pause period for an EinPill package; null endDate means currently paused. */
export interface EinpillPackagePauseRow {
  id: string;
  sub: string;
  medicationId: string;
  packageId: string;
  startDate: string;
  endDate: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface EinpillMedicationPatch {
  name?: string;
  archived?: number;
  cycleDays?: number | null;
}

export interface Store {
  getCredential(sub: string): NextcloudCredential | undefined;
  saveCredential(cred: NextcloudCredential): void;
  deleteCredential(sub: string): void;
  /** Connector-module credentials, sealed like Nextcloud app passwords. */
  getServiceCredential(sub: string, service: string): ServiceCredential | undefined;
  /** All of a user's service credentials; `prefix` filters `service LIKE '<prefix>%'`. */
  listServiceCredentials(sub: string, prefix?: string): ServiceCredential[];
  saveServiceCredential(cred: ServiceCredential): void;
  deleteServiceCredential(sub: string, service: string): void;
  /** Per-user JSON blob a module owns (e.g. einchat's tool selection). */
  getModuleSettings(sub: string, module: string): string | undefined;
  saveModuleSettings(sub: string, module: string, data: string): void;
  /** Pending flows expire after 10 min — stale rows read as "no pending flow" and are pruned. */
  getPendingFlow(sub: string): PendingLoginFlow | undefined;
  savePendingFlow(flow: PendingLoginFlow): void;
  /** Parks the completed upstream credential + claim hash on the flow row. */
  completePendingFlow(
    sub: string,
    result: { loginName: string; server: string; appPasswordSealed: string; claimHash: string },
  ): void;
  deletePendingFlow(sub: string): void;
  /** Drops all pending flows a caller initiated (disconnect cleanup). */
  deletePendingFlowsForInitiator(sub: string): void;
  /** Embedded-mode sessions: token is stored as its sha256 hash, never in clear. */
  saveSession(tokenHash: string, sub: string, expiresAt: string): void;
  /** The session's sub, or undefined for unknown/expired tokens (expired rows are pruned on read). */
  getSessionSub(tokenHash: string): string | undefined;
  /** Drops all sessions of a user (called on Nextcloud disconnect). */
  deleteSessionsForSub(sub: string): void;
  /** Per-user MCP access tokens — stored as sha256 hash only, like sessions. */
  createMcpToken(sub: string, tokenHash: string, label: string): void;
  /** The token's owning sub, or undefined for unknown/revoked tokens. */
  getMcpTokenSub(tokenHash: string): string | undefined;
  listMcpTokens(sub: string): Omit<McpTokenRow, "sub">[];
  /** True when a live token was revoked; false for unknown/already-revoked. */
  revokeMcpToken(sub: string, tokenHash: string): boolean;
  listWikiPages(sub: string): Omit<WikiPageRow, "content" | "sub">[];
  getWikiPage(sub: string, path: string): WikiPageRow | undefined;
  /** path→etag map, for change detection during sync. */
  wikiEtags(sub: string): Map<string, string>;
  upsertWikiPage(page: WikiPageRow): void;
  /** Deletes all pages of `sub` not in `keepPaths` (empty = delete all). */
  pruneWikiPages(sub: string, keepPaths: string[]): void;
  /** LIKE search over title + content; returns full rows for snippet extraction. */
  searchWiki(sub: string, query: string): Pick<WikiPageRow, "path" | "title" | "content">[];
  getWikiSyncedAt(sub: string): string | undefined;
  setWikiSyncedAt(sub: string, at: string): void;
  /** All chunks of a user, ordered by path + position — the RAG retrieval corpus. */
  listWikiChunks(sub: string): WikiChunkRow[];
  /** path→etag of pages with indexed chunks, for change detection during indexing. */
  wikiChunkEtags(sub: string): Map<string, string>;
  /** Replaces all chunks of a page atomically (delete + insert). */
  replaceWikiChunks(
    sub: string,
    path: string,
    etag: string,
    chunks: { text: string; embedding: Buffer | null }[],
  ): void;
  /** Deletes all chunks of `sub` not in `keepPaths` (empty = delete all). */
  pruneWikiChunks(sub: string, keepPaths: string[]): void;
  /** Chunk count + distinct indexed pages. */
  wikiChunkStats(sub: string): { chunks: number; pages: number };
  listCsvFiles(sub: string): (Omit<CsvFileRow, "sub"> & { rowCount: number })[];
  getCsvFile(sub: string, id: number): Omit<CsvFileRow, "sub"> | undefined;
  /** Returns the created row. */
  createCsvFile(sub: string, name: string, headers: string[]): Omit<CsvFileRow, "sub">;
  /** Bulk insert at import time; atomic. */
  insertCsvRows(fileId: number, rows: string[][]): void;
  listCsvRows(fileId: number): CsvRowRow[];
  getCsvRow(fileId: number, rowId: number): CsvRowRow | undefined;
  /** Returns the new row id. Cells are padded/truncated by the caller. */
  addCsvRow(fileId: number, cells: string[]): number;
  /** Only the provided fields are updated. False when nothing changed or the row doesn't exist. */
  updateCsvRow(fileId: number, rowId: number, patch: { cells?: string[]; done?: boolean }): boolean;
  deleteCsvRow(fileId: number, rowId: number): boolean;
  /** Deletes the file and its rows; false when the sub doesn't own `id`. */
  deleteCsvFile(sub: string, id: number): boolean;
  /** INSERT OR IGNORE — true when the (sub, module, sourceId) was new. */
  insertNotification(n: Omit<NotificationRow, "id" | "read"> & { read?: boolean }): boolean;
  /** Newest-first, capped. */
  listNotifications(sub: string, limit: number): NotificationRow[];
  /** Whether the user has any notification rows for a module (seed detection). */
  hasNotificationsFor(sub: string, module: string): boolean;
  unreadNotificationCount(sub: string): number;
  /** Marks one row read; false when foreign/unknown. */
  markNotificationRead(sub: string, id: number): boolean;
  markAllNotificationsRead(sub: string): void;
  /** einmusic (D48): track metadata; the audio file lives on disk. */
  listMusicTracks(sub: string): Omit<MusicTrackRow, "sub">[];
  /** Aggregate upload usage (bytes + count) for quota enforcement. */
  musicUsage(sub: string): { bytes: number; tracks: number };
  createMusicTrack(
    sub: string,
    title: string,
    bytes: number,
    sourceVideoId?: string | null,
  ): Omit<MusicTrackRow, "sub">;
  getMusicTrack(sub: string, id: number): Omit<MusicTrackRow, "sub"> | undefined;
  /** Dedupe lookup for musicdl imports. */
  getMusicTrackByVideoId(sub: string, videoId: string): Omit<MusicTrackRow, "sub"> | undefined;
  /** musicdl jobs (spec einmusic-ytdl). */
  createMusicdlJob(sub: string, url: string): Omit<MusicdlJobRow, "sub">;
  /** Full-row update — the module writes the whole job state each step. */
  updateMusicdlJob(
    id: number,
    j: {
      state: string;
      total: number;
      items: string;
      error: string | null;
      finishedAt: string | null;
    },
  ): void;
  getMusicdlJob(sub: string, id: number): Omit<MusicdlJobRow, "sub"> | undefined;
  /** Newest-first, capped. */
  listMusicdlJobs(sub: string, limit: number): Omit<MusicdlJobRow, "sub">[];
  /** Deletes the row + playlist references; false when the sub doesn't own `id`. */
  deleteMusicTrack(sub: string, id: number): boolean;
  listMusicPlaylists(sub: string): (Omit<MusicPlaylistRow, "sub"> & { trackCount: number })[];
  createMusicPlaylist(sub: string, name: string): Omit<MusicPlaylistRow, "sub">;
  getMusicPlaylist(sub: string, id: number): Omit<MusicPlaylistRow, "sub"> | undefined;
  /** The playlist's tracks in position order, joined to their metadata. */
  listPlaylistTracks(playlistId: number): Omit<MusicTrackRow, "sub">[];
  /** Atomic replace of the playlist's track set/order. */
  setPlaylistTracks(playlistId: number, trackIds: number[]): void;
  renameMusicPlaylist(sub: string, id: number, name: string): boolean;
  deleteMusicPlaylist(sub: string, id: number): boolean;
  /** EinTime (spec eintime): entry CRUD; `end IS NULL` marks the one running entry per sub. */
  createTimeEntry(e: Omit<TimeEntryRow, "createdAt" | "updatedAt">): TimeEntryRow;
  getTimeEntry(sub: string, id: string): TimeEntryRow | undefined;
  getRunningTimeEntry(sub: string): TimeEntryRow | undefined;
  /** Entries overlapping [from, to) (running counts as open-ended); either bound optional. */
  listTimeEntries(sub: string, from?: string, to?: string): TimeEntryRow[];
  /** Partial update; always bumps updated_at. Returns the updated row or undefined. */
  updateTimeEntry(sub: string, id: string, patch: TimeEntryPatch): TimeEntryRow | undefined;
  deleteTimeEntry(sub: string, id: string): boolean;
  listTimeTags(sub: string): TimeTagRow[];
  /** INSERT OR IGNORE + select by (sub, name) — returns the row whether new or existing. */
  ensureTimeTag(sub: string, id: string, name: string): TimeTagRow;
  /** entryId → tag names for a batch of entries. */
  timeEntryTagNames(entryIds: string[]): Map<string, string[]>;
  /** Atomic replace of an entry's tag set. */
  setTimeEntryTags(entryId: string, tagIds: string[]): void;
  /** EinPill (spec einpill): medications, effective-dated revisions and package additions. */
  createEinpillMedication(
    medication: Omit<EinpillMedicationRow, "createdAt" | "updatedAt">,
    revision: Omit<EinpillRevisionRow, "createdAt" | "updatedAt">,
  ): EinpillMedicationRow;
  getEinpillMedication(sub: string, id: string): EinpillMedicationRow | undefined;
  listEinpillMedications(sub: string, includeArchived: boolean): EinpillMedicationRow[];
  updateEinpillMedication(
    sub: string,
    id: string,
    patch: EinpillMedicationPatch,
  ): EinpillMedicationRow | undefined;
  /** Deletes the medication plus its revisions/packages atomically. */
  deleteEinpillMedication(sub: string, id: string): boolean;
  /** Same (sub, medication, effectiveDate) overwrites values — the owner-selected correction path. */
  upsertEinpillRevision(
    revision: Omit<EinpillRevisionRow, "createdAt" | "updatedAt">,
  ): EinpillRevisionRow;
  listEinpillRevisions(sub: string, medicationId: string): EinpillRevisionRow[];
  createEinpillPackage(pkg: Omit<EinpillPackageRow, "createdAt" | "updatedAt">): EinpillPackageRow;
  getEinpillPackage(sub: string, id: string): EinpillPackageRow | undefined;
  listEinpillPackages(sub: string, medicationId: string): EinpillPackageRow[];
  updateEinpillPackage(
    sub: string,
    id: string,
    patch: { addedDate?: string; remainingPills?: number | null },
  ): EinpillPackageRow | undefined;
  deleteEinpillPackage(sub: string, id: string): boolean;
  createEinpillPackagePause(
    pause: Omit<EinpillPackagePauseRow, "createdAt" | "updatedAt">,
  ): EinpillPackagePauseRow;
  getOpenEinpillPackagePause(sub: string, packageId: string): EinpillPackagePauseRow | undefined;
  listEinpillPackagePauses(sub: string, medicationId: string): EinpillPackagePauseRow[];
  closeEinpillPackagePause(
    sub: string,
    id: string,
    endDate: string,
  ): EinpillPackagePauseRow | undefined;
  close(): void;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS nextcloud_credentials (
  sub TEXT PRIMARY KEY,
  server TEXT NOT NULL,
  login_name TEXT NOT NULL,
  app_password_sealed TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS login_flows (
  sub TEXT PRIMARY KEY,
  poll_token TEXT NOT NULL,
  poll_endpoint TEXT NOT NULL,
  upstream_login TEXT,
  initiator_sub TEXT,
  claim_hash TEXT,
  login_name TEXT,
  server TEXT,
  app_password_sealed TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS wiki_pages (
  sub TEXT NOT NULL,
  path TEXT NOT NULL,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  etag TEXT NOT NULL,
  mtime TEXT,
  synced_at TEXT NOT NULL,
  PRIMARY KEY (sub, path)
);
CREATE TABLE IF NOT EXISTS wiki_sync (
  sub TEXT PRIMARY KEY,
  at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  sub TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS csv_files (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sub TEXT NOT NULL,
  name TEXT NOT NULL,
  headers TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS csv_files_sub ON csv_files(sub);
CREATE TABLE IF NOT EXISTS csv_rows (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  file_id INTEGER NOT NULL,
  cells TEXT NOT NULL,
  done INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS csv_rows_file ON csv_rows(file_id);
CREATE TABLE IF NOT EXISTS wiki_chunks (
  sub TEXT NOT NULL,
  path TEXT NOT NULL,
  chunk_idx INTEGER NOT NULL,
  text TEXT NOT NULL,
  embedding BLOB,
  etag TEXT NOT NULL,
  PRIMARY KEY (sub, path, chunk_idx)
);
CREATE INDEX IF NOT EXISTS wiki_chunks_sub ON wiki_chunks(sub);
CREATE TABLE IF NOT EXISTS service_credentials (
  sub TEXT NOT NULL,
  service TEXT NOT NULL,
  url TEXT,
  secret_sealed TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (sub, service)
);
CREATE TABLE IF NOT EXISTS module_settings (
  sub TEXT NOT NULL,
  module TEXT NOT NULL,
  data TEXT NOT NULL,
  PRIMARY KEY (sub, module)
);
CREATE TABLE IF NOT EXISTS mcp_tokens (
  sub TEXT NOT NULL,
  token_hash TEXT PRIMARY KEY,
  label TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  revoked_at TEXT
);
CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sub TEXT NOT NULL,
  module TEXT NOT NULL,
  source_id TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT,
  at TEXT NOT NULL,
  read INTEGER NOT NULL DEFAULT 0,
  i18n TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(sub, module, source_id)
);
CREATE INDEX IF NOT EXISTS notifications_sub ON notifications(sub, id);
CREATE TABLE IF NOT EXISTS music_tracks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sub TEXT NOT NULL,
  title TEXT NOT NULL,
  bytes INTEGER NOT NULL,
  source_video_id TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS music_tracks_sub ON music_tracks(sub);
CREATE TABLE IF NOT EXISTS musicdl_jobs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sub TEXT NOT NULL,
  url TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'pending',
  total INTEGER NOT NULL DEFAULT 0,
  items TEXT NOT NULL DEFAULT '[]',
  error TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  finished_at TEXT
);
CREATE INDEX IF NOT EXISTS musicdl_jobs_sub ON musicdl_jobs(sub, id);
CREATE TABLE IF NOT EXISTS music_playlists (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sub TEXT NOT NULL,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS music_playlists_sub ON music_playlists(sub);
CREATE TABLE IF NOT EXISTS music_playlist_tracks (
  playlist_id INTEGER NOT NULL,
  track_id INTEGER NOT NULL,
  position INTEGER NOT NULL,
  PRIMARY KEY (playlist_id, track_id)
);
CREATE INDEX IF NOT EXISTS music_playlist_tracks_pl ON music_playlist_tracks(playlist_id);
CREATE TABLE IF NOT EXISTS eintime_entries (
  id TEXT PRIMARY KEY,
  sub TEXT NOT NULL,
  start TEXT NOT NULL,
  "end" TEXT,
  description TEXT NOT NULL DEFAULT '',
  provider TEXT,
  project_external_id TEXT,
  task_external_id TEXT,
  client_name TEXT,
  project_name TEXT,
  task_name TEXT,
  billable INTEGER NOT NULL DEFAULT 0,
  origin TEXT NOT NULL DEFAULT 'manual',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS eintime_entries_sub ON eintime_entries(sub, start);
CREATE UNIQUE INDEX IF NOT EXISTS eintime_running ON eintime_entries(sub) WHERE "end" IS NULL;
CREATE TABLE IF NOT EXISTS eintime_tags (
  id TEXT PRIMARY KEY,
  sub TEXT NOT NULL,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(sub, name)
);
CREATE TABLE IF NOT EXISTS eintime_entry_tags (
  entry_id TEXT NOT NULL,
  tag_id TEXT NOT NULL,
  PRIMARY KEY (entry_id, tag_id)
);
CREATE TABLE IF NOT EXISTS einpill_medications (
  id TEXT PRIMARY KEY,
  sub TEXT NOT NULL,
  name TEXT NOT NULL,
  archived INTEGER NOT NULL DEFAULT 0,
  cycle_days INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS einpill_medications_sub ON einpill_medications(sub, archived, name);
CREATE TABLE IF NOT EXISTS einpill_medication_revisions (
  id TEXT PRIMARY KEY,
  sub TEXT NOT NULL,
  medication_id TEXT NOT NULL,
  effective_date TEXT NOT NULL,
  pills_per_package INTEGER NOT NULL,
  usage_milli INTEGER NOT NULL,
  interval_days INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(sub, medication_id, effective_date)
);
CREATE INDEX IF NOT EXISTS einpill_revisions_med
  ON einpill_medication_revisions(sub, medication_id, effective_date);
CREATE TABLE IF NOT EXISTS einpill_package_additions (
  id TEXT PRIMARY KEY,
  sub TEXT NOT NULL,
  medication_id TEXT NOT NULL,
  added_date TEXT NOT NULL,
  remaining_pills INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS einpill_packages_med
  ON einpill_package_additions(sub, medication_id, added_date, created_at);
CREATE TABLE IF NOT EXISTS einpill_package_pauses (
  id TEXT PRIMARY KEY,
  sub TEXT NOT NULL,
  medication_id TEXT NOT NULL,
  package_id TEXT NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS einpill_pauses_med
  ON einpill_package_pauses(sub, medication_id, package_id, start_date);
CREATE UNIQUE INDEX IF NOT EXISTS einpill_open_pause
  ON einpill_package_pauses(sub, package_id) WHERE end_date IS NULL;
`;

/** Additive migrations for existing databases (SCHEMA covers fresh ones). */
function migrate(db: DatabaseSync) {
  const cols = db.prepare("PRAGMA table_info(nextcloud_credentials)").all() as {
    name: string;
  }[];
  if (!cols.some((c) => c.name === "display_name")) {
    db.exec("ALTER TABLE nextcloud_credentials ADD COLUMN display_name TEXT");
  }
  const flowCols = new Set(
    (db.prepare("PRAGMA table_info(login_flows)").all() as { name: string }[]).map((c) => c.name),
  );
  for (const col of [
    "upstream_login",
    "initiator_sub",
    "claim_hash",
    "login_name",
    "server",
    "app_password_sealed",
  ]) {
    if (!flowCols.has(col)) db.exec(`ALTER TABLE login_flows ADD COLUMN ${col} TEXT`);
  }
  const trackCols = new Set(
    (db.prepare("PRAGMA table_info(music_tracks)").all() as { name: string }[]).map((c) => c.name),
  );
  if (!trackCols.has("source_video_id")) {
    db.exec("ALTER TABLE music_tracks ADD COLUMN source_video_id TEXT");
  }
  db.exec(
    "CREATE UNIQUE INDEX IF NOT EXISTS music_tracks_video ON music_tracks(sub, source_video_id) WHERE source_video_id IS NOT NULL",
  );
  const notificationCols = new Set(
    (db.prepare("PRAGMA table_info(notifications)").all() as { name: string }[]).map((c) => c.name),
  );
  if (!notificationCols.has("i18n")) {
    db.exec("ALTER TABLE notifications ADD COLUMN i18n TEXT");
  }
  const einpillRevisionCols = new Set(
    (db.prepare("PRAGMA table_info(einpill_medication_revisions)").all() as { name: string }[]).map(
      (c) => c.name,
    ),
  );
  if (!einpillRevisionCols.has("interval_days")) {
    db.exec(
      "ALTER TABLE einpill_medication_revisions ADD COLUMN interval_days INTEGER NOT NULL DEFAULT 1",
    );
  }
  const einpillPackageCols = new Set(
    (db.prepare("PRAGMA table_info(einpill_package_additions)").all() as { name: string }[]).map(
      (c) => c.name,
    ),
  );
  if (!einpillPackageCols.has("remaining_pills")) {
    db.exec("ALTER TABLE einpill_package_additions ADD COLUMN remaining_pills INTEGER");
  }
  const einpillMedCols = new Set(
    (db.prepare("PRAGMA table_info(einpill_medications)").all() as { name: string }[]).map(
      (c) => c.name,
    ),
  );
  if (!einpillMedCols.has("cycle_days")) {
    db.exec("ALTER TABLE einpill_medications ADD COLUMN cycle_days INTEGER");
  }
}

/** `path` may be ":memory:" for tests. */
export function openStore(path: string): Store {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec("PRAGMA journal_mode = WAL");
  db.exec(SCHEMA);
  migrate(db);

  const getCred = db.prepare(
    "SELECT sub, server, login_name AS loginName, display_name AS displayName, app_password_sealed AS appPasswordSealed FROM nextcloud_credentials WHERE sub = ?",
  );
  const putCred = db.prepare(
    `INSERT INTO nextcloud_credentials (sub, server, login_name, display_name, app_password_sealed) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(sub) DO UPDATE SET server = excluded.server, login_name = excluded.login_name,
       display_name = excluded.display_name,
       app_password_sealed = excluded.app_password_sealed, created_at = datetime('now')`,
  );
  const delCred = db.prepare("DELETE FROM nextcloud_credentials WHERE sub = ?");
  const getSvcCred = db.prepare(
    "SELECT sub, service, url, secret_sealed AS secretSealed FROM service_credentials WHERE sub = ? AND service = ?",
  );
  const putSvcCred = db.prepare(
    `INSERT INTO service_credentials (sub, service, url, secret_sealed) VALUES (?, ?, ?, ?)
     ON CONFLICT(sub, service) DO UPDATE SET url = excluded.url,
       secret_sealed = excluded.secret_sealed, created_at = datetime('now')`,
  );
  const delSvcCred = db.prepare("DELETE FROM service_credentials WHERE sub = ? AND service = ?");
  const listSvcCred = db.prepare(
    "SELECT sub, service, url, secret_sealed AS secretSealed FROM service_credentials WHERE sub = ? AND service LIKE ?",
  );
  const getModSettings = db.prepare(
    "SELECT data FROM module_settings WHERE sub = ? AND module = ?",
  );
  const putModSettings = db.prepare(
    `INSERT INTO module_settings (sub, module, data) VALUES (?, ?, ?)
     ON CONFLICT(sub, module) DO UPDATE SET data = excluded.data`,
  );
  const putMcpToken = db.prepare(
    "INSERT INTO mcp_tokens (sub, token_hash, label) VALUES (?, ?, ?)",
  );
  const getMcpToken = db.prepare(
    "SELECT sub FROM mcp_tokens WHERE token_hash = ? AND revoked_at IS NULL",
  );
  const listMcpTok = db.prepare(
    `SELECT token_hash AS tokenHash, label, created_at AS createdAt, revoked_at AS revokedAt
     FROM mcp_tokens WHERE sub = ? ORDER BY created_at DESC`,
  );
  const revokeMcpTok = db.prepare(
    "UPDATE mcp_tokens SET revoked_at = datetime('now') WHERE sub = ? AND token_hash = ? AND revoked_at IS NULL",
  );
  const getFlow = db.prepare(
    `SELECT sub, poll_token AS pollToken, poll_endpoint AS pollEndpoint,
            upstream_login AS upstreamLogin, initiator_sub AS initiatorSub,
            claim_hash AS claimHash, login_name AS loginName, server,
            app_password_sealed AS appPasswordSealed
     FROM login_flows
     WHERE sub = ? AND created_at > datetime('now', '-10 minutes')`,
  );
  const putFlow = db.prepare(
    `INSERT INTO login_flows (sub, poll_token, poll_endpoint, upstream_login, initiator_sub)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(sub) DO UPDATE SET poll_token = excluded.poll_token,
       poll_endpoint = excluded.poll_endpoint, upstream_login = excluded.upstream_login,
       initiator_sub = excluded.initiator_sub, created_at = datetime('now')`,
  );
  const completeFlow = db.prepare(
    `UPDATE login_flows SET login_name = ?, server = ?, app_password_sealed = ?, claim_hash = ?
     WHERE sub = ?`,
  );
  const delFlow = db.prepare("DELETE FROM login_flows WHERE sub = ?");
  const delFlowsForInitiator = db.prepare("DELETE FROM login_flows WHERE initiator_sub = ?");
  const delExpiredFlows = db.prepare(
    "DELETE FROM login_flows WHERE created_at <= datetime('now', '-10 minutes')",
  );
  const putSession = db.prepare(
    "INSERT INTO sessions (token_hash, sub, expires_at) VALUES (?, ?, ?)",
  );
  // expires_at is stored as ISO 'YYYY-MM-DDTHH:MM:SS.sssZ' — compare in the same format.
  const delExpiredSessions = db.prepare(
    "DELETE FROM sessions WHERE expires_at <= strftime('%Y-%m-%dT%H:%M:%fZ', 'now')",
  );
  const getSession = db.prepare("SELECT sub FROM sessions WHERE token_hash = ?");
  const delSessionsForSub = db.prepare("DELETE FROM sessions WHERE sub = ?");
  const listPages = db.prepare(
    "SELECT path, title, etag, mtime, synced_at AS syncedAt FROM wiki_pages WHERE sub = ? ORDER BY path",
  );
  const getPage = db.prepare(
    "SELECT sub, path, title, content, etag, mtime, synced_at AS syncedAt FROM wiki_pages WHERE sub = ? AND path = ?",
  );
  const pageEtags = db.prepare("SELECT path, etag FROM wiki_pages WHERE sub = ?");
  const putPage = db.prepare(
    `INSERT INTO wiki_pages (sub, path, title, content, etag, mtime, synced_at) VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(sub, path) DO UPDATE SET title = excluded.title, content = excluded.content,
       etag = excluded.etag, mtime = excluded.mtime, synced_at = excluded.synced_at`,
  );
  const searchPages = db.prepare(
    `SELECT path, title, content FROM wiki_pages WHERE sub = ?
       AND (title LIKE ? ESCAPE '\\' OR content LIKE ? ESCAPE '\\') ORDER BY path`,
  );
  const getSync = db.prepare("SELECT at FROM wiki_sync WHERE sub = ?");
  const putSync = db.prepare(
    `INSERT INTO wiki_sync (sub, at) VALUES (?, ?) ON CONFLICT(sub) DO UPDATE SET at = excluded.at`,
  );
  const listCsv = db.prepare(
    `SELECT f.id, f.name, f.headers, f.created_at AS createdAt,
       (SELECT COUNT(*) FROM csv_rows r WHERE r.file_id = f.id) AS rowCount
     FROM csv_files f WHERE f.sub = ? ORDER BY f.id DESC`,
  );
  const getCsv = db.prepare(
    "SELECT id, name, headers, created_at AS createdAt FROM csv_files WHERE sub = ? AND id = ?",
  );
  const putCsv = db.prepare("INSERT INTO csv_files (sub, name, headers) VALUES (?, ?, ?)");
  const putCsvRow = db.prepare("INSERT INTO csv_rows (file_id, cells, done) VALUES (?, ?, ?)");
  const listRows = db.prepare(
    "SELECT id, file_id AS fileId, cells, done FROM csv_rows WHERE file_id = ? ORDER BY id",
  );
  const getRow = db.prepare(
    "SELECT id, file_id AS fileId, cells, done FROM csv_rows WHERE file_id = ? AND id = ?",
  );
  const delCsvRow = db.prepare("DELETE FROM csv_rows WHERE file_id = ? AND id = ?");
  const delCsvFile = db.prepare("DELETE FROM csv_files WHERE sub = ? AND id = ?");
  const delCsvRowsForFile = db.prepare("DELETE FROM csv_rows WHERE file_id = ?");
  const listChunks = db.prepare(
    "SELECT sub, path, chunk_idx AS chunkIdx, text, embedding, etag FROM wiki_chunks WHERE sub = ? ORDER BY path, chunk_idx",
  );
  const chunkEtags = db.prepare("SELECT path, etag FROM wiki_chunks WHERE sub = ? GROUP BY path");
  const delChunksForPage = db.prepare("DELETE FROM wiki_chunks WHERE sub = ? AND path = ?");
  const putChunk = db.prepare(
    "INSERT INTO wiki_chunks (sub, path, chunk_idx, text, embedding, etag) VALUES (?, ?, ?, ?, ?, ?)",
  );
  const chunkStats = db.prepare(
    "SELECT COUNT(*) AS chunks, COUNT(DISTINCT path) AS pages FROM wiki_chunks WHERE sub = ?",
  );
  const putNotification = db.prepare(
    `INSERT OR IGNORE INTO notifications (sub, module, source_id, title, body, at, read, i18n)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const listNotifs = db.prepare(
    `SELECT id, sub, module, source_id AS sourceId, title, body, at, read, i18n
     FROM notifications WHERE sub = ? ORDER BY id DESC LIMIT ?`,
  );
  const countNotifsFor = db.prepare(
    "SELECT COUNT(*) AS n FROM notifications WHERE sub = ? AND module = ?",
  );
  const countUnreadNotifs = db.prepare(
    "SELECT COUNT(*) AS n FROM notifications WHERE sub = ? AND read = 0",
  );
  const markNotif = db.prepare("UPDATE notifications SET read = 1 WHERE id = ? AND sub = ?");
  const markAllNotifs = db.prepare("UPDATE notifications SET read = 1 WHERE sub = ?");
  const listTracks = db.prepare(
    "SELECT id, title, bytes, source_video_id AS sourceVideoId, created_at AS createdAt FROM music_tracks WHERE sub = ? ORDER BY title",
  );
  const trackUsage = db.prepare(
    "SELECT COALESCE(SUM(bytes), 0) AS bytes, COUNT(*) AS tracks FROM music_tracks WHERE sub = ?",
  );
  const putTrack = db.prepare(
    "INSERT INTO music_tracks (sub, title, bytes, source_video_id) VALUES (?, ?, ?, ?)",
  );
  const getTrack = db.prepare(
    "SELECT id, title, bytes, source_video_id AS sourceVideoId, created_at AS createdAt FROM music_tracks WHERE sub = ? AND id = ?",
  );
  const getTrackByVideo = db.prepare(
    "SELECT id, title, bytes, source_video_id AS sourceVideoId, created_at AS createdAt FROM music_tracks WHERE sub = ? AND source_video_id = ?",
  );
  const JOB_COLS =
    "id, url, state, total, items, error, created_at AS createdAt, finished_at AS finishedAt";
  const putJob = db.prepare("INSERT INTO musicdl_jobs (sub, url) VALUES (?, ?)");
  const getJob = db.prepare(`SELECT ${JOB_COLS} FROM musicdl_jobs WHERE sub = ? AND id = ?`);
  const getJobById = db.prepare(`SELECT ${JOB_COLS} FROM musicdl_jobs WHERE id = ?`);
  const listJobs = db.prepare(
    `SELECT ${JOB_COLS} FROM musicdl_jobs WHERE sub = ? ORDER BY id DESC LIMIT ?`,
  );
  const updJob = db.prepare(
    "UPDATE musicdl_jobs SET state = ?, total = ?, items = ?, error = ?, finished_at = ? WHERE id = ?",
  );
  const delTrack = db.prepare("DELETE FROM music_tracks WHERE sub = ? AND id = ?");
  const delTrackRefs = db.prepare("DELETE FROM music_playlist_tracks WHERE track_id = ?");
  const listPlaylists = db.prepare(
    `SELECT p.id, p.name, p.created_at AS createdAt,
       (SELECT COUNT(*) FROM music_playlist_tracks t WHERE t.playlist_id = p.id) AS trackCount
     FROM music_playlists p WHERE p.sub = ? ORDER BY p.name`,
  );
  const putPlaylist = db.prepare("INSERT INTO music_playlists (sub, name) VALUES (?, ?)");
  const getPlaylist = db.prepare(
    "SELECT id, name, created_at AS createdAt FROM music_playlists WHERE sub = ? AND id = ?",
  );
  const renamePlaylist = db.prepare("UPDATE music_playlists SET name = ? WHERE sub = ? AND id = ?");
  const delPlaylist = db.prepare("DELETE FROM music_playlists WHERE sub = ? AND id = ?");
  const delPlaylistTracks = db.prepare("DELETE FROM music_playlist_tracks WHERE playlist_id = ?");
  const listPlTracks = db.prepare(
    `SELECT t.id, t.title, t.bytes, t.created_at AS createdAt
     FROM music_playlist_tracks pt JOIN music_tracks t ON t.id = pt.track_id
     WHERE pt.playlist_id = ? ORDER BY pt.position`,
  );
  const putPlTrack = db.prepare(
    "INSERT INTO music_playlist_tracks (playlist_id, track_id, position) VALUES (?, ?, ?)",
  );

  const TIME_COLS = `id, sub, start, "end", description, provider,
    project_external_id AS projectExternalId, task_external_id AS taskExternalId,
    client_name AS clientName, project_name AS projectName, task_name AS taskName,
    billable, origin, created_at AS createdAt, updated_at AS updatedAt`;
  const putTimeEntry = db.prepare(
    `INSERT INTO eintime_entries (id, sub, start, "end", description, provider,
       project_external_id, task_external_id, client_name, project_name, task_name,
       billable, origin)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const getTimeEntry = db.prepare(
    `SELECT ${TIME_COLS} FROM eintime_entries WHERE sub = ? AND id = ?`,
  );
  const getRunningTime = db.prepare(
    `SELECT ${TIME_COLS} FROM eintime_entries WHERE sub = ? AND "end" IS NULL`,
  );
  const listTimeAll = db.prepare(
    `SELECT ${TIME_COLS} FROM eintime_entries WHERE sub = ? ORDER BY start DESC`,
  );
  const listTimeRange = db.prepare(
    `SELECT ${TIME_COLS} FROM eintime_entries WHERE sub = ?
       AND start < ? AND ("end" IS NULL OR "end" > ?) ORDER BY start DESC`,
  );
  const listTimeFrom = db.prepare(
    `SELECT ${TIME_COLS} FROM eintime_entries WHERE sub = ?
       AND ("end" IS NULL OR "end" > ?) ORDER BY start DESC`,
  );
  const listTimeTo = db.prepare(
    `SELECT ${TIME_COLS} FROM eintime_entries WHERE sub = ? AND start < ? ORDER BY start DESC`,
  );
  const delTimeEntry = db.prepare("DELETE FROM eintime_entries WHERE sub = ? AND id = ?");
  const listTags = db.prepare("SELECT id, sub, name FROM eintime_tags WHERE sub = ? ORDER BY name");
  const getTagByName = db.prepare(
    "SELECT id, sub, name FROM eintime_tags WHERE sub = ? AND name = ?",
  );
  const putTag = db.prepare("INSERT OR IGNORE INTO eintime_tags (id, sub, name) VALUES (?, ?, ?)");
  const entryTagNames = db.prepare(
    `SELECT et.entry_id AS entryId, t.name FROM eintime_entry_tags et
       JOIN eintime_tags t ON t.id = et.tag_id WHERE et.entry_id = ?`,
  );
  const delEntryTags = db.prepare("DELETE FROM eintime_entry_tags WHERE entry_id = ?");
  const delOrphanEntryTags = db.prepare(
    `DELETE FROM eintime_entry_tags WHERE entry_id NOT IN (SELECT id FROM eintime_entries)`,
  );
  const putEntryTag = db.prepare(
    "INSERT OR IGNORE INTO eintime_entry_tags (entry_id, tag_id) VALUES (?, ?)",
  );

  const EINPILL_MED_COLS = `id, sub, name, archived, cycle_days AS cycleDays,
    created_at AS createdAt, updated_at AS updatedAt`;
  const EINPILL_REV_COLS = `id, sub, medication_id AS medicationId, effective_date AS effectiveDate,
    pills_per_package AS pillsPerPackage, usage_milli AS usageMilli, interval_days AS intervalDays,
    created_at AS createdAt, updated_at AS updatedAt`;
  const EINPILL_PKG_COLS = `id, sub, medication_id AS medicationId, added_date AS addedDate,
    remaining_pills AS remainingPills, created_at AS createdAt, updated_at AS updatedAt`;
  const putEinpillMed = db.prepare(
    "INSERT INTO einpill_medications (id, sub, name, archived, cycle_days) VALUES (?, ?, ?, ?, ?)",
  );
  const getEinpillMed = db.prepare(
    `SELECT ${EINPILL_MED_COLS} FROM einpill_medications WHERE sub = ? AND id = ?`,
  );
  const listEinpillMedsActive = db.prepare(
    `SELECT ${EINPILL_MED_COLS} FROM einpill_medications WHERE sub = ? AND archived = 0 ORDER BY name COLLATE NOCASE`,
  );
  const listEinpillMedsAll = db.prepare(
    `SELECT ${EINPILL_MED_COLS} FROM einpill_medications WHERE sub = ? ORDER BY name COLLATE NOCASE`,
  );
  const delEinpillMed = db.prepare("DELETE FROM einpill_medications WHERE sub = ? AND id = ?");
  const putEinpillRev = db.prepare(
    `INSERT INTO einpill_medication_revisions
       (id, sub, medication_id, effective_date, pills_per_package, usage_milli, interval_days)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(sub, medication_id, effective_date) DO UPDATE SET
       pills_per_package = excluded.pills_per_package,
       usage_milli = excluded.usage_milli,
       interval_days = excluded.interval_days,
       updated_at = datetime('now')`,
  );
  const getEinpillRev = db.prepare(
    `SELECT ${EINPILL_REV_COLS} FROM einpill_medication_revisions WHERE sub = ? AND medication_id = ? AND effective_date = ?`,
  );
  const listEinpillRevs = db.prepare(
    `SELECT ${EINPILL_REV_COLS} FROM einpill_medication_revisions WHERE sub = ? AND medication_id = ? ORDER BY effective_date, created_at, id`,
  );
  const delEinpillRevsForMed = db.prepare(
    "DELETE FROM einpill_medication_revisions WHERE sub = ? AND medication_id = ?",
  );
  const putEinpillPkg = db.prepare(
    "INSERT INTO einpill_package_additions (id, sub, medication_id, added_date, remaining_pills) VALUES (?, ?, ?, ?, ?)",
  );
  const getEinpillPkg = db.prepare(
    `SELECT ${EINPILL_PKG_COLS} FROM einpill_package_additions WHERE sub = ? AND id = ?`,
  );
  const listEinpillPkgs = db.prepare(
    `SELECT ${EINPILL_PKG_COLS} FROM einpill_package_additions WHERE sub = ? AND medication_id = ? ORDER BY added_date, created_at, id`,
  );
  const delEinpillPkg = db.prepare(
    "DELETE FROM einpill_package_additions WHERE sub = ? AND id = ?",
  );
  const delEinpillPkgsForMed = db.prepare(
    "DELETE FROM einpill_package_additions WHERE sub = ? AND medication_id = ?",
  );
  const EINPILL_PAUSE_COLS = `id, sub, medication_id AS medicationId, package_id AS packageId,
    start_date AS startDate, end_date AS endDate, created_at AS createdAt, updated_at AS updatedAt`;
  const putEinpillPause = db.prepare(
    `INSERT INTO einpill_package_pauses (id, sub, medication_id, package_id, start_date, end_date)
     VALUES (?, ?, ?, ?, ?, ?)`,
  );
  const getEinpillPause = db.prepare(
    `SELECT ${EINPILL_PAUSE_COLS} FROM einpill_package_pauses WHERE sub = ? AND id = ?`,
  );
  const getOpenEinpillPause = db.prepare(
    `SELECT ${EINPILL_PAUSE_COLS} FROM einpill_package_pauses WHERE sub = ? AND package_id = ? AND end_date IS NULL`,
  );
  const listEinpillPauses = db.prepare(
    `SELECT ${EINPILL_PAUSE_COLS} FROM einpill_package_pauses WHERE sub = ? AND medication_id = ? ORDER BY start_date, created_at, id`,
  );
  const closeEinpillPause = db.prepare(
    `UPDATE einpill_package_pauses SET end_date = ?, updated_at = datetime('now')
     WHERE sub = ? AND id = ? AND end_date IS NULL`,
  );
  const delEinpillPausesForMed = db.prepare(
    "DELETE FROM einpill_package_pauses WHERE sub = ? AND medication_id = ?",
  );
  const delEinpillPausesForPkg = db.prepare(
    "DELETE FROM einpill_package_pauses WHERE sub = ? AND package_id = ?",
  );

  const escapeLike = (q: string) => q.replace(/[\\%_]/g, (c) => `\\${c}`);

  /** Shared by wiki_pages and wiki_chunks — `table` is a fixed string, never user input. */
  const pruneNotIn = (table: "wiki_pages" | "wiki_chunks", sub: string, keepPaths: string[]) => {
    if (keepPaths.length === 0) {
      db.prepare(`DELETE FROM ${table} WHERE sub = ?`).run(sub);
      return;
    }
    const placeholders = keepPaths.map(() => "?").join(", ");
    db.prepare(`DELETE FROM ${table} WHERE sub = ? AND path NOT IN (${placeholders})`).run(
      sub,
      ...keepPaths,
    );
  };

  return {
    getCredential: (sub) => getCred.get(sub) as NextcloudCredential | undefined,
    saveCredential: (c) =>
      void putCred.run(c.sub, c.server, c.loginName, c.displayName ?? null, c.appPasswordSealed),
    deleteCredential: (sub) => void delCred.run(sub),
    getServiceCredential: (sub, service) =>
      getSvcCred.get(sub, service) as ServiceCredential | undefined,
    listServiceCredentials: (sub, prefix) =>
      listSvcCred.all(sub, `${prefix ?? ""}%`) as unknown as ServiceCredential[],
    saveServiceCredential: (c) => void putSvcCred.run(c.sub, c.service, c.url, c.secretSealed),
    deleteServiceCredential: (sub, service) => void delSvcCred.run(sub, service),
    getModuleSettings: (sub, module) =>
      (getModSettings.get(sub, module) as { data: string } | undefined)?.data,
    saveModuleSettings: (sub, module, data) => void putModSettings.run(sub, module, data),
    getPendingFlow: (sub) => {
      delExpiredFlows.run();
      return getFlow.get(sub) as PendingLoginFlow | undefined;
    },
    savePendingFlow: (f) =>
      void putFlow.run(
        f.sub,
        f.pollToken,
        f.pollEndpoint,
        f.upstreamLogin ?? null,
        f.initiatorSub ?? null,
      ),
    completePendingFlow: (sub, r) =>
      void completeFlow.run(r.loginName, r.server, r.appPasswordSealed, r.claimHash, sub),
    deletePendingFlow: (sub) => void delFlow.run(sub),
    deletePendingFlowsForInitiator: (sub) => void delFlowsForInitiator.run(sub),
    saveSession: (tokenHash, sub, expiresAt) => void putSession.run(tokenHash, sub, expiresAt),
    getSessionSub: (tokenHash) => {
      delExpiredSessions.run();
      return (getSession.get(tokenHash) as { sub: string } | undefined)?.sub;
    },
    deleteSessionsForSub: (sub) => void delSessionsForSub.run(sub),
    createMcpToken: (sub, tokenHash, label) => void putMcpToken.run(sub, tokenHash, label),
    getMcpTokenSub: (h) => (getMcpToken.get(h) as { sub: string } | undefined)?.sub,
    listMcpTokens: (sub) => listMcpTok.all(sub) as unknown as Omit<McpTokenRow, "sub">[],
    revokeMcpToken: (sub, tokenHash) => revokeMcpTok.run(sub, tokenHash).changes > 0,
    listWikiPages: (sub) => listPages.all(sub) as Omit<WikiPageRow, "content" | "sub">[],
    getWikiPage: (sub, path) => getPage.get(sub, path) as WikiPageRow | undefined,
    wikiEtags: (sub) =>
      new Map(
        (pageEtags.all(sub) as { path: string; etag: string }[]).map((r) => [r.path, r.etag]),
      ),
    upsertWikiPage: (p) =>
      void putPage.run(p.sub, p.path, p.title, p.content, p.etag, p.mtime, p.syncedAt),
    pruneWikiPages: (sub, keepPaths) => pruneNotIn("wiki_pages", sub, keepPaths),
    searchWiki: (sub, query) =>
      searchPages.all(sub, `%${escapeLike(query)}%`, `%${escapeLike(query)}%`) as Pick<
        WikiPageRow,
        "path" | "title" | "content"
      >[],
    getWikiSyncedAt: (sub) => (getSync.get(sub) as { at: string } | undefined)?.at,
    setWikiSyncedAt: (sub, at) => void putSync.run(sub, at),
    listWikiChunks: (sub) => listChunks.all(sub) as WikiChunkRow[],
    wikiChunkEtags: (sub) =>
      new Map(
        (chunkEtags.all(sub) as { path: string; etag: string }[]).map((r) => [r.path, r.etag]),
      ),
    replaceWikiChunks: (sub, path, etag, chunks) => {
      db.exec("BEGIN");
      try {
        delChunksForPage.run(sub, path);
        for (const [i, c] of chunks.entries()) {
          putChunk.run(sub, path, i, c.text, c.embedding, etag);
        }
        db.exec("COMMIT");
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
    },
    pruneWikiChunks: (sub, keepPaths) => pruneNotIn("wiki_chunks", sub, keepPaths),
    wikiChunkStats: (sub) =>
      (chunkStats.get(sub) as { chunks: number; pages: number } | undefined) ?? {
        chunks: 0,
        pages: 0,
      },
    listCsvFiles: (sub) => listCsv.all(sub) as (Omit<CsvFileRow, "sub"> & { rowCount: number })[],
    getCsvFile: (sub, id) => getCsv.get(sub, id) as Omit<CsvFileRow, "sub"> | undefined,
    createCsvFile: (sub, name, headers) => {
      const id = Number(putCsv.run(sub, name, JSON.stringify(headers)).lastInsertRowid);
      return getCsv.get(sub, id) as Omit<CsvFileRow, "sub">;
    },
    insertCsvRows: (fileId, rows) => {
      db.exec("BEGIN");
      try {
        for (const cells of rows) putCsvRow.run(fileId, JSON.stringify(cells), 0);
        db.exec("COMMIT");
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
    },
    listCsvRows: (fileId) => listRows.all(fileId) as CsvRowRow[],
    getCsvRow: (fileId, rowId) => getRow.get(fileId, rowId) as CsvRowRow | undefined,
    addCsvRow: (fileId, cells) =>
      Number(putCsvRow.run(fileId, JSON.stringify(cells), 0).lastInsertRowid),
    updateCsvRow: (fileId, rowId, patch) => {
      const sets: string[] = [];
      const args: (string | number)[] = [];
      if (patch.cells !== undefined) {
        sets.push("cells = ?");
        args.push(JSON.stringify(patch.cells));
      }
      if (patch.done !== undefined) {
        sets.push("done = ?");
        args.push(patch.done ? 1 : 0);
      }
      if (sets.length === 0) return false;
      args.push(rowId, fileId);
      const res = db
        .prepare(`UPDATE csv_rows SET ${sets.join(", ")} WHERE id = ? AND file_id = ?`)
        .run(...args);
      return res.changes > 0;
    },
    deleteCsvRow: (fileId, rowId) => delCsvRow.run(fileId, rowId).changes > 0,
    deleteCsvFile: (sub, id) => {
      const res = delCsvFile.run(sub, id);
      if (res.changes > 0) delCsvRowsForFile.run(id);
      return res.changes > 0;
    },
    insertNotification: (n) =>
      putNotification.run(
        n.sub,
        n.module,
        n.sourceId,
        n.title,
        n.body,
        n.at,
        n.read ? 1 : 0,
        n.i18n ?? null,
      ).changes > 0,
    listNotifications: (sub, limit) => listNotifs.all(sub, limit) as unknown as NotificationRow[],
    hasNotificationsFor: (sub, module) =>
      ((countNotifsFor.get(sub, module) as { n: number }).n ?? 0) > 0,
    unreadNotificationCount: (sub) => (countUnreadNotifs.get(sub) as { n: number }).n,
    markNotificationRead: (sub, id) => markNotif.run(id, sub).changes > 0,
    markAllNotificationsRead: (sub) => void markAllNotifs.run(sub),
    listMusicTracks: (sub) => listTracks.all(sub) as Omit<MusicTrackRow, "sub">[],
    musicUsage: (sub) => trackUsage.get(sub) as { bytes: number; tracks: number },
    createMusicTrack: (sub, title, bytes, sourceVideoId) => {
      const id = Number(putTrack.run(sub, title, bytes, sourceVideoId ?? null).lastInsertRowid);
      return getTrack.get(sub, id) as Omit<MusicTrackRow, "sub">;
    },
    getMusicTrack: (sub, id) => getTrack.get(sub, id) as Omit<MusicTrackRow, "sub"> | undefined,
    getMusicTrackByVideoId: (sub, videoId) =>
      getTrackByVideo.get(sub, videoId) as Omit<MusicTrackRow, "sub"> | undefined,
    createMusicdlJob: (sub, url) => {
      const id = Number(putJob.run(sub, url).lastInsertRowid);
      return getJobById.get(id) as Omit<MusicdlJobRow, "sub">;
    },
    updateMusicdlJob: (id, j) =>
      void updJob.run(j.state, j.total, j.items, j.error, j.finishedAt, id),
    getMusicdlJob: (sub, id) => getJob.get(sub, id) as Omit<MusicdlJobRow, "sub"> | undefined,
    listMusicdlJobs: (sub, limit) => listJobs.all(sub, limit) as Omit<MusicdlJobRow, "sub">[],
    deleteMusicTrack: (sub, id) => {
      const res = delTrack.run(sub, id);
      if (res.changes > 0) delTrackRefs.run(id);
      return res.changes > 0;
    },
    listMusicPlaylists: (sub) =>
      listPlaylists.all(sub) as (Omit<MusicPlaylistRow, "sub"> & { trackCount: number })[],
    createMusicPlaylist: (sub, name) => {
      const id = Number(putPlaylist.run(sub, name).lastInsertRowid);
      return getPlaylist.get(sub, id) as Omit<MusicPlaylistRow, "sub">;
    },
    getMusicPlaylist: (sub, id) =>
      getPlaylist.get(sub, id) as Omit<MusicPlaylistRow, "sub"> | undefined,
    listPlaylistTracks: (playlistId) =>
      listPlTracks.all(playlistId) as Omit<MusicTrackRow, "sub">[],
    setPlaylistTracks: (playlistId, trackIds) => {
      db.exec("BEGIN");
      try {
        delPlaylistTracks.run(playlistId);
        for (const [i, trackId] of trackIds.entries()) putPlTrack.run(playlistId, trackId, i);
        db.exec("COMMIT");
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
    },
    renameMusicPlaylist: (sub, id, name) => renamePlaylist.run(name, sub, id).changes > 0,
    deleteMusicPlaylist: (sub, id) => {
      const res = delPlaylist.run(sub, id);
      if (res.changes > 0) delPlaylistTracks.run(id);
      return res.changes > 0;
    },
    createTimeEntry: (e) => {
      putTimeEntry.run(
        e.id,
        e.sub,
        e.start,
        e.end,
        e.description,
        e.provider,
        e.projectExternalId,
        e.taskExternalId,
        e.clientName,
        e.projectName,
        e.taskName,
        e.billable,
        e.origin,
      );
      return getTimeEntry.get(e.sub, e.id) as unknown as TimeEntryRow;
    },
    getTimeEntry: (sub, id) => getTimeEntry.get(sub, id) as unknown as TimeEntryRow | undefined,
    getRunningTimeEntry: (sub) => getRunningTime.get(sub) as unknown as TimeEntryRow | undefined,
    listTimeEntries: (sub, from, to) => {
      if (from !== undefined && to !== undefined)
        return listTimeRange.all(sub, to, from) as unknown as TimeEntryRow[];
      if (from !== undefined) return listTimeFrom.all(sub, from) as unknown as TimeEntryRow[];
      if (to !== undefined) return listTimeTo.all(sub, to) as unknown as TimeEntryRow[];
      return listTimeAll.all(sub) as unknown as TimeEntryRow[];
    },
    updateTimeEntry: (sub, id, patch) => {
      const sets: string[] = ["updated_at = datetime('now')"];
      const args: (string | number | null)[] = [];
      const cols: Record<string, keyof TimeEntryPatch> = {
        start: "start",
        '"end"': "end",
        description: "description",
        provider: "provider",
        project_external_id: "projectExternalId",
        task_external_id: "taskExternalId",
        client_name: "clientName",
        project_name: "projectName",
        task_name: "taskName",
        billable: "billable",
      };
      for (const [col, key] of Object.entries(cols)) {
        const v = patch[key];
        if (v === undefined) continue;
        sets.push(`${col} = ?`);
        args.push(v);
      }
      args.push(sub, id);
      const res = db
        .prepare(`UPDATE eintime_entries SET ${sets.join(", ")} WHERE sub = ? AND id = ?`)
        .run(...args);
      if (res.changes === 0) return undefined;
      return getTimeEntry.get(sub, id) as unknown as TimeEntryRow;
    },
    deleteTimeEntry: (sub, id) => {
      const res = delTimeEntry.run(sub, id);
      if (res.changes > 0) delOrphanEntryTags.run();
      return res.changes > 0;
    },
    listTimeTags: (sub) => listTags.all(sub) as unknown as TimeTagRow[],
    ensureTimeTag: (sub, id, name) => {
      putTag.run(id, sub, name);
      return getTagByName.get(sub, name) as unknown as TimeTagRow;
    },
    timeEntryTagNames: (entryIds) => {
      const map = new Map<string, string[]>();
      for (const id of entryIds) {
        map.set(
          id,
          (entryTagNames.all(id) as { entryId: string; name: string }[]).map((r) => r.name),
        );
      }
      return map;
    },
    setTimeEntryTags: (entryId, tagIds) => {
      db.exec("BEGIN");
      try {
        delEntryTags.run(entryId);
        for (const tagId of tagIds) putEntryTag.run(entryId, tagId);
        db.exec("COMMIT");
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
    },
    createEinpillMedication: (medication, revision) => {
      db.exec("BEGIN");
      try {
        putEinpillMed.run(
          medication.id,
          medication.sub,
          medication.name,
          medication.archived,
          medication.cycleDays,
        );
        putEinpillRev.run(
          revision.id,
          revision.sub,
          revision.medicationId,
          revision.effectiveDate,
          revision.pillsPerPackage,
          revision.usageMilli,
          revision.intervalDays,
        );
        db.exec("COMMIT");
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
      return getEinpillMed.get(medication.sub, medication.id) as unknown as EinpillMedicationRow;
    },
    getEinpillMedication: (sub, id) =>
      getEinpillMed.get(sub, id) as unknown as EinpillMedicationRow | undefined,
    listEinpillMedications: (sub, includeArchived) =>
      (includeArchived ? listEinpillMedsAll : listEinpillMedsActive).all(
        sub,
      ) as unknown as EinpillMedicationRow[],
    updateEinpillMedication: (sub, id, patch) => {
      const sets: string[] = ["updated_at = datetime('now')"];
      const args: (string | number | null)[] = [];
      if (patch.name !== undefined) {
        sets.push("name = ?");
        args.push(patch.name);
      }
      if (patch.archived !== undefined) {
        sets.push("archived = ?");
        args.push(patch.archived);
      }
      if (patch.cycleDays !== undefined) {
        sets.push("cycle_days = ?");
        args.push(patch.cycleDays);
      }
      args.push(sub, id);
      const res = db
        .prepare(`UPDATE einpill_medications SET ${sets.join(", ")} WHERE sub = ? AND id = ?`)
        .run(...args);
      if (res.changes === 0) return undefined;
      return getEinpillMed.get(sub, id) as unknown as EinpillMedicationRow;
    },
    deleteEinpillMedication: (sub, id) => {
      db.exec("BEGIN");
      try {
        delEinpillRevsForMed.run(sub, id);
        delEinpillPausesForMed.run(sub, id);
        delEinpillPkgsForMed.run(sub, id);
        const res = delEinpillMed.run(sub, id);
        db.exec("COMMIT");
        return res.changes > 0;
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
    },
    upsertEinpillRevision: (revision) => {
      putEinpillRev.run(
        revision.id,
        revision.sub,
        revision.medicationId,
        revision.effectiveDate,
        revision.pillsPerPackage,
        revision.usageMilli,
        revision.intervalDays,
      );
      return getEinpillRev.get(
        revision.sub,
        revision.medicationId,
        revision.effectiveDate,
      ) as unknown as EinpillRevisionRow;
    },
    listEinpillRevisions: (sub, medicationId) =>
      listEinpillRevs.all(sub, medicationId) as unknown as EinpillRevisionRow[],
    createEinpillPackage: (pkg) => {
      putEinpillPkg.run(pkg.id, pkg.sub, pkg.medicationId, pkg.addedDate, pkg.remainingPills);
      return getEinpillPkg.get(pkg.sub, pkg.id) as unknown as EinpillPackageRow;
    },
    getEinpillPackage: (sub, id) =>
      getEinpillPkg.get(sub, id) as unknown as EinpillPackageRow | undefined,
    listEinpillPackages: (sub, medicationId) =>
      listEinpillPkgs.all(sub, medicationId) as unknown as EinpillPackageRow[],
    updateEinpillPackage: (sub, id, patch) => {
      const sets: string[] = ["updated_at = datetime('now')"];
      const args: (string | number | null)[] = [];
      if (patch.addedDate !== undefined) {
        sets.push("added_date = ?");
        args.push(patch.addedDate);
      }
      if (patch.remainingPills !== undefined) {
        sets.push("remaining_pills = ?");
        args.push(patch.remainingPills);
      }
      args.push(sub, id);
      const res = db
        .prepare(`UPDATE einpill_package_additions SET ${sets.join(", ")} WHERE sub = ? AND id = ?`)
        .run(...args);
      if (res.changes === 0) return undefined;
      return getEinpillPkg.get(sub, id) as unknown as EinpillPackageRow;
    },
    deleteEinpillPackage: (sub, id) => {
      db.exec("BEGIN");
      try {
        delEinpillPausesForPkg.run(sub, id);
        const res = delEinpillPkg.run(sub, id);
        db.exec("COMMIT");
        return res.changes > 0;
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
    },
    createEinpillPackagePause: (pause) => {
      putEinpillPause.run(
        pause.id,
        pause.sub,
        pause.medicationId,
        pause.packageId,
        pause.startDate,
        pause.endDate,
      );
      return getEinpillPause.get(pause.sub, pause.id) as unknown as EinpillPackagePauseRow;
    },
    getOpenEinpillPackagePause: (sub, packageId) =>
      getOpenEinpillPause.get(sub, packageId) as unknown as EinpillPackagePauseRow | undefined,
    listEinpillPackagePauses: (sub, medicationId) =>
      listEinpillPauses.all(sub, medicationId) as unknown as EinpillPackagePauseRow[],
    closeEinpillPackagePause: (sub, id, endDate) => {
      const res = closeEinpillPause.run(endDate, sub, id);
      if (res.changes === 0) return undefined;
      return getEinpillPause.get(sub, id) as unknown as EinpillPackagePauseRow;
    },
    close: () => db.close(),
  };
}
