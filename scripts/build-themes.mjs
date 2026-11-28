/**
 * Generates `apps/bff/themes/<name>.json` for every biti theme from the biti
 * submodule's Terrazzo build output (`biti/tokens/build/css/<name>-{light,dark}.css`).
 *
 * The mapping tables below are the curated artifact (owner decision 2026-11-28):
 * biti primitive scale positions → einring semantic variables, per color scheme.
 * biti's own semantic layer (background.**, component.**) models website layout
 * zones and is deliberately not consumed — einring's semantic vars are the app
 * component abstraction. Adapt positions here when a theme doesn't fit biti 100%.
 *
 * Usage: pnpm themes:build [--skip-biti-build]
 */
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const bitiCssDir = join(root, "biti/tokens/build/css");
const outDir = join(root, "apps/bff/themes");

// --- Curated mapping: einring var ← biti css var (light scheme) -------------

const COLORS_LIGHT = {
  "--surface-base": "--colors-nutral-black-black-25",
  "--surface-raised": "--colors-nutral-white-white-main",
  "--surface-sunken": "--colors-nutral-black-black-25",
  "--surface-border": "--colors-brand-primary-primary-100",
  "--border-strong": "--colors-brand-primary-primary-200",
  "--text-primary": "--colors-nutral-black-black-900-main",
  "--text-secondary": "--colors-nutral-black-black-300",
  "--text-muted": "--colors-nutral-black-black-200",
  "--text-on-accent": "--colors-nutral-white-white-main",
  "--text-danger": "--colors-feedback-negative-negative-500-main",
  "--text-success": "--colors-feedback-positive-positive-500-main",
  "--accent-base": "--colors-brand-primary-primary-500-main",
  "--accent-hover": "--colors-brand-primary-primary-600",
  "--accent-subtle": "--colors-brand-primary-primary-25",
  "--accent-subtle-fg": "--colors-brand-primary-primary-500-main",
  "--status-danger": "--colors-feedback-negative-negative-500-main",
  "--status-danger-subtle": "--colors-feedback-negative-negative-25",
  "--status-success": "--colors-feedback-positive-positive-500-main",
  "--status-success-subtle": "--colors-feedback-positive-positive-25",
  "--focus-ring": "--colors-brand-primary-primary-500-main",
  "--warning": "--colors-feedback-warning-warning-500-main",
};

const COLORS_DARK = {
  "--surface-base": "--colors-nutral-black-black-900-main",
  "--surface-raised": "--colors-nutral-black-black-800",
  "--surface-sunken": "--colors-nutral-black-black-700",
  "--surface-border": "--colors-nutral-black-black-600",
  "--border-strong": "--colors-brand-primary-primary-600",
  "--text-primary": "--colors-nutral-white-white-main",
  "--text-secondary": "--colors-nutral-black-black-100",
  "--text-muted": "--colors-nutral-black-black-400",
  "--text-on-accent": "--colors-nutral-white-white-main",
  "--text-danger": "--colors-feedback-negative-negative-200",
  "--text-success": "--colors-feedback-positive-positive-200",
  "--accent-base": "--colors-brand-primary-primary-500-main",
  "--accent-hover": "--colors-brand-primary-primary-600",
  "--accent-subtle": "--colors-brand-primary-primary-800",
  "--accent-subtle-fg": "--colors-brand-primary-primary-200",
  "--status-danger": "--colors-feedback-negative-negative-500-main",
  "--status-danger-subtle": "--colors-feedback-negative-negative-800",
  "--status-success": "--colors-feedback-positive-positive-500-main",
  "--status-success-subtle": "--colors-feedback-positive-positive-800",
  "--focus-ring": "--colors-brand-primary-primary-500-main",
  "--warning": "--colors-feedback-warning-warning-200",
};

/**
 * Non-color tokens — same positions in both schemes. Dimensions resolve
 * through biti's unitless `--values-*` primitives and get `px` appended.
 * Font sizes stop at lg: biti's lg-2x…lg-6x positions are website display/hero
 * sizes with no app-scale equivalent — einring xl…6xl keep their defaults
 * (logged as unmapped; adaptation point if biti grows a finer scale).
 * Shadows: biti has no shadow tokens at all — einring defaults stay.
 */
const DIMENSIONS = {
  "--radius-sm": "--radius-radius-sm-3x",
  "--radius-md": "--radius-radius-md",
  "--radius-lg": "--radius-radius-md-3x",
  "--radius-full": "--radius-radius-infinity",
  "--space-1": "--padding-padding-4px",
  "--space-2": "--padding-padding-8px",
  "--space-3": "--padding-padding-12px",
  "--space-4": "--padding-padding-16px",
  "--space-6": "--padding-padding-24px",
  "--space-8": "--padding-padding-32px",
  "--space-12": "--padding-padding-48px",
  "--font-size-xs": "--typography-size-xs",
  "--font-size-sm": "--typography-size-sm",
  "--font-size-base": "--typography-size-md",
  "--font-size-lg": "--typography-size-lg",
};

