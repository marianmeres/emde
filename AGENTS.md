# @marianmeres/emde — Agent Guide

## Quick Reference

- **Stack**: TypeScript on Node (>= 24.12, type stripping), pnpm, Biome; published to npm (built `dist/`, tsc) and JSR (the `.ts` source from `jsr.json`, for Deno users). Runtime policy: Node is the dev runtime and the gate; no `Deno.*` / `Bun.*` in `src/`.
- **Run**: `emde --indir … --outdir …` (npm bin, `src/bin.ts`) / `deno run -A jsr:@marianmeres/emde/cli …` (JSR, `src/cli.ts` behind `import.meta.main`); in the repo `node src/cli.ts …`
- **Test**: `pnpm test` (node:test) | `pnpm run test:deno` (same suite on Deno via `jsr.json`, CLI spawned with `CLI_RUNTIME=deno`)
- **Gates**: `pnpm run typecheck` (tsc: Node never checks types) | `pnpm run lint` / `format` (Biome) | `pnpm run ci` (typecheck + lint + test + `smoke`: packs the tarball, npm-installs it, runs the bin and imports both exports) | `pnpm run jsr:check`
- **Build examples**: `pnpm run example:build` | `pnpm run example-layouts:build` (both rebuilt by the release, `--before-commit`)
- **Re-vendor vanilla bundle**: `pnpm run vendor:vanilla` (regenerates `src/template-helpers/vanilla.ts` from the exact-pinned `@marianmeres/vanilla` devDependency)
- **Release**: `pnpm run rp` / `rpm` (ci, bump, tag, `pnpm publish` + `deno publish`, then push)
- **Exports**: `.` → `src/mod.ts`, `./cli` → `src/cli.ts` (npm: `dist/*.js`); npm bin `emde` → `src/bin.ts` (not on JSR)

## Project Structure

```
src/
├── mod.ts                  — Public exports (re-exports emde.ts + utils)
├── emde.ts                 — Core generator function + all public types (+ private fs helpers: walker, copy, BOM-dropping reader)
├── cli.ts                  — CLI: default export cli(args?) (sets process.exitCode, never exits) + fs.watch loop; runs when main (JSR ./cli)
├── bin.ts                  — npm `emde` bin: runs cli() unconditionally (excluded from JSR)
├── utils/
│   ├── mod.ts              — Utility exports
│   ├── frontmatter.ts      — YAML frontmatter parser (js-yaml)
│   ├── _deep-merge.ts      — deepMerge vendored from @std/collections 1.2.0 (internal, MIT header)
│   └── _colors.ts          — paint(): node:util styleText per stream (internal)
└── template-helpers/       — Built-in template helpers (one helper per file)
    ├── _esc.ts             — Shared HTML escape (use this; do not duplicate)
    ├── breadcrumbs.ts      — Root-to-current page trail
    ├── children.ts         — Direct child pages
    ├── siblings.ts         — Sibling pages
    ├── sitemap.ts          — Hierarchical HTML sitemap
    ├── relative.ts         — Relative path calculation
    ├── qsa.ts              — querySelectorAll wrapper (client-side)
    ├── reboot.ts           — Bootstrap Reboot CSS v5.3.7
    ├── vanilla.ts          — Vendored @marianmeres/vanilla browser bundle (GENERATED — see scripts/vendor-vanilla.ts)
    ├── tokens.ts           — Design-token CSS (incl. tokensWithReboot)
    ├── theme.ts            — Bundled design-token themes by kebab-case name (+ reboot bridge); thin lookup over @marianmeres/design-tokens
    ├── version-hash.ts     — Cache-busting hash (per-process)
    ├── seo.ts              — SEO meta tags (title, OG, Twitter Card)
    ├── hreflang.ts         — hreflang alternate links for /<locale>/ paths
    ├── json-ld.ts          — BreadcrumbList JSON-LD (uses \uXXXX escapes for safe JSON-in-script)
    ├── html-head.ts        — Composes <head> contents
    └── html-shell.ts       — Composes full <!DOCTYPE html> document
scripts/
├── vendor-vanilla.ts       — Regenerates template-helpers/vanilla.ts from node_modules/@marianmeres/vanilla (esbuild IIFE, then Biome; dev-only)
└── smoke-npm.ts            — `pnpm run smoke`: the built npm package, installed as a consumer gets it
tests/                      — node:test suites (one file per public surface; cli.test.ts spawns the CLI)
tests/fixtures/             — Test fixtures (src-a, src-cascade, src-bad-meta, src-helpers); excluded from Biome
jsr.json                    — JSR manifest (exports, jsr:/npm: import map, publish file set); no version: `deno publish --set-version`
example/src/                — Beatles-themed example site (incl. x/vanilla/ + x/theme/ helper demos)
example-layouts/layouts/    — 7 starter `*.ejs` layouts (formerly bundled; now copy-paste examples)
example-layouts/src/        — One section per starter layout, built with `--layouts ./example-layouts/layouts`
```

