// End-to-end tests of the CLI, run as a separate process.
//
// The CLI runs on Node from source (src/bin.ts, the npm bin). `CLI_RUNTIME=deno` runs
// src/cli.ts on Deno instead (`pnpm run test:deno`): the JSR `./cli` entry, as
// `deno run -A jsr:@marianmeres/emde/cli` executes it.

import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

/** How the CLI is started: Node by default, Deno under `CLI_RUNTIME=deno`. */
const CLI_ARGV: [string, ...string[]] =
	process.env.CLI_RUNTIME === "deno"
		? [
				"deno",
				"run",
				"-A",
				"--no-lock",
				"--config",
				join(ROOT, "jsr.json"),
				join(ROOT, "src/cli.ts"),
			]
		: [process.execPath, join(ROOT, "src/bin.ts")];

const scratch = mkdtempSync(join(tmpdir(), "emde-cli-test-"));
after(() => rmSync(scratch, { recursive: true, force: true }));

let n = 0;
/** A fresh, not yet existing directory under the scratch dir. */
function freshDir(): string {
	return join(scratch, `d${++n}`);
}

/** Writes `files` (relative path → content) under a fresh directory and returns it. */
function site(files: Record<string, string>): string {
	const dir = freshDir();
	for (const [rel, content] of Object.entries(files)) {
		mkdirSync(join(dir, rel, ".."), { recursive: true });
		writeFileSync(join(dir, rel), content);
	}
	return dir;
}

function run(args: string[]) {
	const [cmd, ...pre] = CLI_ARGV;
	const res = spawnSync(cmd, [...pre, ...args], {
		cwd: ROOT,
		encoding: "utf8",
		env: { ...process.env, NO_COLOR: "1" },
	});
	return { code: res.status, stdout: res.stdout, stderr: res.stderr };
}

test("cli - --help prints usage and exits 0", () => {
	const { code, stdout } = run(["--help"]);
	assert.equal(code, 0);
	assert.ok(stdout.includes("--indir"));
	assert.ok(stdout.includes("--outdir"));
	assert.ok(stdout.includes("--layouts"));
});

test("cli - no arguments prints usage and exits 0", () => {
	const { code, stdout } = run([]);
	assert.equal(code, 0);
	assert.ok(stdout.includes("--indir"));
});

test("cli - builds a site", () => {
	const out = freshDir();
	const { code, stdout } = run(["--indir", "tests/fixtures/src-a", "--outdir", out]);
	assert.equal(code, 0);
	assert.ok(stdout.includes("OK in"));
	assert.ok(existsSync(join(out, "index.html")));
	assert.ok(existsSync(join(out, "foo/bar/index.html")));
	// not verbose unless asked
	assert.ok(!stdout.includes("✔"));
});

test("cli - --verbose logs each page", () => {
	const out = freshDir();
	const { code, stdout } = run([
		"--indir",
		"tests/fixtures/src-a",
		"--outdir",
		out,
		"--verbose",
	]);
	assert.equal(code, 0);
	assert.ok(stdout.includes("✔ /foo/bar"));
});

test("cli - a non-empty destination fails without --force, builds with it", () => {
	const out = freshDir();
	mkdirSync(out);
	writeFileSync(join(out, "stale.txt"), "stale");

	const refused = run(["--indir", "tests/fixtures/src-a", "--outdir", out]);
	assert.equal(refused.code, 1);
	assert.ok(refused.stderr.includes("does not appear to be empty"));
	assert.ok(existsSync(join(out, "stale.txt")));

	const forced = run(["--indir", "tests/fixtures/src-a", "--outdir", out, "--force"]);
	assert.equal(forced.code, 0);
	assert.ok(existsSync(join(out, "index.html")));
	assert.ok(!existsSync(join(out, "stale.txt")));
});

test("cli - a failing page fails the build with exit code 1", () => {
	const { code, stderr } = run([
		"--indir",
		"tests/fixtures/src-bad-meta",
		"--outdir",
		freshDir(),
	]);
	assert.equal(code, 1);
	assert.ok(stderr.includes("Failed to parse YAML"));
});

test("cli - repeated --layouts resolve meta.layout left to right", () => {
	const src = site({ "index.md": "---\nlayout: pick\n---\nhello\n" });
	const first = site({ "pick.ejs": "FIRST <%= props.page.html %>" });
	const second = site({
		"pick.ejs": "SECOND <%= props.page.html %>",
		"other.ejs": "OTHER",
	});
	const out = freshDir();
	const { code } = run([
		"--indir",
		src,
		"--outdir",
		out,
		"--layouts",
		first,
		"--layouts",
		second,
	]);
	assert.equal(code, 0);
	const html = readFileSync(join(out, "index.html"), "utf8");
	assert.ok(html.startsWith("FIRST <p>hello</p>"), html);
});

test("cli - an unknown option is a usage error (exit 2), nothing is built", () => {
	const out = freshDir();
	const { code, stderr } = run([
		"--indir",
		"tests/fixtures/src-a",
		"--outdir",
		out,
		"--forse",
	]);
	assert.equal(code, 2);
	assert.ok(stderr.includes("--forse"));
	assert.ok(!existsSync(out));
});

test("cli - --watch rebuilds on change", async () => {
	const src = site({ "index.md": "first\n" });
	const out = freshDir();
	const [cmd, ...pre] = CLI_ARGV;
	const args = ["--indir", src, "--outdir", out, "--force", "--watch"];
	const child = spawn(cmd, [...pre, ...args], {
		cwd: ROOT,
		env: { ...process.env, NO_COLOR: "1" },
	});
	let stdout = "";
	child.stdout.setEncoding("utf8").on("data", (d: string) => (stdout += d));
	child.stderr.resume();

	const until = async (cond: () => boolean, tick?: () => void) => {
		const deadline = Date.now() + 15_000;
		while (!cond()) {
			if (Date.now() > deadline) throw new Error(`timed out; stdout:\n${stdout}`);
			tick?.();
			await new Promise((r) => setTimeout(r, 250));
		}
	};
	const builds = () => stdout.split("OK in").length - 1;
	// the output is briefly absent while a rebuild republishes it
	const html = () => {
		try {
			return readFileSync(join(out, "index.html"), "utf8");
		} catch {
			return "";
		}
	};

	try {
		await until(() => stdout.includes("Watching for changes"));
		assert.equal(builds(), 1);
		assert.ok(html().includes("first"));

		// Keep touching the file until a rebuild shows up: a change made before the
		// watcher has fully started may go unseen. Once a second, well apart from the
		// CLI's 300ms debounce, which every new change restarts.
		let polls = 0;
		await until(
			() => builds() >= 2 && html().includes("second"),
			() =>
				polls++ % 4 === 0 &&
				writeFileSync(join(src, "index.md"), `second ${polls}\n`),
		);
	} finally {
		child.kill();
	}
});