const FONT_FAMILY = "--typography-typeface-change-font-here-body";
const FONT_FALLBACK = 'system-ui, -apple-system, "Segoe UI", "Roboto", sans-serif';

// --- Build biti tokens unless skipped ----------------------------------------

if (!process.argv.includes("--skip-biti-build")) {
  const npm = process.platform === "win32" ? "npm.cmd" : "npm";
  const tokensDir = join(root, "biti/tokens");
  if (!existsSync(join(tokensDir, "node_modules"))) {
    console.log("biti/tokens: npm install");
    execFileSync(npm, ["--prefix", tokensDir, "install"], { stdio: "inherit" });
  }
  console.log("biti/tokens: build");
  execFileSync(npm, ["--prefix", tokensDir, "run", "build"], { stdio: "inherit" });
}

// --- Parse + resolve ----------------------------------------------------------

/** Parse `--name: value;` pairs; resolve nested var(--x) references to plain values. */
function parseVars(file) {
  const raw = new Map();
  for (const m of readFileSync(file, "utf8").matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
    if (!raw.has(m[1])) raw.set(m[1], m[2].trim());
  }
  const resolved = new Map();
  const resolve = (name, seen = new Set()) => {
    if (resolved.has(name)) return resolved.get(name);
    if (seen.has(name) || !raw.has(name)) return undefined;
    seen.add(name);
    const v = raw.get(name);
    const ref = v.match(/^var\((--[\w-]+)\)$/);
    const out = ref ? resolve(ref[1], seen) : v;
    if (out !== undefined) resolved.set(name, out);
    return out;
  };
  for (const name of raw.keys()) resolve(name);
  return resolved;
}

/** Unitless numbers (biti `--values-*` primitives) become px; hex shorthand expands. */
function normalize(value, dimension) {
  if (value === undefined) return undefined;
  if (dimension && /^-?[\d.]+$/.test(value)) return `${value}px`;
  return value.replace(/^#([0-9a-fA-F])([0-9a-fA-F])([0-9a-fA-F])$/, "#$1$1$2$2$3$3").toLowerCase();
}

const themes = [
  ...new Set(
    readdirSync(bitiCssDir)
      .map((f) => f.match(/^([a-z0-9]+)-light\.css$/)?.[1])
      .filter(Boolean),
  ),
].sort();

let failures = 0;
for (const theme of themes) {
  const light = parseVars(join(bitiCssDir, `${theme}-light.css`));
  const darkFile = join(bitiCssDir, `${theme}-dark.css`);
  const dark = existsSync(darkFile) ? new Map([...light, ...parseVars(darkFile)]) : light;
  const missing = [];

  const mapScheme = (vars, colorMap) => {
    const out = {};
    for (const [einringVar, bitiVar] of Object.entries(colorMap)) {
      const v = normalize(vars.get(bitiVar), false);
      if (v === undefined) missing.push(`${einringVar} ← ${bitiVar}`);
      else out[einringVar] = v;
    }
    for (const [einringVar, bitiVar] of Object.entries(DIMENSIONS)) {
      const v = normalize(vars.get(bitiVar), true);
      if (v === undefined) missing.push(`${einringVar} ← ${bitiVar}`);
      else out[einringVar] = v;
    }
    const family = vars.get(FONT_FAMILY);
    if (family === undefined) missing.push(`--font-family-sans ← ${FONT_FAMILY}`);
    else out["--font-family-sans"] = `${family}, ${FONT_FALLBACK}`;
    return out;
  };

  const lightOut = mapScheme(light, COLORS_LIGHT);
  const darkOut = mapScheme(dark, COLORS_DARK);

  const json = {
    $comment: `Generated by scripts/build-themes.mjs from biti tokens build — do not edit by hand. Mapping table lives in the generator.`,
    light: Object.fromEntries(Object.entries(lightOut).sort()),
    dark: Object.fromEntries(Object.entries(darkOut).sort()),
  };
  writeFileSync(join(outDir, `${theme}.json`), `${JSON.stringify(json, null, 2)}\n`);
  console.log(
    `${theme}.json: ${Object.keys(lightOut).length} light + ${Object.keys(darkOut).length} dark vars` +
      (missing.length ? ` — MISSING: ${[...new Set(missing)].join(", ")}` : ""),
  );
  if (missing.length) failures++;
}

console.log(
  `\nNot themed (no biti source): --font-size-xl…6xl (biti lg-2x+ are display sizes), --box-shadow-* (no shadow tokens) — einring defaults apply.`,
);
process.exit(failures ? 1 : 0);