## Critical Conventions

1. Each page = directory with `index.md`
2. Per-directory special files: `index.md`, `meta.yaml`, `layout.ejs`, `helpers.js`
3. Hidden directories (`_*` or `.*`) and `node_modules` are excluded from output
4. Templates use lodash/EJS syntax (`<%= %>` for raw, `<%- %>` for HTML-escaped, `<% %>` for control flow). **Lodash is the opposite of EJS — `<%= %>` does NOT escape.**
5. Metadata cascade: root `meta.yaml` → leaf `meta.yaml` → page frontmatter (deeper wins)
6. Layout cascade: page's `layout.ejs` → walk ancestors up to root → `meta.layout` resolved by name in `options.layouts` (left → right) → inline fallback shell. **No bundled layouts**: a set `meta.layout` that resolves to nothing throws (loud failure).
7. Helper cascade: `helpers.js` exports merge root → leaf (deeper wins). Cached per-file across pages within one build.
8. All public types live in `src/emde.ts` — keep them there
9. Each template helper gets its own file in `src/template-helpers/`
10. HTML escape — always import from `template-helpers/_esc.ts` for attribute-safe escaping (covers `& < > "`). Do not write a fresh `_esc` per file. **Exception**: `json-ld.ts` has a JSON-in-script-specific escape (`\u003c` style) that must NOT escape `"` (would corrupt JSON).

## Error Handling

- Per-page errors during info/generation phases are collected into a local `errors[]` array, logged in red, and at the very end of `emde()` thrown as an `AggregateError`. Output is still moved to `destDir` first; the throw signals partial failure (CI-friendly).
- `parseYaml` errors in `meta.yaml` re-throw with the offending file path included in the message. There is no warn-and-continue mode for malformed YAML.
- Watch-mode rebuilds (`cli.ts`) catch the error so the watcher keeps running.

## Key Dependencies

- `marked` — Markdown to HTML (called as `marked.parse(content, { async: false })`)
- `lodash` — Template engine (`_.template(ejs, { variable: "props" })`); `@types/lodash` is a runtime dependency because the public `Helpers` type exposes `typeof _`
- `js-yaml` 4 — `meta.yaml` + frontmatter (default schema: Dates, merge keys). Not js-yaml 5: it drops timestamps (dates would become strings) and throws on an empty document
- `node:*` — fs, path, os, crypto, url, util (`parseArgs`, `styleText`); no `@std/*` left
- `@marianmeres/item-collection` — Collection utility (exposed as `_helpers.ItemCollection`)
- `@marianmeres/design-tokens` — Theme schema → CSS variables

## Processing Flow

