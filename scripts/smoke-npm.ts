/**
 * Smoke-tests the built npm package (`pnpm run smoke`, or
 * `node scripts/smoke-npm.ts` after `pnpm run build`).
 *
 * `pnpm pack`s the repo root - the tarball `pnpm publish` would upload - and in a
 * throw-away project under the OS temp dir installs it with npm, as a consumer gets
 * it, then on Node:
 *
 *  1. checks the installed package.json (the `.` and `./cli` exports and their files,
 *     the `emde` bin, the runtime dependencies, `engines.node`) and that the tarball
 *     carries `dist/` without any repo-only directory;
 *  2. runs the installed `emde` bin: `--help`, then a build of a small site whose
 *     `helpers.js` imports a package from the consumer's node_modules - the suite runs
 *     `src/*.ts`, so only here does the CLI run from `dist/*.js`, through npm's bin link;
 *  3. imports the library through both specifiers and builds the site again.
 *
 * Repo tool, Node only (nothing here is shipped).
 */

import { execFileSync } from "node:child_process";
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const PKG = "@marianmeres/emde";
const BIN = "emde";
const DEPS = [
	"@marianmeres/design-tokens",
	"@marianmeres/item-collection",
	"@types/lodash",
	"js-yaml",
	"lodash",
	"marked",
];

/** Repo directories the published tarball must not carry. */
const REPO_ONLY = [
	"src",
	"tests",
	"scripts",
	"tmp",
	"example",
	"example-layouts",
	"node_modules",
];

/** The site both the bin and the library build. */
const SITE: Record<string, string> = {
	"meta.yaml": "site: Smoke\ntags: [root]\n",
	"index.md": "---\ntitle: Home\ntags: [home]\n---\n# Hello\n",
	"about/index.md": "---\ntitle: About\n---\nAbout *us*.\n",
	"helpers.js": [
		'import { marked } from "marked";',
		'export const shout = (s) => marked.parseInline("**" + s + "**");',
		"",
	].join("\n"),
	"layout.ejs": [
		"<% const { page, _helpers } = props; %><!DOCTYPE html>",
		"<title><%- page.meta.site %> | <%- page.meta.title %></title>",
		"<style><%= _helpers.theme('zinc') %></style>",
		"<script><%= _helpers.vanilla() %></script>",
		"<p id=tags><%- page.meta.tags.join(',') %></p>",
		"<p id=shout><%= _helpers.shout(page.meta.title) %></p>",
		"<nav><%= _helpers.sitemap(props) %></nav>",
		"<main><%= page.html %></main>",
		"",
	].join("\n"),
};

/** A library consumer: both specifiers, a programmatic build. */
const LIBRARY = `
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as root from "${PKG}";
import cli from "${PKG}/cli";

assert.equal(typeof root.emde, "function");
assert.equal(typeof root.parseFrontMatter, "function");
assert.equal(typeof cli, "function");
assert.deepEqual(root.parseFrontMatter("---\\nfoo: bar\\n---\\nbaz"), { meta: { foo: "bar" }, content: "baz" });
await root.emde("site", "lib-out", { verbose: false });
assert.ok(readFileSync("lib-out/about/index.html", "utf8").includes("<strong>About</strong>"));
console.log("smoke: the library imports through both specifiers and builds the site");
`;

type Manifest = {
	name?: string;
	version?: string;
	exports?: Record<string, Record<string, string>>;
	bin?: Record<string, string>;
	dependencies?: Record<string, string>;
	engines?: Record<string, string>;
};

function run(cmd: string, args: string[], cwd: string): string {
	console.log(`smoke: $ ${[cmd, ...args].join(" ")}`);
	return execFileSync(cmd, args, {
		cwd,
		encoding: "utf8",
		stdio: ["ignore", "pipe", "inherit"],
		env: { ...process.env, NO_COLOR: "1" },
	});
}

function check(condition: unknown, what: string): asserts condition {
	if (!condition) throw new Error(`smoke: ${what}`);
}

