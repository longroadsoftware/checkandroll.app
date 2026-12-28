// Files that live in the repo but are not part of the site (LRS-11173). Pages publishes the whole
// repo folder (pages_build_output_dir "."), so without this /wrangler.jsonc, /README.md, /CNAME and
// /tests/... were served to anyone who asked. functions/_middleware.js answers these with a 404.
// tests/hidden.test.mjs fails if a new repo file is neither a page asset nor hidden here.

const HIDDEN_DIRS = new Set(["functions", "tests", "node_modules", "cloudflare"]);
const HIDDEN_NAMES = new Set(["cname", "license", "_headers", "_redirects", "_routes.json"]);
const HIDDEN_EXTS = new Set(["md", "json", "jsonc", "toml", "mjs", "cjs", "ts", "sql", "sh", "py", "yml", "yaml", "lock", "log", "env"]);

export function isHidden(pathname) {
  let path;
  try {
    path = decodeURIComponent(pathname).toLowerCase();
  } catch {
    return true; // malformed escapes are never a real page
  }
  const parts = path.split("/").filter(Boolean);
  if (parts.length === 0) return false;
  if (HIDDEN_DIRS.has(parts[0])) return true;
  if (parts.some((p) => p.startsWith(".") && p !== ".well-known")) return true;
  const name = parts[parts.length - 1];
  if (HIDDEN_NAMES.has(name)) return true;
  const dot = name.lastIndexOf(".");
  return dot > 0 && HIDDEN_EXTS.has(name.slice(dot + 1));
}
