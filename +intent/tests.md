# Test strategy

## Principles

- Every feature gets acceptance criteria here **before** implementation; a feature is done when they pass.
- Unit tests with **Vitest** in `apps/app` (React Testing Library) and `apps/bff` (Fastify `inject`).
- End-to-end tests with **Playwright** against the web build are added once the first flow is stable (backlog).
- Android instrumentation tests are not planned.
- CI (GitHub Actions) runs lint, typecheck and all unit tests on every push and pull request.

## Acceptance criteria

### A01 Authentik login

- Unauthenticated user opening the app sees a login screen.
- `GET /api/config` serves the deployment's `authentik.issuer`/`authentik.clientId` without auth; the SPA builds its OIDC manager only after that fetch resolves and prefers those values over the baked `VITE_AUTHENTIK_*` ones, so one image works with different Authentik providers.
- Login redirects to Authentik (Authorization Code + PKCE) and returns to `/auth/callback` (web) or `einring://auth/callback` (Android).
- After login the app shows the user's display name.
- Access token is sent as `Authorization: Bearer` to the BFF; BFF rejects missing, expired or wrongly-signed tokens with `401`.
- Logout clears local tokens.

### A02 Connect Nextcloud (Login Flow v2)

- A Nextcloud-backed screen without a stored app password shows "Connect Nextcloud".
- Tapping it opens the Nextcloud login page in the system browser / new tab; completing it stores the app password in the BFF, encrypted, keyed by the Authentik `sub`.
- The app password is never returned to the client.
- Re-opening the screen after connecting shows data without a second login.

### A03 Nextcloud Tables – fixed table read-only (MVP)

- Superseded by A14 (D40): the module is application-scoped, not single-table.

### A04 Design tokens

- `packages/tokens` builds without errors; the CSS output contains both light and dark variable sets.
- No hard-coded colours, spacing or font sizes in component CSS – only token variables.

### A05 Builds

- `pnpm build` produces the web build; `pnpm --filter @einring/app cap sync android` succeeds; debug APK installs on emulator and device.
- GitHub Actions produces the debug APK artifact.

### A06 App information

- The authenticated layout shows an accessible info button in the top-right app bar.
- Activating it opens a localized information popover in German and English.
- The popover can be closed with its close button, Escape, or outside interaction, and focus returns to the info button.

### A07 Module framework

- `GET /api/modules` returns the enabled module set from `MODULES` env; disabling a module removes its BFF routes (404) and its app route + nav entry. The response also echoes the raw `MODULES` list as `enabled` (absent = unrestricted); app-only modules (e.g. `pdf`) are filtered by it — with `MODULES` set they must be listed to appear, and they are legal `MODULES` entries without a BFF counterpart.
- Per-module env `MODULE_<ID>_*` is validated at BFF startup; invalid config of an enabled module fails fast; a disabled module's invalid config does not.
- A frontend-only module can be enabled without a BFF part.
- A module requiring `nextcloud` shows the connect card instead of its content while the service is disconnected.
- Module labels and strings exist in DE + EN; theme tokens only.

### A08 Nextcloud Monitor

- "Server" view shows Nextcloud server health (load, memory, disk, update status) proxied via the serverinfo OCS endpoint; a missing serverinfo app produces a visible, localized error state, not a crash.
- "Talk" view lists user statuses, searchable and filterable by group; if the connected account lacks the provisioning scope the fallback behaviour is implemented and documented.
- Each Talk status row ends with the user's "last seen" timestamp (`lastLogin` from the provisioning API, exposed as `lastSeenAt` epoch ms): relative within the last week, absolute date beyond that, localized (DE + EN). Without provisioning access or for never-logged-in accounts it renders as "—".

### A09 Wiki (Collectives mirror)

- The wiki module syncs Collectives' markdown files from Nextcloud into the BFF's SQLite store; the app renders the local mirror only (read-only, no writes to Nextcloud).
- Sync covers the page tree and page content; deleted pages are pruned. `POST /api/wiki/sync` refreshes on demand and `GET /api/wiki/tree` auto-syncs when the cache is stale (`MODULE_WIKI_SYNC_TTL_S`).
- The UI offers navigation by collective and page and full-text search over titles and content (DE + EN).
- Without Collectives installed (404 on the `Collectives` folder), sync reports zero pages and the UI shows a localized empty state — no crash.
- `MODULE_WIKI_SOURCE_DIR` mirrors a local directory instead of WebDAV (basename = collective name; dot-dirs are skipped) for development seeding.
- All wiki endpoints require auth and return 424 while Nextcloud is disconnected; no credentials or tokens appear in responses.

### A10 Instance whitelabel

- `INSTANCE_NAME` sets the deployment's display name at runtime (no rebuild); it appears in the app header, browser tab (`<title>` of the served `index.html`), and name-bearing strings via `{{name}}` interpolation (DE + EN).
- `GET /api/config` exposes `name`, `tagline`, `cssVars` and `theme` without authentication; `name` defaults to `Einring` when unset.
- `INSTANCE_TAGLINE` overrides the login-page tagline; unset = app default, empty string hides it.
- `INSTANCE_THEME` selects a named theme shipped with the BFF (`apps/bff/themes/<name>.json` — `arr`, `manni`, `trurl`, `wit`, `wuttke`); its `light`/`dark` variable maps are injected into `index.html` as `:root{}` + `[data-theme="dark"]{}` blocks and served via `GET /api/config` for the dev server. Unknown names, non-`--` keys or unsafe values fail config at startup.
- Theme files are generated, not hand-written: `pnpm themes:build` (`scripts/build-themes.mjs`) builds the biti submodule's tokens and emits every `apps/bff/themes/<name>.json` from the curated biti-var → einring-var mapping table — colors per color scheme, full-fidelity dimensions (radius, spacing, font sizes up to lg, typeface). The output is deterministic; regenerating after a biti pin bump produces diffable artifacts. `--font-size-xl…6xl` and `--box-shadow-*` have no biti source and stay einring defaults.
- `INSTANCE_CSS_VARS` (JSON map of `--var:value`) is injected as a `:root{}` style block into `index.html` so branding applies before first paint; it is emitted after the theme block, so explicit overrides win. Malformed JSON, non-`--` keys or unsafe values fail config at startup.
- Whitelabel + `MODULES` compose: a deployment can run a restricted module set under a different title on the same image.

### A11 Embedded mode (Nextcloud External sites)