function checkInstalledManifest(dir: string): Manifest {
	const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8")) as Manifest;
	check(pkg.name === PKG, `installed package is "${pkg.name}", expected "${PKG}"`);
	const exportKeys = Object.keys(pkg.exports ?? {});
	check(
		JSON.stringify(exportKeys) === JSON.stringify([".", "./cli"]),
		`exports keys are ${JSON.stringify(exportKeys)}`,
	);
	for (const key of exportKeys) {
		for (const kind of ["types", "default"]) {
			const file = pkg.exports?.[key]?.[kind];
			check(
				file && existsSync(join(dir, file)),
				`exports["${key}"].${kind} does not exist: ${file}`,
			);
		}
	}
	const bin = pkg.bin?.[BIN];
	check(bin && existsSync(join(dir, bin)), `bin "${BIN}" does not exist: ${bin}`);
	for (const dep of DEPS) {
		check(
			typeof pkg.dependencies?.[dep] === "string",
			`${dep} is not a runtime dependency: ${JSON.stringify(pkg.dependencies)}`,
		);
	}
	check(typeof pkg.engines?.node === "string", "engines.node missing");
	for (const name of REPO_ONLY) {
		check(!existsSync(join(dir, name)), `the tarball carries "${name}/"`);
	}
	console.log(
		`smoke: ${pkg.name}@${pkg.version} - bin ${BIN}, ` +
			`deps ${DEPS.map((d) => `${d} ${pkg.dependencies?.[d]}`).join(", ")}, ` +
			`engines.node ${pkg.engines?.node}`,
	);
	return pkg;
}

function checkBuiltSite(dir: string, label: string): void {
	const home = readFileSync(join(dir, "index.html"), "utf8");
	const about = readFileSync(join(dir, "about", "index.html"), "utf8");
	check(
		home.includes("<title>Smoke | Home</title>"),
		`${label}: meta.yaml + frontmatter`,
	);
	check(home.includes("<p id=tags>root,home</p>"), `${label}: meta arrays merge`);
	check(home.includes("<h1>Hello</h1>"), `${label}: markdown`);
	check(home.includes("--site-"), `${label}: theme()`);
	check(home.includes("globalThis.vanilla=vanilla"), `${label}: vanilla()`);
	check(
		about.includes("<strong>About</strong>"),
		`${label}: helpers.js importing marked`,
	);
	check(about.includes('href="../"'), `${label}: sitemap`);
}

check(
	["mod.js", "cli.js", "bin.js"].every((f) => existsSync(join(ROOT, "dist", f))),
	"dist/ is missing - run `pnpm run build` first",
);

const project = mkdtempSync(join(tmpdir(), "emde-npm-smoke-"));
try {
	writeFileSync(
		join(project, "package.json"),
		JSON.stringify({ name: "emde-npm-smoke", private: true, type: "module" }),
	);
	const packDir = join(project, "pack");
	mkdirSync(packDir);
	run("pnpm", ["pack", "--pack-destination", packDir], ROOT);
	const tarballs = readdirSync(packDir).filter((f) => f.endsWith(".tgz"));
	const [tarball] = tarballs;
	check(
		tarballs.length === 1 && tarball,
		`expected one tarball, got ${JSON.stringify(tarballs)}`,
	);

	run(
		"npm",
		[
			"install",
			"--no-audit",
			"--no-fund",
			"--loglevel=error",
			join(packDir, tarball),
		],
		project,
	);
	checkInstalledManifest(join(project, "node_modules", PKG));

	for (const [rel, content] of Object.entries(SITE)) {
		mkdirSync(join(project, "site", rel, ".."), { recursive: true });
		writeFileSync(join(project, "site", rel), content);
	}

	// The bin, as `npx @marianmeres/emde` / an installed `emde` runs it.
	const bin = join(project, "node_modules", ".bin", BIN);
	check(run(bin, ["--help"], project).includes("--indir"), "--help printed no usage");
	check(
		run(bin, ["--indir", "site", "--outdir", "bin-out"], project).includes("OK in"),
		"the bin reported no successful build",
	);
	checkBuiltSite(join(project, "bin-out"), "bin");
	console.log("smoke: the bin runs from dist/ (--help, a build)");

	writeFileSync(join(project, "library.mjs"), LIBRARY);
	process.stdout.write(run(process.execPath, ["library.mjs"], project));
	checkBuiltSite(join(project, "lib-out"), "library");
	console.log("smoke: OK");
} finally {
	rmSync(project, { recursive: true, force: true });
}
