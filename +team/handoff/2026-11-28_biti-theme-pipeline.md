# Handoff: biti theme pipeline for einring deployments

Date: 2026-11-28 · Status: **implemented** — `pnpm themes:build` generates all five themes; open item: visual review per theme + Ansible `einring_theme` host var

## Goal (owner decision)

One shared WIT design system: einring adopts biti's token/theme layer.
A deployment MUST be able to choose which biti theme its einring instance
uses — env-configured, no per-instance build.

## Current state (verified 2026-11-28)

- `INSTANCE_THEME=<name>` already exists: the BFF loads
  `apps/bff/themes/<name>.json` (`{light: {...}, dark: {...}}` maps of
  einring CSS variables) and injects it into `index.html` per color scheme.
  `INSTANCE_CSS_VARS` additionally overrides arbitrary single vars.
- Exactly one theme file exists: `apps/bff/themes/wuttke.json` — **hand-resolved**
  from biti's wuttke token build. Nothing regenerates it → drift on every
  biti token change.
- biti (`biti/tokens/`, read-only submodule here) ships five themes:
  `arr`, `manni`, `trurl`, `wit`, `wuttke`. Terrazzo build emits
  `build/css/<theme>-light.css` (`:root` palette, standalone) and
  `<theme>-dark.css` (overrides under `[data-theme="dark"]`).
  Semantic groups: `background.**`, `icon.**`, `component.**`,
  `typography.**` over primitives; var names `--<id with dots→dashes>`.
  `build/` is generated and never committed — producing it needs
  `npm install && npm run tokens:build` inside `biti/tokens/`.
- einring runs its own base token package (`packages/tokens` →
  `@einring/tokens`); biti components consume shadcn-style semantic vars
  bridged onto einring tokens in `apps/app/src/styles/global.css`
  (`@theme inline`). Theme files override that base — they are not the
  source of truth.

## Design sketch

1. **Generator script** in einring (biti is read-only here), e.g.
   `scripts/build-themes.mjs`:
   - runs/expects biti `tokens:build` (documented prerequisite or scripted
     `npm --prefix biti/tokens install && npm --prefix biti/tokens run tokens:build`)
   - parses each `<theme>-light.css` / `<theme>-dark.css` pair
   - applies a fixed **biti-var → einring-var mapping table** and writes
     `apps/bff/themes/<theme>.json` for all five themes
2. **Mapping table** — the real work. `wuttke.json` embodies a hand mapping;
   it must be reverse-engineered into an explicit table
   (e.g. biti `background.base` → einring `--surface-base`,
   biti accent/brand scale → `--accent-*`, typography → `--font-family-sans`).
   Gaps (spacing, shadows, radii): decide per token group whether biti values
   override einring defaults or stay app-controlled — wuttke.json currently
   keeps einring spacing/shadows deliberately (radius scales happen to match).
3. **Drift control**: regenerate in CI (or a lint step fails when
   `themes/*.json` is older than the biti pin). Alternative: generate at
   Docker build time — but then the JSONs aren't inspectable in the repo;
   prefer committed artifacts + CI freshness check.
4. **Deployment**: unchanged — `INSTANCE_THEME=arr|manni|trurl|wit|wuttke`.
   Ansible `wit.einring` role gains an `einring_theme` host var.

## Open questions for the owner — answered 2026-11-28

- **Full fidelity**: spacing/shadow/radius tokens come from biti too, not
  only colors+fonts. Layout-shift risk in hand-built module pages is accepted.
- **Pipeline approach confirmed** — same model as ARR: generated artifacts
  that can be locally optimized/adapted when a solution doesn't fit biti
  100%. The mapping table is therefore a curated, editable artifact, not a
  mechanical 1:1 transform.
- Long-term: does einring drop `packages/tokens` and consume biti token
  outputs as its *base* layer? That is the full "one design system" end-state
  but a separate, larger migration — every semantic var name and the
  `@theme inline` bridge change. Recommend: theme pipeline first, base-layer
  migration as its own spec afterwards.
- Where does the generator live permanently — einring `scripts/` or
  witnctools (which already owns cross-repo tooling)?

## Acceptance ideas (for +intent/tests.md when implemented)

- `pnpm themes:build` regenerates all five `apps/bff/themes/*.json` from the
  biti submodule; output is deterministic (diff-stable).
- `INSTANCE_THEME=<any of the five>` boots and injects that theme; unknown
  names fail config validation at startup (current behavior, kept).
- The mapping table covers every semantic group biti emits; unmapped biti
  vars are logged, not silently dropped.
