import assert from "node:assert/strict";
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
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { emde } from "../src/emde.ts";

const tmp = fileURLToPath(new URL("./tmp/", import.meta.url));
const verbose = false;

/** Empties `dir`, creating it first if it does not exist. */
function emptyDirSync(dir: string) {
	mkdirSync(dir, { recursive: true });
	for (const name of readdirSync(dir)) {
		rmSync(join(dir, name), { recursive: true, force: true });
	}
}

test("emde sanity check", async () => {
	// source not found
	await assert.rejects(() => emde("./foo", "tests/tmp"));

	// dest under source
	await assert.rejects(() => emde("tests/fixtures/src-a", "tests/fixtures/src-a/foo"));

	// dest equals source — must be rejected (would otherwise wipe the source on --force)
	await assert.rejects(() => emde("tests/fixtures/src-a", "tests/fixtures/src-a"));

	// source under dest — must be rejected (move would clobber source)
	await assert.rejects(() => emde("tests/fixtures/src-a/foo", "tests/fixtures/src-a"));

	// not empty destination
	emptyDirSync(tmp);
	writeFileSync(join(tmp, "foo.txt"), "bar");
	await assert.rejects(() => emde("tests/fixtures/src-a", tmp));
});

test("emde - consecutive force builds succeed and remove stale files", async () => {
	emptyDirSync(tmp);

	// First build
	await emde("tests/fixtures/src-a", tmp, { verbose });
	assert.deepStrictEqual(existsSync(join(tmp, "hey/index.html")), true);

	// Inject a stale file that wasn't part of the build
	writeFileSync(join(tmp, "stale-file.txt"), "stale");
	assert.deepStrictEqual(existsSync(join(tmp, "stale-file.txt")), true);

	// Second build with force — must succeed and the stale file must be gone
	await emde("tests/fixtures/src-a", tmp, { verbose, force: true });
	assert.deepStrictEqual(existsSync(join(tmp, "hey/index.html")), true);
	assert.deepStrictEqual(existsSync(join(tmp, "stale-file.txt")), false);
});

test("emde - malformed meta.yaml fails the build with a useful error", async () => {
	emptyDirSync(tmp);
	await assert.rejects(
		() => emde("tests/fixtures/src-bad-meta", tmp, { verbose }),
		(e: unknown) => e instanceof Error && e.message.includes("Failed to parse YAML"),
	);
});

test("emde - layout.ejs cascades from intermediate dir to deeper page", async () => {
	emptyDirSync(tmp);
	await emde("tests/fixtures/src-cascade", tmp, { verbose });

	// mid/leaf has no layout.ejs of its own — must inherit mid/layout.ejs
	const leafHtml = readFileSync(join(tmp, "mid/leaf/index.html"), "utf8");
	assert.deepStrictEqual(leafHtml.includes("<MID-LAYOUT"), true);
	assert.deepStrictEqual(leafHtml.includes('page="/mid/leaf"'), true);

	// mid itself uses its own layout
	const midHtml = readFileSync(join(tmp, "mid/index.html"), "utf8");
	assert.deepStrictEqual(midHtml.includes("<MID-LAYOUT"), true);

	// root has no layout.ejs anywhere reachable from "/" — falls back to default
	const rootHtml = readFileSync(join(tmp, "index.html"), "utf8");
	assert.deepStrictEqual(rootHtml.includes("<MID-LAYOUT"), false);
	assert.deepStrictEqual(rootHtml.includes("<!DOCTYPE html>"), true);
});

test("emde works", async () => {
	emptyDirSync(tmp);

	await emde("tests/fixtures/src-a", tmp, { verbose });

	const routes = ["/", "/hey", "/foo", "/foo/bar", "/sitemap"];

	routes.forEach((route) => {
		// must
		assert.deepStrictEqual(existsSync(join(tmp, route, "index.html")), true);
		// must NOT
		assert.deepStrictEqual(existsSync(join(tmp, route, "index.md")), false);
		assert.deepStrictEqual(existsSync(join(tmp, route, "meta.yaml")), false);
	});

	// not routes content
	["/foo/assets/foo.js", "/xxx/yyy.txt"].forEach((route) => {
		assert.deepStrictEqual(existsSync(join(tmp, route)), true);
	});
});

test("emde - helpers.js imports packages and relative modules", async () => {
	emptyDirSync(tmp);
	await emde("tests/fixtures/src-helpers", tmp, { verbose });
	const html = readFileSync(join(tmp, "index.html"), "utf8");
	assert.equal(html.trim(), "<strong>pkg</strong>|relative");
});

test("emde - an edited helpers.js is picked up by the next build in the same process", async () => {
	const scratch = mkdtempSync(join(tmpdir(), "emde-test-"));
	try {
		const src = join(scratch, "src");
		const out = join(scratch, "out");
		mkdirSync(src);
		writeFileSync(join(src, "index.md"), "hello\n");
		writeFileSync(join(src, "layout.ejs"), "<%= props._helpers.v() %>");

		writeFileSync(join(src, "helpers.js"), 'export const v = () => "one";\n');
		await emde(src, out, { verbose });
		assert.equal(readFileSync(join(out, "index.html"), "utf8"), "one");

		writeFileSync(join(src, "helpers.js"), 'export const v = () => "two";\n');
		await emde(src, out, { verbose, force: true });
		assert.equal(readFileSync(join(out, "index.html"), "utf8"), "two");
	} finally {
		rmSync(scratch, { recursive: true, force: true });
	}
});

test("emde - a leading BOM in index.md / layout.ejs / meta.yaml is dropped", async () => {
	const scratch = mkdtempSync(join(tmpdir(), "emde-test-"));
	try {
		const src = join(scratch, "src");
		const out = join(scratch, "out");
		mkdirSync(src);
		writeFileSync(join(src, "index.md"), "﻿hello\n");
		writeFileSync(join(src, "meta.yaml"), "﻿title: T\n");
		writeFileSync(
			join(src, "layout.ejs"),
			"﻿<%= props.page.meta.title %>:<%= props.page.html %>",
		);
		await emde(src, out, { verbose });
		assert.equal(readFileSync(join(out, "index.html"), "utf8"), "T:<p>hello</p>\n");
	} finally {
		rmSync(scratch, { recursive: true, force: true });
	}
});

test("emde - pages are ordered depth-first, sibling directories by name", async () => {
	const scratch = mkdtempSync(join(tmpdir(), "emde-test-"));
	try {
		const src = join(scratch, "src");
		const out = join(scratch, "out");
		// created out of order on purpose
		for (const dir of [
			"zeta",
			"alpha/two",
			"Beta",
			"alpha/one",
			"10",
			"9",
			"alpha",
		]) {
			mkdirSync(join(src, dir), { recursive: true });
			writeFileSync(join(src, dir, "index.md"), dir);
		}
		writeFileSync(join(src, "index.md"), "root");
		writeFileSync(
			join(src, "layout.ejs"),
			"<%= Object.keys(props._pages).join(' ') %>|<%= props._helpers.children(props).map((p) => p.path).join(' ') %>",
		);
		await emde(src, out, { verbose });
		assert.equal(
			readFileSync(join(out, "index.html"), "utf8"),
			"/ /10 /9 /Beta /alpha /alpha/one /alpha/two /zeta|/10 /9 /Beta /alpha /zeta",
		);
	} finally {
		rmSync(scratch, { recursive: true, force: true });
	}
});