- Entering the app via `?embedded=nextcloud` marks the tab embedded (sessionStorage — survives SPA navigation); Authentik login is skipped and the "Connect Nextcloud" card is the sign-in.
- `POST /api/nextcloud/login-flow` without a bearer token returns `{login, flow}`; poll takes `{flow}` and pending flows expire after 10 minutes.
- Completing the poll anonymously stores the credential under `nc:<loginName>` and returns a `sessionToken`; the app stores it and sends it as `Authorization: Bearer` — it authenticates all `/api/*` routes like an Authentik JWT (`/api/me` answers the session's `sub`). With `EMBEDDED_CLAIM_REQUIRED=true` the poll instead answers `awaiting_claim` and only `POST /login-flow/claim {flow, code}` releases the session (A34).
- The app password never appears in any response, including the session-minting poll response.
- A poll without `flow` gets 400; an unknown/expired `flow` gets 409.
- `DELETE /api/nextcloud/connection` removes the credential AND the user's sessions — the dead token gets 401.
- The header "Abmelden" button is hidden in embedded mode — the session is minted by the Nextcloud flow, so there is no standalone logout action; disconnect stays reachable through the Nextcloud gate.
- Standalone deployments (`?embedded` absent) are unchanged: Authentik login, user-scoped flows, no session minted on poll.
- The served `index.html` carries `Content-Security-Policy: frame-ancestors 'self' <NEXTCLOUD origin>` so only the configured cloud may frame the app.

### A12 CSV Manager

- `POST /api/csv-manager/files` imports a CSV document (JSON `{name, csv}`; delimiter `,`/`;`/tab auto-detected; quoted fields with `""` escapes, CRLF/LF and BOM handled). The first record becomes the header row; data rows are padded/truncated to header width. Missing name/csv, empty documents, unbalanced quotes and over-limit uploads (`MODULE_CSV_MANAGER_MAX_ROWS`, `MODULE_CSV_MANAGER_MAX_BYTES`) are rejected.
- `GET /api/csv-manager/files` lists the caller's imported files (id, name, headers, row count, createdAt); `GET /api/csv-manager/files/:id` returns headers and rows including the per-row `done` flag. Files and rows are scoped to the authenticated `sub` — another user's id answers 404.
- `PATCH /api/csv-manager/files/:id/rows/:rowId` updates a row's cells and/or `done` flag; `POST /api/csv-manager/files/:id/rows` appends a row; `DELETE` removes single rows and whole files. All endpoints require auth.
- The app lists imported files, opens one as an interactive table — per-row "done" checkbox, inline-editable cells, −/+ steppers on numeric cells, add-row and row/file delete — in DE + EN, light + dark, token variables only.
- A frontend-roundtrip works end to end: import → listed file → edited cell/done flag/add row persists on reload.

### A13 Wiki LLM Q&A (RAG over the mirror)

- When `MODULE_WIKI_LLM_URL`/`_API_KEY`/`_CHAT_MODEL`/`_EMBED_MODEL` are configured, `POST /api/wiki/llm/index` chunks the caller's mirrored pages into `wiki_chunks` (heading-aware ~1–2 kB chunks, `Float32` embedding blobs) via `POST <LLM_URL>/embeddings`; unchanged pages reuse embeddings via the sync etag. `GET /api/wiki/llm/status` reports indexed chunk/page counts and whether LLM is configured.
- `POST /api/wiki/ask {question}` embeds the question, cosine-ranks the caller's chunks, prompts `<LLM_URL>/chat/completions` with the top-k chunks (`MODULE_WIKI_LLM_TOP_K`) and returns `{answer, sources: [{path, title}]}`. Provider requests carry `Authorization: Bearer <LLM_API_KEY>` when configured; **the API key never appears in any response**.
- The system prompt instructs the model to answer only from the supplied context and to say when the context lacks the answer; an empty index produces a localized "index first / not indexed" state, not a hallucinated answer.
- All LLM endpoints require auth, are scoped to the caller's `sub`, and answer **424** when LLM config is missing (the wiki mirror itself keeps working); provider errors surface as a localized error state, not a crash. The question body is validated (non-empty, length-capped).
- The wiki module shows a localized "Ask" input (DE + EN); the answer renders through the existing marked+DOMPurify pipeline and each source links to its mirrored page. When LLM is unconfigured the Ask UI is hidden or shows the localized disabled state.

### A14 Tables application (Nextcloud Tables context)

- With `MODULE_TABLES_APPLICATION_ID` set, `GET /api/tables` returns the application's name and its nodes (`{type: "view"|"table", id, title}`) read via the OCS v2 contexts endpoint. Unset → 424 plus a localized not-configured state in the app; a context 404 from Nextcloud surfaces as a localized error, not a crash.
- `GET /api/tables/nodes/<view|table>/<id>` returns `{kind, id, title, emoji?, columns (id/title/type/subtype/options), rows (id + raw cell values keyed by columnId)}` — view nodes read through `/api/1/views/{id}/*` (filters/sorting applied Nextcloud-side), table nodes through `/api/1/tables/{id}/*`. Unknown node type → 400; a node missing upstream → 404.
- `PATCH /api/tables/rows/<rowId>` writes typed cell values (`{data: {columnId: value}}` → `PUT /api/1/rows/{id}`); `POST /api/tables/nodes/<type>/<id>/rows` creates a row view/table-scoped; `DELETE …/rows/<rowId>` removes it (view-scoped delete for view nodes). All endpoints require auth and answer 424 while Nextcloud is disconnected.
- The app lists the application's nodes and renders the open one as an interactive grid: `selection`+`check` columns as checkboxes (the "done" pattern), `number` cells numeric with −/+ steppers, `selection` columns with options as dropdowns, `text` inline-editable, `datetime`/`usergroup` read-only. Add/delete row controls; DE + EN, token variables only.

### A15 EinChat + connector modules

- `GET /api/einchat/status` answers `{configured, tools: [names]}` — `configured` follows the global `LLM_*` vars; `tools` lists the `chatTools` of every enabled module. `POST /api/einchat/message {messages}` runs the tool-call loop (`tool_calls` → module `call` → tool results → re-prompt, max 5 iterations) and returns `{reply}`; unconfigured → 424, provider failure → 502.
- Wiki LLM keeps working unchanged on the global `LLM_*` config (no `MODULE_WIKI_LLM_*` left); the API key never appears in any response.
- `yamtrack`: `POST /api/yamtrack/credentials` verifies the API key against Yamtrack before storing it sealed per `sub`; `GET /api/yamtrack/status` and `DELETE` work per user; stored keys never leave the BFF. Its tools answer `{error:"not_connected"}` when the caller has no credential — user A's token is never used for user B. Tracked-media listing follows `pagination.next` across offset pages (200/page, capped at 1000 items per media type); a failing later page keeps partial results, a failing first page returns the upstream status.
- The app shows `/einchat` (thread + input + busy indicator, markdown replies, DE+EN) only when `configured`, and `/yamtrack` as a minimal connect/disconnect form.
- Wiki exposes `chatTools` too: `wiki_search {query}` embeds the query and returns top-k chunks with page paths/titles; absent when `LLM_*` unset; `not_indexed` when the user has no chunks.
- Per-user tool selection (EinChat data connections): `GET /api/einchat/tools` lists every collected tool with `{name, module, enabled}` (default enabled); `PUT /api/einchat/tools {disabled: [names]}` persists per `sub`; `/message` offers only enabled tools. The EinChat page shows a connections section toggling modules; a disabled module's tools never reach the model. Selection survives across sessions (BFF-persisted).
- Every einring module may expose an EinChat connector (`chatTools`); the Data connections panel lists one entry per *enabled* module that offers tools — modules disabled via `MODULES` never appear, and new modules surface automatically once they implement `chatTools`.
- Connector modules `audiobookshelf`, `navidrome`, `trek` share `yamtrack`'s credential-route shape (`GET /api/<id>/status`, `POST`/`DELETE /api/<id>/credentials` — verify-then-seal per `sub`, `MODULE_<ID>_URL` as optional default). Audiobookshelf tools return library matches with listening progress; Navidrome authenticates via Subsonic token (salted md5 — the stored password never appears on the wire) and returns artists/albums/songs; Trek uses `trek_` API keys and returns trips/itineraries. Each app module is the shared connect form (apiKey or username+password variant), DE + EN.

### A16 Email module (IMAP + JMAP)

- `email` uses the shared connector routes with username+password credentials: `POST /api/email/credentials {username, password, url}` where `url` selects the protocol — `imaps://host:993`/`imap://`/bare `host[:port]` for IMAP (verified by logging in), `https://`/`jmap://` for JMAP (verified by fetching the JMAP session with Basic auth and requiring the `urn:ietf:params:jmap:mail` capability). Auth failure → 401, unreachable or missing mail capability → 502; the secret is stored sealed per `sub` and never echoed.
- `GET /api/email/list` returns the last 5 INBOX messages (`{id, subject, from, date}` — `id` is the IMAP uid or JMAP email id) for the caller's account — 424 when not connected. `GET /api/email/message/<id>` returns the parsed body (`{subject, from, date, text, html?}`) — JMAP maps `textBody`/`htmlBody` `bodyValues`; 404 for unknown id, 400 for a malformed id. `DELETE /api/email/message/<id>` moves the message to the Trash mailbox on both protocols — IMAP: `messageMove` to the `\Trash` special-use mailbox (created when absent); JMAP: `Email/set` `mailboxIds` patch into `role:"trash"` — 404 for unknown id.
- The app `/email` page shows the connect form until linked, then the 5 newest mails (sender + subject + date); tapping one expands it and loads the body inline (text/plain preferred, sanitized HTML fallback) with a delete button that moves the mail to Trash and refreshes the list. DE + EN + RU + FR.
- EinChat gets `email_recent` (last 5 subjects/senders) and `email_read {id}` tools; without a credential they answer `not_connected`.

### A17 Gotify module

- `gotify` uses the shared connector routes with username+password: `POST /api/gotify/credentials` mirrors the Android app's login — it mints a **client token** upstream via `POST /client` (Basic auth) and stores only `{token, clientId}` sealed per `sub`; the password is never stored. `MODULE_GOTIFY_URL` may preset the instance URL. `DELETE /api/gotify/credentials` removes the upstream client (`DELETE /client/<id>`, best-effort) before dropping the local row.
- `GET /api/gotify/messages?limit=` returns the newest messages (`{id, appId, title, message, date, priority, contentType}` — `contentType` lifted from `extras["client::display"]`); `GET /api/gotify/applications` lists apps (`{id, name, description, token}`) so senders can be configured; `POST /api/gotify/applications {name, description?}` creates an app and returns its token; `DELETE /api/gotify/messages/<id>` and `DELETE /api/gotify/messages` remove one / all messages; `DELETE /api/gotify/applications/<id>` removes an app. All upstream calls use the client token (`X-Gotify-Key`); everything answers 424 when not connected, upstream auth loss maps to 401, unreachable to 502.
- `GET /api/gotify/stream` is an SSE endpoint: the BFF opens the upstream WebSocket `/stream?token=` and forwards each message frame — the client token never reaches the browser (EventSource can't send `Authorization`). The app merges streamed messages into the live list.
- The app `/gotify` page shows the shared connect form until linked, then the message list (app name, priority dot, title, time), expandable to a rendered body (markdown when `contentType` is `text/markdown`, plain otherwise, sanitized), with per-message delete and a delete-all action, plus an applications section (list with token, create, delete) — localized DE + EN + RU + FR.
- EinChat gets `gotify_recent_messages {limit?}` and `gotify_applications` tools; without a credential they answer `not_connected`.

### A18 EinHub (notification hub, default module)

- `einhub` is the first module: first nav entry and the app index route (`/` redirects to `/einhub`). Like every module it is gated by `MODULES` — when disabled, the next module takes the index slot.
- `BffModule` may expose `notifications(ctx, config)` → `{poll(sub)}` returning recent upstream items `{sourceId, title, body?, at?}`; disconnected or failing sources return `[]` — a broken source never breaks the hub.
- `GET /api/einhub/notifications` refreshes all enabled sources for the caller — throttled to `MODULE_EINHUB_REFRESH_SECONDS` (default 60) per `sub` — and answers `{notifications, unread}` newest-first. Items dedupe per user via `UNIQUE(sub, module, source_id)`; the first poll of a module seeds its items as **read** history (no alert storm on first connect).
- `POST /api/einhub/notifications/<id>/read` marks one notification read (404 for foreign/unknown ids); `POST /api/einhub/read-all` marks all of the caller's notifications read.
- `gotify` feeds pushed messages (sourceId = upstream message id, title/body/priority time); `email` feeds new INBOX envelopes (sourceId = message id). Both reuse their sealed per-user credentials — notification content reaches only the owning `sub`.
- The `/einhub` page lists notification cards (module name, title, body, time; unread highlighted) with a mark-all-read action; tapping a card marks it read and links to the source module page when that module is enabled. An Unread/All toggle next to the title defaults to **Unread** (read items hidden); **All** shows the newest 20 items including read ones. The nav entry carries an unread-count badge that updates while any page is open. DE + EN + RU + FR.
- EinChat gets an `einhub_notifications` tool listing the caller's recent notifications.

### A19 GitLab module (connector + notifications)

- `gitlab` uses the shared connector routes with a personal access token: `POST /api/gitlab/credentials {apiKey, url}`; the BFF verifies via `GET /api/v4/user` (`PRIVATE-TOKEN` header) before sealing per `sub`; auth failure → 401, unreachable → 502. `MODULE_GITLAB_URL` may preset the instance.
- `GET /api/gitlab/todos?limit=` returns the caller's pending GitLab todos (`{id, project, author, action, targetType, title, url, createdAt}`) — GitLab's API-side notification surface; 424 unconnected, 401 token rejected, 502 unreachable.
- `gitlab` exposes a `notifications` source (D42): pending todos become einhub items (`sourceId` = todo id, title = `<action>: <target title>`, body = `project · author`), so new assignments/mentions/failed pipelines surface in EinHub and the nav badge.
- The `/gitlab` page shows the shared connect form until linked, then the pending-todo list (action, title, project, time) linking to the upstream `target_url`; DE + EN + RU + FR.
- EinChat gets a `gitlab_todos` tool; without a credential it answers `not_connected`.

### A20 GitHub module (connector + notifications)

- `github` uses the shared connector routes with a personal access token: `POST /api/github/credentials {apiKey, url}`; `url` is the instance web URL (`https://github.com` default or a GHES host) — the BFF maps it to the REST base (`api.github.com` / `<host>/api/v3`). Verify via `GET /user` before sealing per `sub`; auth failure → 401, unreachable → 502. `MODULE_GITHUB_URL` may preset an instance.
- `GET /api/github/notifications?limit=` returns the caller's notification threads (`{id, unread, reason, title, type, repo, url, updatedAt}`); `url` is the web link (derived from the API subject URL). 424 unconnected, 401 token rejected, 502 unreachable.
- `github` exposes a `notifications` source (D42): notification threads become einhub items (`sourceId` = thread id, title = `<reason>: <subject title>`, body = `repo · type`), so mentions/review requests/CI results surface in EinHub and the nav badge.
- The `/github` page shows the shared connect form until linked, then the unread-thread list (reason, title, repo, time) linking to the upstream subject; DE + EN + RU + FR.
- EinChat gets a `github_notifications` tool; without a credential it answers `not_connected`.

### A21 Authentik module (connector + monitoring surface)

- `authentik` uses the shared connector routes with an API token: `POST /api/authentik/credentials {apiKey, url}`; `url` is the instance web URL (`MODULE_AUTHENTIK_URL` may preset it). Verify via `GET /api/v3/core/users/me/` (Bearer) before sealing per `sub`; auth failure → 401, unreachable → 502.
- `GET /api/authentik/status` returns an aggregate health snapshot `{account, version, counts, workers, tasks, events, fetchedAt}` assembled from best-effort `/api/v3` probes: `/admin/version`, `pagination.count` of users/groups/applications/outposts, `/admin/system_tasks`, `/admin/workers`, and the latest `/events/events`. Each probe degrades to `null` on 401/403/404 or failure — a non-admin token yields a partial status, never a wholesale 5xx; 424 unconnected, 502 when every probe fails.
- The Monitor page gains an **Authentik tab** (only while the `authentik` module is enabled) that renders the status — version/outdated, counts, workers, failed system tasks, recent events; when the module is enabled but not connected it links to `/authentik` instead.
- The `/authentik` page is primarily the connect/config surface (shared form until linked, then connected state + disconnect + the same status view); DE + EN + RU + FR.
- EinChat gets an `authentik_status` tool returning the same aggregate; without a credential it answers `not_connected`.

### A22 Nextcloud module (feature configuration)

- `nextcloud` (BFF, `requires: ["nextcloud"]`) stores per-user Nextcloud feature preferences in `module_settings` under `{"monitorTalk","monitorServer","tables","wiki"}` — all default `true` when unset.
- `GET /api/nextcloud/settings` returns `{settings}` merged with defaults; `PUT /api/nextcloud/settings` accepts a partial boolean map, merges it, persists, and returns the merged settings. Unknown keys rejected with 400; settings are scoped per `sub`.
- The `/nextcloud` page (inside the Nextcloud gate) shows the connection state and a checkbox per feature: Monitor Talk tab, Monitor server statistics, Tables, Wiki. Toggling saves immediately; DE + EN + RU + FR.
- The Monitor page honours `monitorTalk`/`monitorServer`: a disabled tab is not rendered; when both are off and no Authentik module is enabled the page shows a hint linking to `/nextcloud`.
- Disabling `tables` or `wiki` hides that module's nav entry for the user (a personal-preference filter — the routes stay reachable, the BFF endpoints keep working; EinChat tool control stays with the einchat data-connections UI).

### A23 Module activation menu (per-user integration selection)

- `settings` (BFF) stores the caller's disabled-module set in `module_settings` as `{disabled: string[]}`. `GET /api/settings/modules` returns `{disabled}`; `PUT /api/settings/modules` replaces it — 400 on non-string entries, unknown module ids, or `einhub` (index route, must stay enabled).
- The app header gains a hamburger menu where the info button was, with items **Modules** and **Info**; Info opens the existing popover content, Modules opens a dialog listing every BFF-enabled module (except einhub) with a checkbox — unchecking adds the id to the caller's disabled set; DE + EN + RU + FR.
- A disabled module disappears from the nav for that user (merged with the D46 nextcloud feature toggles), its EinHub notifications are filtered out of the displayed feed, and the Monitor Authentik tab hides when `authentik` is disabled. Routes and BFF endpoints keep working — preference-level filtering, not authorization (same as D46); server-side enablement stays `MODULES`.
- Re-enabling restores the module's nav entry and its previously collected EinHub items (the feed keeps collecting server-side).
- Every module settings page (D59) carries a "display in main menu" toggle at its top — the same `disabled` set as the Modules dialog, scoped to that module; toggling either surface updates the other.

### A24 EinMusic module (upload + playback + playlists + Navidrome)

- `einmusic` (BFF) stores MP3s as files under `DATA_DIR/einmusic/<trackId>.mp3` with metadata in `music_tracks` (sub, title, bytes, created_at) — files, not SQLite blobs, keeps the DB small and allows streamed reads. Playlists in `music_playlists` + `music_playlist_tracks` (ordered by `position`), all scoped per `sub`.
- `POST /api/einmusic/tracks?name=<file.mp3>` accepts the raw body as the track (`audio/mpeg`/`application/octet-stream`, ≤ 50 MB), derives the title from the filename; `GET /tracks` lists, `GET /tracks/:id/stream` serves the file with `Range` support (206 + `Content-Range`/`Accept-Ranges`, 416 on bad ranges), `DELETE /tracks/:id` removes file + row + playlist references; foreign ids → 404.
- Playlists: `GET/POST /playlists`, `GET /playlists/:id` (ordered tracks), `PUT /playlists/:id {name?, trackIds?}` (atomic replace), `DELETE /playlists/:id`; trackIds must belong to the caller (400 otherwise).
- Navidrome bridging reuses the sealed navidrome connector credential (D41): `GET /api/einmusic/navidrome/playlists` + `GET /navidrome/playlists/:id` map `getPlaylists`/`getPlaylist` results, `GET /navidrome/stream?songId=` proxies `stream.view` bytes with auth server-side; 424 when no navidrome credential exists.
- The `/einmusic` page: upload button + track list (play / add-to-playlist / delete), playlists section (create, expand, play in order, remove tracks, delete), and a Navidrome section showing its playlists when a credential exists (hint + link to `/navidrome` otherwise — shown only while the navidrome module is enabled). Playback fetches the stream through the BFF and plays it via an object URL — the bearer token can ride the fetch, an `<audio src>` could not (D48). DE + EN + RU + FR.

### A25 PDF module (in-app PDF display)

- `pdf` is a **frontend-only** module (no BFF counterpart): the `/pdf` page accepts a PDF via file picker (`application/pdf`) or via `?src=` carrying an `/api`-relative path fetched through the authenticated API client (D48 pattern).
- The document renders in-app with pdf.js (`pdfjs-dist`) — pages drawn to canvases fit to the container width, sequential render, cancellable on unmount/source change; works in browsers and the Android WebView where native PDF embeds do not exist.
- Filename or `?title=` shows as heading plus the page count; load/parse failures show a translated error; DE + EN + RU + FR.

### A26 Passman module (read-only vault viewer)

- `passman` (BFF, `requires: nextcloud`) proxies `GET /api/passman/vaults` → `/index.php/apps/passman/api/v2/vaults` and `GET /api/passman/vaults/:guid` → the vault with its (still encrypted) credentials; 424 when Nextcloud isn't connected, upstream status preserved through the global `NextcloudError` mapping.
- The `/passman` page lists vaults (name); selecting one prompts for the vault password, which is verified locally by SJCL-decrypting `challenge_password` — wrong password shows a translated error, never leaves the app.
- On unlock the credentials decrypt client-side (SJCL `ccm`/iter 1000/ks 256/ts 64, base64-wrapped): `password`, `url`, `description`, `custom_fields`, `files`, `otp`; label/username/email/tags are plaintext per the Passman API.
- Search filters on label/username/email/description/tags; clicking a tag filters to it; a copy button per password, url and each custom field writes to the clipboard (secret custom fields stay masked); a Lock button drops the key + plaintexts from memory.
- `credential.tags` is normalized defensively — the API returns `{text}[]`, a lone `{text}` object, an assoc-array object, or a JSON string depending on PHP serialization; any shape flattens to a string list, never throws.
- Read-only: no mutation endpoints, no EinChat tool (D50). DE + EN + RU + FR.

### A27 Talk module (basic chat + image send)

- `talk` (BFF, `requires: nextcloud`): `GET /api/talk/rooms` lists conversations (token, displayName, type, unread, lastMessage preview); `GET /api/talk/rooms/:token/messages?lastKnown=&limit=` returns history (`lookIntoFuture=0`, `setReadMarker=0` — never moves the read marker); `POST /rooms/:token/messages {text}` sends with a generated `referenceId`.
- `POST /api/talk/rooms/:token/image?name=<file>` takes raw image bytes (≤ 20 MB): MKCOL `Talk/` (405 ok) → PUT into `Talk/<name>` (sanitized, collision-suffix) → OCS `files_sharing` share `shareType=10` → 201 with the created message; `GET /api/talk/file?path=` proxies file bytes for inline display (path must not escape the files root — `..` rejected 400).
- The `/talk` page: room list (name + unread badge + last-message preview), message pane (bubbles with actor name + time, image attachments rendered via authenticated blob → objectURL, system messages styled), composer (text input + Enter/send + image attach button), polls messages every ~4 s while a room is open and rooms every ~30 s. Read marker untouched. DE + EN + RU + FR.
- EinHub shows Talk rooms with `unreadMessages > 0` as notification items (D42); no EinChat tool (D51).

### A28 Matrix module (basic chat + file upload)

- `matrix` is a `userPass` connector (`MODULE_MATRIX_URL` optional default): `POST /api/matrix/credentials` does `m.login.password` and seals the returned `{accessToken, userId, deviceId}` — the raw password is never persisted; `DELETE` logs out upstream (`/_matrix/client/v3/logout`, best-effort) then drops the row.
- `GET /api/matrix/rooms` → joined rooms with resolved `m.room.name` (id fallback); `GET /api/matrix/rooms/:id/messages?from=&limit=` → `dir=b` event chunk + `end` token; `POST /rooms/:id/messages {text}` → `m.text` with generated txnId; `POST /rooms/:id/file?name=` → `media/v3/upload` then `m.image`/`m.file` message; `GET /api/matrix/media?mxc=` → proxied `download` bytes (mxc:// only, else 400). 424 when not connected.
- The `/matrix` page: `ConnectorPage` until connected; then room list → drill-in chat pane (sender localpart, timestamp, images inline via authenticated blob, other events collapsed to system lines), composer with text + file attach. Polls rooms 30 s / messages 4 s. DE + EN + RU + FR.
- EinHub gets a Matrix unread item from `unread_notifications` (D42); `matrix_rooms` lists room names to EinChat (no message content, D52).

### A29 Module navigation: search + tag filter

- Every `AppModule` with a nav entry declares `nav.group` (a `nav.group.*` i18n key) used as its filter tag: core (einhub, einchat), data (tables, wiki, csv-manager, pdf, passman), media (audiobookshelf, navidrome, einmusic), communication (email, gotify, talk, matrix), integrations (yamtrack, trek, gitlab, github), system (monitor, authentik, nextcloud).
- The nav renders a flat alphabetical list of module links — EinHub always first, the rest ordered by translated name. A search input filters by name (case-insensitive substring); a **Tags** button to its right opens a multi-select dropdown of the group tags and restricts the list to modules carrying any selected tag. Filters combine (search AND tag selection); a "no matches" hint shows when nothing fits.
- The EinHub unread badge keeps rendering on its nav link. All filtering honours the existing visibility rules (MODULES registry, D46 Nextcloud toggles, D47 per-user disablement); labels and hints are translated DE + EN + RU + FR.

### A30 EinDAV (contacts, calendar, files via DAV — Android device sync)

- `eindav` (BFF, `requires: ["nextcloud"]`) speaks CardDAV/CalDAV/WebDAV against `/remote.php/dav/{addressbooks,calendars}/users/<login>/` and the files root with the stored Nextcloud credential: `GET /api/eindav/addressbooks`, `GET /api/eindav/contacts?book=`, `PUT/DELETE /api/eindav/contact`, `GET /api/eindav/calendars`, `GET /api/eindav/events?cal=&from=&to=`, `PUT/DELETE /api/eindav/event`, `GET /api/eindav/files?path=`, `GET /api/eindav/file?path=` (download), `PUT/DELETE /api/eindav/file?path=`, `POST /api/eindav/folder?path=`. 424 unconnected; upstream status mapped; `..` path segments and object hrefs outside `/remote.php/dav/` rejected with 400.
- Contacts are exchanged as vCard 3.0 (the BFF parses FN/EMAIL/TEL/NOTE for display and composes vCards from structured fields for writes); events as iCalendar VEVENT (parses UID/SUMMARY/DTSTART/DTEND/LOCATION/DESCRIPTION, composes from structured fields). Writes use PUT to the object's href (new objects get a `<uid>.vcf|.ics` name); deletes use DELETE on the href.
- `eindav_contacts` is the module's EinChat tool (D41): searches all of the user's CardDAV address books by name/email/phone substring and returns `{book, fn, emails, tels, note}` (max 50) — parsed fields only, never the raw vCard; `{error: "nextcloud is not connected"}` when unlinked.
- The `/eindav` page has three tabs: Contacts (book picker, list, inline edit form, delete, per-contact `.vcf` export, **Sync to device** on Android), Calendar (calendar picker, from/to range, event list, inline edit form, all-day toggle, delete, per-event `.ics` export, **Sync to device** on Android), Files (breadcrumb browser, upload, new folder, download, delete). DE + EN + RU + FR.
- Android device sync (D54): the `EinDav` Capacitor plugin registers the `einring` AccountManager account and real contacts/calendar sync-adapter services; JS passes the already-parsed contacts/events — no HTTP or credentials in native code. Sync is two-way: `pullChanges` surfaces provider `DIRTY` rows which the app writes back through the BFF (`markClean` stamps the new server uid), then server state is pushed down as a full replace. Manifest gains READ/WRITE_CONTACTS + READ/WRITE_CALENDAR + READ/WRITE_SYNC_SETTINGS, requested at runtime via the plugin's permission aliases.

### A31 Recipes module (Nextcloud Cookbook format, read-only display)

- `recipes` (BFF, `requires: ["nextcloud"]`) reads the user's Cookbook folder via WebDAV: `GET /api/recipes` lists recipes under `MODULE_RECIPES_FOLDER` (default `Recipes`) by PROPFINDing the folder and parsing each subfolder's `recipe.json` (schema.org JSON-LD); `GET /api/recipes/:id` returns the parsed recipe; `GET /api/recipes/:id/image` proxies `full.jpg`/`thumb.jpg` bytes so the bearer token stays server-side. 424 unconnected; missing folder → empty list, missing recipe → 404.
- Parsed shape: `{id, name, description, image(bool), keywords[], category, cuisine, servings, prepTime/cookTime/totalTime (ISO-8601 raw), ingredients[], instructions[]}` — instructions flatten HowToStep `text` and HowToSection `itemListElement` entries, tolerating strings; tolerant of Cookbook's varied field shapes (string or array keywords, image as string or `url` object).
- The `/recipes` page lists recipes (name, keyword chips, total time) with a search box; tapping opens a detail pane (image, description, servings/times, ingredient list, numbered instruction steps, back). Read-only per the ask. DE + EN + RU + FR.
- `recipes_search` EinChat tool (D41): name/keyword/ingredient substring search over the parsed list, returning `{id, name, ingredients[]}` — enough for the model to answer "what can I cook with X" without shipping full instructions.

### A32 School module (music-school management)

- `GET /api/school/me` returns `{roles, person}` — roles derived from the Authentik `groups` claim mapped through `MODULE_SCHOOL_GROUP_ADMIN/TEACHER/PARENT/STUDENT` (defaults `einring-school-*`); `person` is the caller's linked profile or null. All `/api/school/*` endpoints require auth; role checks run server-side — teacher scope = own lessons/students, parent scope = own household children, student scope = self.
- Persons/households: admin CRUD on `school_persons` (`kind` student/guardian/teacher/staff, contact fields, `billing_mode` + rates) and `school_households` with member links; `POST /persons/:id/link` binds an Authentik `sub` to a profile explicitly (no auto-match). `DELETE /persons/:id` anonymizes (GDPR) while financial records persist; `GET /persons/:id/export` dumps the person's data as JSON.
- Scheduling: `school_lesson_series` (teacher, type, weekday, time, duration, validity range, student set) materializes `school_lessons` lazily on read (unique per series+date); holiday/closure ranges are skipped, and adding a holiday auto-cancels already-materialized lessons in range. Per-lesson edits (time, substitute teacher, per-student removal) never touch the series.
- Conflicts: `POST /lessons/check` and writes run detection for teacher double-booking, student double-booking, teacher absence, holiday, outside-availability — non-admin save answers 409 with `conflicts[]`; admin may `force` (stored `override_conflicts`, audit entry).
- Cancellations: statuses `cancelled_school|cancelled_teacher|cancelled_parent`; parents report absences for their children (`POST /lessons/:id/report-absence`, optional make-up request); make-up lessons link via `makeup_for_lesson_id` and `school_makeup_requests`.
- Availability: teachers maintain weekly windows and absence ranges; admin sees all teachers.
- Attendance: per lesson+student `attended|absent_excused|absent_unexcused|cancelled`, plus private note, parent-visible note and practice task; `marked_by_sub`/`marked_at` recorded.
- Billing: `POST /invoices/generate {period}` creates draft invoices per household — flat fee, per attended/billable lesson (billable = attended + absent_unexcused, plus `absent_excused`/`cancelled_parent` when enabled in settings), or per scheduled lesson; lesson-type rate with per-student override; active rental lines; household `discount_pct` as discount line. Payments tracked per invoice (`paid` auto-set when covered); `GET /invoices/:id/pdf` and `GET /invoices.csv?period=` export; parents see only their household's invoices.
- Instruments: inventory (serial, condition, status, monthly rate) + rentals with start/end; overdue returns visible; active rentals billed monthly.
- Messaging: threads (direct + announcement audiences: all/parents/teachers/students) — in-app messages are the source of truth; `school_deliveries` tracks channel fan-out (in-app now; Matrix bot via `MODULE_SCHOOL_MATRIX_*` when configured; WhatsApp manual). Recipients see only their own threads; announcements are read-only for recipients.
- Events: concerts/recitals/exams with participants, pieces, rehearsals; parents confirm/decline their children's participation.
- Audit: every sensitive write (persons, series, lessons, invoices, instruments, events, overrides, linking, anonymization) appends `school_audit` with actor `sub`; `GET /audit` is admin-only.
- Import/seed: `POST /import/csv {kind, csv}` imports persons/instruments (header-mapped columns); `POST /seed` inserts demo data only when the store is empty and `MODULE_SCHOOL_SEED` is set.
- App: `/school` module page with role-aware sub-navigation (Today, Calendar, Series, People, Availability, Holidays, Instruments, Invoices, Messages, Events, Settings) — each surface renders only what the caller's roles allow; DE + EN + RU + FR, token variables only.

### A33 School homework (assignments with media submissions)

- Homework library: staff CRUD on `school_homework` (title, markup `body`, optional inline `musicxml` text + `musicxml_name`); a teacher sees/edits only own items, admin sees all.
- `POST /homework/assign {homeworkId, studentIds[], note?, dueDate?}` upserts `school_homework_assignments` (status `assigned`); teachers may only assign own homework to their own students (`teacherStudentIds`), admin unrestricted. Assigning posts a notification into a direct thread with the student's (and guardians') subs, fanned out through the D56 delivery layer.
- Submission: `POST /homework/assignments/:id/submissions {message}` (the linked student or a guardian of that student) then `PUT /homework/submissions/:id/media?name=` with raw audio/video bytes (50 MB cap, `application/octet-stream` parser). Assignment status becomes `submitted` when media is attached; staff set `reviewed` + `feedback` via `PATCH /homework/assignments/:id`. A submission notifies the owning teacher the same way.
- `GET /homework/assignments` is scoped: admin all, teacher = assignments on own homework, student = own, guardian = household children's; each row carries homework title, student name, note/due/status/feedback and its submissions (message + media metadata).
- `GET /homework/submissions/:id/media` streams the stored file (`DATA_DIR/school-media/<id>`, `MODULE_SCHOOL_MEDIA_DIR` override) only to admin, the homework's teacher, the assigned student or their guardians.
- App: `/school` gains a Homework tab — teachers manage library + assign + review submissions (inline audio/video player); students/guardians see assignments, download the MusicXML sheet and submit message + file. DE + EN + RU + FR, token variables only.

### A34 Login-flow claim binding + upstream hardening (security)

- `POST /api/nextcloud/login-flow` returns `{login, flow}` for every caller; upstream `login`/`poll.endpoint` outside the configured `NEXTCLOUD_URL` origin are rejected.
- `POST /login-flow/poll` requires the flow id and returns `pending` → `awaiting_claim` — never a credential or session. The completed app password stays parked on the flow.
- On upstream completion the BFF writes `einring-sign-in-<6-digit-code>.txt` into the completer's own Nextcloud files; `POST /login-flow/claim {flow, code}` is the only path that stores the credential (Authentik callers → own `sub`; anonymous → `nc:<login>` + einring session token).
- Exception: anonymous-initiated (embedded) flows skip the claim step by default — the completing poll stores the credential on `nc:<login>` and returns the session token directly, and no claim file is written. `EMBEDDED_CLAIM_REQUIRED=true` restores the claim step; Authentik-initiated flows are always claim-bound.
- Wrong codes → 401 (attempts capped per flow); rate limits bound flow start/poll/claim per IP; abandoned `login_flows` rows are pruned.
- `DELETE /nextcloud/connection` and credential replacement revoke the superseded app password upstream (`DELETE /ocs/v2.php/core/apppassword`) — failures are logged/surfaced.
- The app shows a code-entry step between polling and "connected".

### A35 School authorization floor + scoping (security)

- Every `/api/school/*` request from a caller with zero school roles answers 403 — a de-roled user cannot ride a lingering person link.
- A teacher-role caller without a resolvable teacher person fails closed on `GET /persons`, `GET /persons/:id` and `GET /reports/attendance`.
- Enrollment writes (`POST/PATCH /series`, `POST /lessons`, `PATCH /lessons/:id` addStudentIds, `PUT /events/:id/participants`) reject non-student or inactive person ids with 422.
- `PATCH /lessons/:id`: substitutes may only edit `cancelReason`/`notes`; `status=cancelled_school` and teacher reassignment are admin-only; roster edits require owner/admin.
- Lesson reads: parents/students get only their own students' rows with private fields stripped; a teacher's view of foreign lessons reduces to an opaque busy slot.
- `POST /lessons/:id/report-absence` rejects non-`scheduled`, past-date and already-marked lessons (409) unless admin; `makeupRequestId` must be an open request of a listed student.
- `POST /lessons/check` for non-admins only probes own teacher + own students.
- Rentals/instruments and announcement appends are scoped (teacher-assigned students; announcement append = creator or admin); event mutation is restricted to admin/owning teacher.
- Reviewed homework submissions and their media are immutable (409); deleting homework cascades to assignments, submissions and media files.
- `school_today` chat tool applies the same caller scoping as the REST routes; role-less callers get no lessons.
- Person anonymization scrubs name copies in invoice labels, thread/message/delivery/audit subs, lesson private notes and deletes homework submissions + media; the JSON export covers all of them.

### A36 Resource bounds + serialization (security)

- `parseCsv` rejects header width above `MODULE_CSV_MANAGER_MAX_COLS` (default 500) and a `rows × cols` cell budget before padding — a ~5 MB CSV cannot OOM the BFF.
- EinDAV uid values match `[A-Za-z0-9._-]{1,128}`; DAV hrefs must resolve inside `/remote.php/dav/` on the configured origin; `vcardEscape` normalizes CR.
- EinMusic enforces a per-user aggregate quota (`MODULE_EINMUSIC_MAX_TOTAL_BYTES`, `MODULE_EINMUSIC_MAX_TRACKS`) in addition to the per-request body limit.
- Connector credential overwrite revokes the superseded upstream credential first; `DELETE /credentials` returns 502 when upstream revocation fails.
- Wiki sync/index/ask and einchat message enforce per-sub request budgets (429).
- External-sender markdown/HTML (Gotify, Wiki, EinChat, Email) is rendered with `<img>` stripped; the served index CSP includes `img-src 'self' data: blob:`.
- Upstream HTTP calls carry default timeouts; login-flow poll refuses redirects (`redirect: "error"`).

### A37 Multiple email accounts (D60)

- `GET /api/email/accounts` lists the caller's mail accounts `{id, username, url}`; a legacy bare `email` credential appears as account `default`.
- `POST /api/email/accounts {username, password, url}` verifies per protocol and stores sealed under `email:<slug>` (`username@host` — re-adding overwrites). A **bare host** auto-probes: JMAP first (`/.well-known/jmap` + mail capability → stores `https://host`), then IMAP (→ `imaps://host`); a JMAP 401 short-circuits to 401. An explicit `jmap://`/`imaps://`/`imap://`/`https://` scheme pins the backend. The settings form's protocol dropdown maps to this (auto = bare host). 401 auth failure, 502 unreachable; the secret is never echoed.
- `DELETE /api/email/accounts/<id>` removes the account; 404 unknown id.
- `GET /api/email/list` merges the newest messages across all the caller's accounts (composite id `accountId|messageId`, each item carries `account`), newest first; 424 when no accounts exist; one failing account does not break the list.
- `GET`/`DELETE /api/email/message/<accountId|messageId>` operate on the owning account — 404 for unknown message or account.
- EinHub dedupes by composite `sourceId` across accounts; `email_recent`/`email_read` accept composite ids.
- The email settings page (D59) lists accounts with add/remove; the `/email` inbox shows the merged list with an account tag. DE + EN + RU + FR.
- One shared `EmailAccountForm` drives both add paths: the settings-page add card and the `/email` empty state when no account exists (posting to `/api/email/accounts`, not the legacy `/credentials` route). The form clears its fields after a successful add.

### A38 Stalwart module (read-only server info, D62)

- `POST /api/stalwart/credentials {username, password, url}` verifies by fetching `/.well-known/jmap` with Basic auth and requiring the `principals` capability → connected; 401 auth failure, 502 unreachable/missing capability; secret sealed.
- `GET /api/stalwart/info` returns `{capabilities, apiUrl, counts}` from the session; 424 when not connected.
- `GET /api/stalwart/principals` returns principals grouped `{accounts, groups, lists, roles, domains}` plus `mailDomains` — batched `Principal/query`+`get` (and `Domain/query`+`get`), each item `{id, name, email?, description?}`; only `query`/`get` calls are issued.
- The `/stalwart` page renders the capabilities and one section per principal type; `stalwart_info`/`stalwart_principals` chat tools answer the same data (`not_connected` without a credential).
- All traffic through `ctx.fetchImpl`; secret never in responses. DE + EN + RU + FR.

### A39 Release APK pipeline (D63)

- Pushing a `v*` tag produces a GitHub release named after the tag carrying exactly one signed `einring-<tag>.apk`.
- The APK's `versionName` equals the tag and `versionCode` increases across releases, so Android accepts Obtainium-driven updates.
- Signing uses only the Actions-secret keystore; the keystore file is never committed and never uploaded as an artifact.
- The APK's bundled web assets are built with `VITE_API_URL` pointing at the deployment BFF; OIDC config still resolves at runtime via `/api/config`.
- Without the `EINRING_*` env vars `assembleRelease` still builds (unsigned, `versionCode` 1) — local builds and the CI debug-APK job are unaffected.

### A40 Scheme-less connector URLs (D65)

- Entering `host.tld` in a `ConnectorPage` URL field normalizes to `https://host.tld` on blur and on submit; values that already contain `://` are unchanged.
- The email add-account form does not prepend — a bare host still triggers the JMAP/IMAP probe (A37).

### A41 Postges module (per-user Postgres table browser)

- `POST /api/postges/credentials {url}` accepts only `postgres://`/`postgresql://` strings (else 400), verifies by opening a connection and running `SELECT 1` (auth failure → 401, unreachable → 502), seals the full string per `sub` and stores a credential-free `host:port/db` display url; the secret never appears in any response.
- `GET /api/postges/status` → `{connected, url, readOnly}`; `DELETE /credentials` disconnects. All data endpoints answer 424 while unconnected and require auth.
- `GET /api/postges/tables` lists user-schema tables/views/materialized views with kind + planner row estimate; `GET /api/postges/tables/:schema/:name/rows` returns columns (name/type/nullable/pk position/internal flag), rows and total, with `q` ILIKE across text columns, `sort`/`dir`, `offset`/`limit` capped at `MODULE_POSTGES_MAX_PAGE`.
- Columns with internal udts (e.g. pgvector `vector`) are flagged `internal` — never rendered, searched or writable.
- Mutations (`POST`/`PATCH`/`DELETE .../rows`, addressed by primary-key values) are mounted only when `MODULE_POSTGES_READ_ONLY=false` (default `true`); pk-less tables → 400, unknown/internal columns → 400, unmatched pk → 404.
- The `/postges` page: connect card → table list with client-side filter → searchable, sortable, paginated grid → row editor (text inputs, checkboxes for booleans; pk read-only on edit, omittable on insert). DE + EN + RU + FR; read-only deployments hide all mutation controls.

### A42 Aufmass module (specialized Tables application)

- `aufmass` (BFF, `requires: ["nextcloud"]`) is a specialized copy of the tables module: identical endpoint set mounted under `/api/aufmass` (`GET /`, `GET /nodes/:type/:id`, `PATCH /rows/:rowId`, `POST/DELETE /nodes/:type/:id/rows`), reading and writing its own Nextcloud Tables application (context) configured via `MODULE_AUFMASS_APPLICATION_ID` — independent of `MODULE_TABLES_APPLICATION_ID` so both modules can run against different contexts. Unset → 424 plus the localized not-configured state.
- The `/aufmass` page mirrors the tables page behaviour (application node list, interactive grid, add/delete row, per-type cell editors) with its own i18n subtree `modules.aufmass` in DE + EN + RU + FR; nav group `data`.
- **Restmenge (FR-008, plan decision #2 — BFF-computed)**: `MODULE_AUFMASS_PLANNED_COLUMN`/`MODULE_AUFMASS_VERBAUT_COLUMN` (defaults `Anz`/`Verbaut`, title-matched case-insensitively) select the quantity columns. When a node's columns contain both, the response appends a synthetic column `{id: -1, title: "restmenge", type: "computed", computed: true}` whose cells carry planned − verbaut (empty `Verbaut` counts as 0; non-numeric planned → empty cell). `PATCH /rows/:rowId` recomputes the value in its response; nodes without both columns get no synthetic column. The grid renders computed columns read-only with a localized header.
- **Wer/wann (FR-005)**: rows expose the Tables row meta `createdBy`/`createdAt`/`lastEditBy`/`lastEditAt`; the grid shows the last editor and timestamp in a trailing meta column ("—" when absent).
- **Status/entfällt/zusätzlich (FR-009)**: status travels as a `selection` column (options from the schema — dropdown edit); a `selection`+`check` column titled matching `entfällt` renders as a checkbox and strikes/dims the whole row; new (unplanned) positions are appended via add-row. `Raum`/`LV-Nummer` stay text-editable for manual assignment (FR-011); `Verbaut` keeps the number stepper.
- **Summen (FR-013)**: a footer row sums every `number`/computed column that has at least one numeric cell value.
- Mutation errors surface upstream: `PATCH`/`POST`/`DELETE` row routes return the `NextcloudError.status` when it is < 500 (else 502) instead of collapsing to 502, and the `/aufmass` page shows mutation failures in a localized dialog rather than silently.

### A43 EinChat MCP server (spec: `+wit/specs/einring/einchat-mcp/`)

- `devin mcp add einchat <BFF-url>/api/einchat-mcp/mcp` with a valid per-user token: `initialize` + `tools/list` over Streamable HTTP returns exactly the calling user's enabled, non-disabled module `chatTools` (SC-001, US3).
- `tools/call` with schema-valid arguments executes the module tool with the caller's sealed credentials and returns its result (SC-002); arguments failing the tool's declared JSON schema are refused before dispatch.
- Disabled or unknown tool names are refused without execution (SC-003).
- Missing, unknown or revoked MCP tokens get `401` on every MCP request (SC-004); the token authenticates the MCP endpoint only.
- Every `tools/call` writes an audit log line (user, tool name, argument hash, result status) (SC-005); tokens and plaintext arguments never appear in logs.
- MCP calls are rate-limited (SC-006).
- The endpoint lives in the `einchat-mcp` module (own `MODULES` entry) and works without LLM configuration; v1 is stateless tools-only (`initialize`, `notifications/initialized`, `ping`, `tools/list`, `tools/call`) — no resources/prompts/sampling, `GET` → 405.
- Token management in the einchat module's settings view (`/einchat/settings`): create (shown once, stored hashed, optional label), list, revoke.

### A44 Talk room allowlist + deployment module titles (D67)

- `MODULE_TALK_ROOMS=<token,token>` scopes the talk module's surface to the listed Talk conversation tokens: `GET /api/talk/rooms` returns only allowed rooms plus `{member:false}` stubs for allowed tokens the user hasn't joined; the EinHub unread poll filters to the same set. Unset = all rooms (unchanged). Message/image/file routes keep answering any token — filter semantics (preference), not authorization.
- A single resolved room auto-opens its conversation without the room list; multiple rooms keep the list. Rooms the user hasn't joined show a localized "not a member" hint; opening one surfaces the upstream error.
- `MODULE_<ID>_TITLE=<literal>` overrides any module's display name for the deployment: `GET /api/modules` carries it as `title`, and nav links, nav sort/search, the settings gear aria-label and the Modules dialog use it instead of the i18n key. Unset = i18n title; single literal across locales.

### A45 Module-finder nav gate (D68)

- `EINRING_NAV=false` hides the two module-discovery surfaces: the nav sidebar's search/tags controls and the Menu's Modules entry. Unset or any truthy value = current behavior (bool parsing: only `0`/`false`/`no`/`off`, case-insensitive, mean false). Display gate only — `GET /api/modules` and all module routes keep answering.
- The flag ships on the public `GET /api/config` response as `nav`; older images ignore the unknown env var.

### A46 Module versions (D69)

- Every `BffModule` declares a required semver `version` literal; `GET /api/modules` returns it per enabled module (aufmass reports `0.3.6` at introduction). A module without `version` fails the registry.
- `resolveAppModules` attaches the registry version to `AppModule`; frontend-only modules without a registry entry set `version` on `AppModule` directly.
- The header Info dialog lists every enabled module — backend and frontend-only — with its resolved version next to the app version.

### A47 EinChat input placeholder env + page layout (D33)

- `MODULE_EINCHAT_PLACEHOLDER=<literal>` surfaces as `placeholder` on `GET /api/einchat/status` and overrides the chat input's localized example question; unset = the i18n default. Single literal across locales (same reasoning as D67 titles).
- The EinChat page renders the data-connections ("Datenverbindungen") section below the message input row.
- The `.chat-thread` container reserves no dead height — it hugs its content; assistant markdown bubbles render without phantom blank lines (`pre-wrap` applies to user bubbles only).

### A48 Image version labels + tags (spec: `+wit/specs/einring/image-version-labels/`)

- Every published image carries `org.einring.app.version` (app semver) and `org.einring.modules` (sorted JSON `{moduleId: version}` covering BFF and frontend-only modules), readable via `docker manifest inspect`/`skopeo inspect` without pulling or running.
- Every build is tagged `latest`; `v*` pushes also tag the release name, branch pushes also `sha-<commit>`. No per-module image tags are emitted.

### A49 EinMusic YouTube download — MusicDL (spec: `+wit/specs/einring/einmusic-ytdl/`)

- `POST /api/musicdl/downloads` with a valid YouTube http(s) URL creates a persisted job and returns its id immediately; invalid/non-YouTube URLs are rejected before any child process runs (SC-004).
- A video URL produces one EinMusic track that lists and streams like an upload (SC-001); a playlist URL of N videos produces N tracks (SC-002).
- Per-item failures are reported on the job without losing the other items (SC-003); job state (SQLite `musicdl_jobs`) survives page reload.
- Resubmitting an already-imported video id reports the existing track instead of duplicating (dedupe by `source_video_id`).
- Downloads count against the upload quota; items beyond quota fail and keep no files (SC-005); playlists over 50 items are rejected up front.
- The `musicdl` module is independently toggleable via `MODULES`; missing python/yt-dlp fails the job with a clear error, not a hang.
- App `musicdl` page submits URLs and shows per-item results; all strings localized de+en, token styling only (SC-006).

### A50 MDM managed configuration — `einring_api_url` (spec: `+wit/specs/common/android-appconfig/`)

- `apps/app/android` declares `res/xml/app_restrictions.xml` with the string restriction `einring_api_url` (title/description via string resources) and registers it through the `android.content.APP_RESTRICTIONS` meta-data inside `<application>` (FR-001..FR-003).
- The `AppConfig` Capacitor plugin reads `RestrictionsManager.getApplicationRestrictions()` through one typed getter per key; absent service, missing bundle, blank or whitespace-only values resolve to "not configured" without crashing (FR-004, FR-005).
- On Android a pushed `einring_api_url` overrides the baked `VITE_API_URL` before the first BFF request (`/api/config` and OIDC settings resolution); scheme-less values normalize to `https://…` and trailing slashes are stripped (FR-006, FR-007 — applied once at startup).
- With no managed configuration the app behaves identically to before: the `VITE_API_URL` build default applies unchanged (NFR-002); the mechanism uses standard Android APIs only — no vendor SDK — and never logs managed values (NFR-001, NFR-003).
- `DEPLOYMENT.md` documents the Knox Manage procedure for assigning managed configuration to `de.wit.einring` (FR-010).
- Manual e2e on a Knox Manage–enrolled device: a pushed `einring_api_url` reaches the plugin and the app talks to that BFF; clearing the key restores the build default (SC-001, SC-002, FR-009). einring v1 declares a single key — the spec's config-group criterion (SC-005) is not exercised.

### A51 Whitelabel variant APK (workflow: `build-apk-variant.yml`)

- Manual `workflow_dispatch` builds a signed release APK with dispatch inputs for `slug`, `app_id`, `app_name`, `redirect_scheme`, `modules`, `api_url`, `authentik_*`, `icon_url`, `icon_bg` and `version_name`.
- `app_id` maps to Gradle `applicationId` via `-PappId` (default `de.wit.einring`); `app_name` patches `strings.xml` `app_name`/`title_activity_main` XML-escaped; `redirect_scheme` != `einring` rewrites the manifest intent-filter and the app's `nativeRedirectUri` (`VITE_REDIRECT_SCHEME`).
- `VITE_MODULES` (csv) intersects the bundled app modules with the BFF registry result in `resolveAppModules`; unset = no app-side restriction. BFF `/api/config` branding (name/theme/cssVars/nav) still applies at runtime.
- `icon_url`/`icon_path` (optional; repo path `brands/<slug>/icon.png` wins) loads a 1024x1024 PNG and regenerates Android icon + splash assets via `@capacitor/assets`, composited over `icon_bg`. Per-customer wrappers (e.g. `build-apk-wuttke-app.yml`) call it as a reusable workflow with fixed inputs.
- Output: signed APK artifact `einring-<slug>-<version>.apk` (same keystore as release-apk); `version_name` defaults to `apps/app/package.json` version.

### A52 MDM managed configuration — autologin credential group (spec: `+wit/specs/common/android-appconfig/`)

- `app_restrictions.xml` additionally declares `einring_username` and `einring_app_password` (string type, title/description via string resources); the `AppConfig` plugin exposes one typed getter per key (FR-001, FR-004).
- Both keys configured → at startup the app POSTs them to `POST /api/nextcloud/managed-session`; on `connected` it stores the returned `sessionToken` and authenticates embedded-style (FR-008). Only one key set → normal interactive login; an existing session token is never re-minted.
- The BFF route verifies the pair against Nextcloud (`getOwnUser`), seals the app password under `nc:<loginName>`, revokes a replaced credential, mints a 30-day session token and returns `connected`; bad credentials → 401, missing fields → 400, rate-limited.
- Managed values are never logged (NFR-003); the app password is not persisted client-side — only the einring session token is stored.
- `DEPLOYMENT.md` documents the credential-group keys and the Knox Manage autologin procedure (FR-010).

### A53 Claim-code-free Nextcloud connect (env: `CLAIM_CODE_REQUIRED`)

- Default (`true` or unset): authenticated login flows keep the completer-bound claim step — the BFF writes `einring-sign-in-<code>.txt` into the completer's files and only `/login-flow/claim` with that code releases the credential.
- `CLAIM_CODE_REQUIRED=false`: a flow initiated and polled by the same authenticated user completes in one step — credential bound to `user.sub`, no code file — but only when the completed Nextcloud `loginName` equals the user's Authentik `preferred_username`; any mismatch falls back to the claim-code path unchanged.
- Anonymous (embedded) flows are unaffected — they still follow `EMBEDDED_CLAIM_REQUIRED`.

### A54 Aufmass module hidden without readable tables (BffModule `hasAccess`)

- `BffModule` may define `hasAccess(ctx, user, config)` — `GET /api/modules` drops modules returning `false`, removing them from nav, routes and the feed for that user. A throwing `hasAccess` keeps the module visible and logs a warning — a broken check must never blank the registry.
- aufmass implements it: users whose Nextcloud credential cannot reach the configured application context — no credential, unreadable context, or zero readable nodes (meta fetch fails for all) — do not see the module. `APPLICATION_ID` unset → visible (misconfiguration surfaces on the page, not as a hidden module).
- Direct route access is unaffected — hiding is display-level, not authorization; Nextcloud ACLs still bound the data.
- Users with at least one readable node see the module exactly as before.

### A55 Aufmass role views + debug group switcher (spec: `+wit/specs/einring/aufmass/`)

- `GET /api/aufmass/` returns `roles`: the group-view suffixes (`gf|plan|monteur|abrechnung`) assigned to the caller via their Nextcloud groups — `MODULE_AUFMASS_ROLE_GROUP_MAP` csv `suffix:NC-group` pairs; unmapped suffixes match a same-named (lowercased) group. Application-shared views stay readable upstream — `roles` is an einring-side assignment because Tables cannot unshare views inside a shared application.
- The page auto-opens and navigates to the user's own role view (first `roles` entry with a matching view, else the base table); the group-view switcher is hidden by default.
- The hamburger menu's "Debug" item toggles `einring:debug` (localStorage + `einring-debug` event); while on, the switcher offers every readable group view again. Debug is display-level only — upstream readability is unchanged.

### A56 Itsaplan connector module (spec: `+wit/specs/einring/itsaplan/`)

- `POST /api/itsaplan/credentials` verifies a personal itsaplan API key against the instance (`GET /me` must answer `authenticated: true`) before sealing it per `sub`; an invalid key → `401`, unreachable instance → `502`, nothing stored (SC-001).
- `GET /api/itsaplan/status` reports `connected` + instance URL; `DELETE /api/itsaplan/credentials` drops the stored key; every list endpoint answers `424` while unconnected (SC-001).
- `GET /api/itsaplan/boards` returns the caller's itsaplan member projects (key/ref, name, team, archived flag, web URL); the module page lists them (SC-002).
- `GET /api/itsaplan/tickets` returns only open issues (state types `backlog,unstarted,started`) assigned to the caller's itsaplan user — each carrying identifier, title, project ref/name, team, column/state, priority, due date and a link into the itsaplan web UI (SC-003).
- Upstream auth loss maps to `401` and an unreachable instance to `502` on every upstream-backed route (SC-004).
- The module behaves as a standard einring module: `MODULES` enablement, `MODULE_ITSAPLAN_URL` instance preset validated at startup, settings gear reaches the connect surface (SC-005).
- All module strings exist in the de/en/ru/fr bundles (SC-006); the API key never reaches the browser — all upstream calls are BFF-proxied (NFR-001); upstream writes are limited to `PATCH /issues/:id` on `estimateMinutes`/`columnId` (NFR-002).
- The page's filter row narrows both lists by board (multi-select) and tickets by priority (single-select; empty = all); tickets sort by priority rank then title; the refresh button refetches tickets (SC-007).
- `PATCH /api/itsaplan/tickets/:issueId` forwards `estimateMinutes`/`columnId` to upstream `PATCH /issues/:id` — `400` on invalid payloads, `409` on `wip_limit_exceeded` (SC-008); on boards with `timeEstimateEnabled` a ticket shows `h:mm` (`0:00` unset) and its Start/Pause timer saves the accumulated minutes; only one timer runs at a time (SC-008).
- Each ticket's state pill (colour dot + column name) lists its board's columns and PATCHes `columnId` on selection — the `columns` map ships with the tickets response (SC-009).

### A57 EinTime module (spec: `+wit/specs/einring/eintime/`)

- `POST /api/eintime/timer` starts a running entry (all fields optional); `GET /api/eintime/timer` returns it or null; `PATCH` edits description/project/task/tags/billable without stopping; `POST /timer/stop` closes at server time. Starting while one runs stops and saves the previous first — at most one running entry per `sub` (SC-001).
- On an itsaplan ticket-timer save, the app additionally `POST`s the session `{start, end, provider:"itsaplan", projectRef, taskRef}` to `/api/eintime/entries` (only while `eintime` is enabled) — the stored entry carries the mapped project+task, correct times and `origin:"itsaplan"`; a failed upstream estimate PATCH still produces the local entry (SC-002).
- `GET /api/eintime/entries?from&to` returns day-segmented entries (cross-midnight entries split at 00:00, running entry included); the app day list rolls them under localized day headers, newest first, with per-day totals and a running marker (SC-003).
- The week view paints new entries via drag and resizes via edge-drag at minute precision; week/day zoom switch (SC-004, manual).
- The timesheet parses `2`, `2.5`, `2h 30min`, `1:30` (and `2:30`, `90m`) to the matching minutes; a cell aggregates same-day entries of its project+task row; row/day/week totals update on every write (SC-005).
- `GET /api/eintime/report?from&to&groupBy&client&project&task&tag&billable` returns grouped totals (groupBy `project`/`task`/`client`) plus entry rows (description, project, task, tags, billable, exact times); `member` = caller (SC-006).
- `GET /api/eintime/projects` returns `{clients, projects, tasks}` mapped from itsaplan (team→client, board→project, assigned ticket→task); entries keep name snapshots so upstream rename/archive doesn't blank them; disconnected itsaplan degrades the pickers only (SC-007).
- `eintime` behaves as a standard einring module: `MODULES` enablement, `MODULE_EINTIME_*` startup validation, semver on `GET /api/modules`, settings gear, de/en/ru/fr strings, token styling only (SC-008).
- EinChat gets `eintime_entries`, `eintime_projects`, `eintime_report` tools answering the caller's data or an empty state — never another user's (SC-009).

### A58 EinPill module (spec: `+wit/specs/einring/einpill/`)

- `POST /api/einpill/medications` creates a caller-scoped medication with its initial effective-dated pills-per-package/daily-usage/usage-interval revision; omitted `intervalDays` defaults to `1`. `PATCH` edits name/archive state; `DELETE` removes the medication with its revisions and package additions. Validation rejects blank/overlong names, malformed numbers, zero/negative/out-of-range usage, interval or package counts, and cross-user access (SC-001).
- `POST /api/einpill/medications/:id/packages` accepts an optional whole-pill `remainingPills` amount for an already-started package, greater than zero and at most the pills-per-package format effective on the addition date; omitted means a full package. `PATCH /api/einpill/packages/:id` edits the amount and/or date. In the app, changing the amount auto-sets the date to the current day while leaving the date editable before saving (SC-002).
- `POST /api/einpill/packages/:id/pause` pauses the current package at the BFF's current UTC day and `POST /api/einpill/packages/:id/resume` ends that pause; repeated periods are stored per package, only the current package can be paused, no overlapping open pause is allowed, paused days consume nothing, and an actively paused package reports a paused projection without an invented run-out date or warning (SC-008).
- A medication's optional whole-day `cycleDays` counts unpaused days since the current package started or the last resume; when the count reaches `cycleDays` the BFF opens a package pause row automatically and the projection reports the paused state until manual resume restarts the countdown. The cycle applies on top of `intervalDays`, is editable/clearable per medication, and paused days do not count against it (SC-009).
- `PUT /api/einpill/medications/:id/revision` accepts past, current and future effective dates; saving the same medication/date pair overwrites the prior values. Projection tests cover decimal usage, revisioned usage intervals with exact divided rates, spare packages, same-date ordering, stock gaps, custom remaining amounts, format-by-addition-date and usage-by-consumption-date with fixed UTC dates (SC-002).
- `/einpill` shows the required medication table columns in server-returned runout urgency order and explicit loading/empty/no-package/exhausted/archived states; strings are localized and styling token-based. A successful medication create closes the create form, opens the new medication's modify session and closes any other open editing session (SC-003).
- EinHub receives exactly one restock warning for an active recorded medication at `remainingDays <= 14` or exhausted, none above fourteen days or before the first package, no duplicates, and no new warnings for archived medications; first-contact seeding leaves only the newest item per module unread (SC-004).
- `einpill` behaves as a standard einring module: `MODULES` enablement, semver on `GET /api/modules`, authenticated API routes, `/einpill` navigation/routing and no Nextcloud or module-specific external-service dependency; standard Authentik sign-in remains (SC-005).
- EinPill BFF response shapes are mirrored in `apps/app/src/api/types.ts`; `pnpm typecheck` passes (SC-006).
- EinPill warning items carry structured translation metadata and render localized title/body text in de/en/ru/fr while retaining the plain-text fallback for API consumers and non-localized upstream items (SC-007).
