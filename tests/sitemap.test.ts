import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { emde } from "../src/emde.ts";

/**
 * Builds a site of `index.md` pages (path → title) whose layout renders only
 * `sitemap(props, config)`, and returns the raw sitemap HTML of each page.
 */
async function build(
	pages: Record<string, string>,
	config = "{}",
): Promise<Record<string, string>> {
	const scratch = mkdtempSync(join(tmpdir(), "emde-sitemap-"));
	try {
		const src = join(scratch, "src");
		const out = join(scratch, "out");
		for (const [path, title] of Object.entries(pages)) {
			mkdirSync(join(src, path), { recursive: true });
			writeFileSync(join(src, path, "index.md"), `---\ntitle: ${title}\n---\n`);
		}
		writeFileSync(
			join(src, "layout.ejs"),
			`<%= props._helpers.sitemap(props, ${config}) %>`,
		);
		await emde(src, out, { verbose: false });
		return Object.fromEntries(
			Object.keys(pages).map((path) => [
				path,
				readFileSync(join(out, path, "index.html"), "utf8"),
			]),
		);
	} finally {
		rmSync(scratch, { recursive: true, force: true });
	}
}

/**
 * The sitemap as a one-line outline: `[` ... `]` per list, `title(href)` per link,
 * `*` after the title of the link marked as the current page.
 */
function outline(html: string): string {
	const re = /<ul\b|<\/ul>|<a href="([^"]*)"([^>]*)>([^<]*)<\/a>/g;
	return [...html.matchAll(re)]
		.map(([tag, href, attrs, title]) => {
			if (tag.startsWith("<ul")) return "[";
			if (tag === "</ul>") return "]";
			return `${title}${attrs?.includes('aria-current="page"') ? "*" : ""}(${href})`;
		})
		.join(" ");
}

async function outlines(pages: Record<string, string>) {
	const html = await build(pages);
	return Object.fromEntries(Object.entries(html).map(([k, v]) => [k, outline(v)]));
}

test("sitemap - a section is not nested under a sibling whose path prefixes its own", async () => {
	// https://github.com/marianmeres/emde/issues/1
	const maps = await outlines({
		"/": "Home",
		"/blog": "Blog",
		"/blog/post": "Post",
		"/blog-archive": "Archive",
		"/blog-archive/old": "Old",
	});
	assert.equal(
		maps["/blog/post"],
		"[ Home(../../) [ Blog(../) [ Post*(./) ] Archive(../../blog-archive/) [ Old(../../blog-archive/old/) ] ] ]",
	);
});

test("sitemap - every page renders the whole tree, its own subtree included", async () => {
	const maps = await outlines({
		"/": "Home",
		"/blog": "Blog",
		"/blog/post": "Post",
		"/about": "About",
	});
	assert.equal(
		maps["/"],
		"[ Home*(./) [ About(about/) Blog(blog/) [ Post(blog/post/) ] ] ]",
	);
	assert.equal(
		maps["/blog"],
		"[ Home(../) [ About(../about/) Blog*(./) [ Post(post/) ] ] ]",
	);
	assert.equal(
		maps["/about"],
		"[ Home(../) [ About*(./) Blog(../blog/) [ Post(../blog/post/) ] ] ]",
	);
});

test("sitemap - a page under a directory without index.md hangs under the nearest page above it", async () => {
	const maps = await outlines({
		"/": "Home",
		"/blog": "Blog",
		"/blog/2024/post": "Post",
		"/blog/2024/post/deep": "Deep",
	});
	assert.equal(
		maps["/blog"],
		"[ Home(../) [ Blog*(./) [ Post(2024/post/) [ Deep(2024/post/deep/) ] ] ] ]",
	);
});

test("sitemap - a site without a root index.md lists its top pages", async () => {
	const maps = await outlines({
		"/docs": "Docs",
		"/docs/intro": "Intro",
		"/blog": "Blog",
	});
	assert.equal(maps["/docs/intro"], "[ Blog(../../blog/) Docs(../) [ Intro*(./) ] ]");
});

test("sitemap - markup: classes, data-depth, aria-current", async () => {
	const html = await build(
		{ "/": "Home", "/a": "A" },
		"{ ulClass: 'u', liClass: 'l', aClass: 'c' }",
	);
	assert.equal(
		html["/a"],
		[
			'\n<ul class="u" data-depth="0" >',
			'\n<li data-depth="0" class="l"><a href="../" class="c" data-depth="0" >Home</a>',
			'\n<ul class="u" data-depth="1" >',
			'\n<li data-depth="1" class="l"><a href="./" class="c" data-depth="1" aria-current="page" >A</a></li>',
			"\n</ul></li>",
			"\n</ul>",
		].join(""),
	);
});