1. Validate inputs (`srcDir` exists; `destDir` is not equal to / under / parent of `srcDir`; empty unless `force`)
2. `_copyDirSync(srcDir, tempDir)` (`cpSync`, symlinks copied verbatim) into a fresh `__emde__*` temp dir
3. `_walkDirsSync` (depth-first, each directory's entries sorted by name, symlinks yielded never followed) discovers dirs containing `index.md`; classify hidden vs. valid. The sort makes page order deterministic on every OS/runtime.
4. Per page: read markdown + frontmatter (text reads drop a leading BOM), compute merged `meta` from `meta.yaml` cascade (`deepMerge`: arrays concatenate), render markdown via `marked.parse`. Errors push to `errors[]`.
5. Build `_pages` map keyed by forward-slash paths; back-fill `parent` references.
6. Per page: resolve layout (cascade), import helpers (cached per-file within a build), call template with `Props`. Errors push to `errors[]`. Helpers are imported from **srcDir** (not the temp copy) as `file://…/helpers.js?v=<content hash>`, so their package/relative imports resolve from the project and a watch rebuild re-imports an edited file.
7. Remove `forbiddenPageDirs` (hidden), then dedupe + remove all `meta.yaml`/`layout.ejs`/`helpers.js` system files.
8. Empty `destDir` (rm each entry) then `_copyDirSync(tempDir, destDir)`. Preserves `destDir`'s inode.
9. If `errors.length`, throw `AggregateError`. Otherwise return `destDir`.
10. `finally`: remove `tempDir`.

## Backwards-compatibility notes for recent changes

| Change                                                                              | BC?                                                                        | Notes                                                                                                                                                                                                                                                                                                      |
| ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Layout cascade walks ancestors as documented (was a no-op before)                   | Yes — but a fix; sites using non-root `layout.ejs` now actually inherit it |                                                                                                                                                                                                                                                                                                            |
| `meta.yaml` parse errors throw instead of warn                                      | Yes                                                                        | Sites with broken YAML that previously built (with warnings) will now fail. Major-version-bump worthy.                                                                                                                                                                                                     |
| Per-page errors aggregate into `AggregateError` thrown after publish                | Yes                                                                        | CI scripts checking exit code will start failing on previously silent breakage. Major-version-bump worthy.                                                                                                                                                                                                 |
| `htmlHead` now escapes `"` in attribute values                                      | No                                                                         | Strict bug fix — outputs become safer; only changes broken attribute output.                                                                                                                                                                                                                               |
| `json-ld` uses `\u003c` escapes instead of `&lt;`                                   | No                                                                         | Same observable JSON; previously corrupted titles containing `<`/`>`/`&` now round-trip correctly.                                                                                                                                                                                                         |
| `--force` publish uses `emptyDirSync` + `copySync` (was `moveSync`)                 | No                                                                         | Same wipe behavior; preserves `destDir` inode for symlinks/watchers.                                                                                                                                                                                                                                       |
| `destDir === srcDir` and `srcDir under destDir` rejected                            | Yes                                                                        | Edge case that previously could destroy source. Worth a patch note.                                                                                                                                                                                                                                        |
| Bundled layouts removed; `meta.layout: <name>` resolves only from `options.layouts` | **Yes**                                                                    | Sites relying on bundled `layout: docs` etc. must copy `example-layouts/layouts/*.ejs` into their project and pass `--layouts`/`options.layouts`. Major-version-bump worthy.                                                                                                                               |
| New `vanilla()` template helper                                                     | No                                                                         | Additive, opt-in. Inlines `@marianmeres/vanilla` (MIT) as an IIFE bound to `globalThis.vanilla`. Generated file `src/template-helpers/vanilla.ts` (do not hand-edit).                                                                                                                                      |
| New `theme(name, prefix?)` template helper                                          | No                                                                         | Additive. Returns a bundled `@marianmeres/design-tokens` theme (with reboot bridge) by kebab-case name. Runtime lookup over an existing dep — no vendoring/generator.                                                                                                                                      |
| Move off Deno: Node runtime, npm package (new), JSR kept                            | No                                                                         | Same output byte for byte, checked against the Deno build on the examples, fixtures and a parity site, except the rows below.                                                                                                                                                                              |
| YAML parser `@std/yaml` → `js-yaml` 4                                               | Edge only                                                                  | Differs only on rare scalar forms: `017` → 17 (was 15), `08` → 8 (was "08"), `0o17` → 15 (was "0o17"), `1_000` → "1_000" (was 1000); a tab-indented first line now throws; `!!int "42"`-style explicit tags now parse; a `__proto__` key is dropped. Parse errors are `YAMLException` (was `SyntaxError`). |
| Page order: sorted by directory name                                                | Order only                                                                 | Was the filesystem's readdir order (arbitrary on APFS/ext4, varied per machine). Affects `_pages`, `children`, `siblings`, `sitemap` order.                                                                                                                                                                |
| `helpers.js` imported from the source tree (was a `data:` URL of its text)          | No                                                                         | Node cannot resolve package imports from a `data:` module (the examples import design-tokens). Relative imports now work too.                                                                                                                                                                              |
| CLI: strict arguments                                                               | Yes (CLI)                                                                  | Unknown option / positional / missing value → exit 2, nothing built (was ignored).                                                                                                                                                                                                                         |
| Vendored vanilla bundle regenerated on Node                                         | No                                                                         | Same vanilla 1.8.0 code and API; only minifier-chosen identifier names differ (npm `dist` input instead of JSR `.ts`).                                                                                                                                                                                     |
| `sitemap()` built from the page tree (issue #1)                                     | No — a fix; output changes                                                 | Was a path-prefix match: `/blog-archive/*` also nested under `/blog`; the current page's subtree was left out (empty on `/`); pages below a directory without `index.md` were dropped. Now the whole tree on every page, the current link marked `aria-current="page"`.                                    |

## Before Making Changes

- [ ] Check existing patterns in similar files
- [ ] Run `pnpm run ci` (and run both `example:build` + `example-layouts:build`); `pnpm run test:deno` when touching runtime-facing code
- [ ] `src/` is Node + web standards only: `node:*` imports (import `process` from `node:process`), erasable TS, `.ts` import extensions; it must still pass on Deno (`test:deno`, `jsr:check`)
- [ ] Types are defined in `src/emde.ts` — keep them there
- [ ] Template helpers each get their own file in `src/template-helpers/`
- [ ] `src/template-helpers/vanilla.ts` is GENERATED — never hand-edit; refresh via `pnpm run vendor:vanilla` (bump the exact `@marianmeres/vanilla` devDependency first)
- [ ] A new runtime dependency goes into `package.json` **and** the `jsr.json` import map (`jsr:` for own packages, `npm:` otherwise)
- [ ] Use `_esc` from `template-helpers/_esc.ts` for HTML attribute escapes
- [ ] If you touch the layout/helper cascade, add a fixture-driven test under `tests/fixtures/`
- [ ] If a behavior change is BC, update the table above and flag it for a major version bump
