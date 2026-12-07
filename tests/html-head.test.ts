import assert from "node:assert/strict";
import { test } from "node:test";
import type { Props } from "../src/emde.ts";
import { htmlHead } from "../src/template-helpers/html-head.ts";

function _makeProps(pageMeta: Record<string, any> = {}, path = "/about"): Props {
	const page = {
		path,
		parent: null,
		meta: pageMeta,
		content: "",
		depth: path === "/" ? 0 : path.split("/").filter(Boolean).length,
	};
	return {
		page,
		root: null,
		parent: null,
		_pages: { [path]: page },
		_helpers: {} as any,
	};
}

test("htmlHead - always includes charset and viewport", () => {
	const html = htmlHead(_makeProps());
	assert.deepStrictEqual(html.includes('<meta charset="utf-8" />'), true);
	assert.deepStrictEqual(html.includes('name="viewport"'), true);
});

test("htmlHead - renders title from page.meta", () => {
	const html = htmlHead(_makeProps({ title: "Hello" }));
	assert.deepStrictEqual(html.includes("<title>Hello</title>"), true);
});

test("htmlHead - renders title with suffix", () => {
	const html = htmlHead(_makeProps({ title: "About" }), {
		titleSuffix: "My Site",
	});
	assert.deepStrictEqual(html.includes("<title>About | My Site</title>"), true);
});

test("htmlHead - custom title overrides page.meta.title", () => {
	const html = htmlHead(_makeProps({ title: "From Meta" }), {
		title: "Custom Title",
	});
	assert.deepStrictEqual(html.includes("<title>Custom Title</title>"), true);
	assert.deepStrictEqual(html.includes("From Meta"), false);
});

test("htmlHead - no title when none provided", () => {
	const html = htmlHead(_makeProps());
	assert.deepStrictEqual(html.includes("<title>"), false);
});

test("htmlHead - skips title when seo option is set", () => {
	const html = htmlHead(_makeProps({ title: "Test" }), {
		seo: { siteName: "MySite" },
	});
	// seoMeta generates its own <title>, so htmlHead should not duplicate it
	const titleMatches = html.match(/<title>/g);
	assert.deepStrictEqual(titleMatches?.length, 1);
});

test("htmlHead - includes reboot CSS when enabled", () => {
	const html = htmlHead(_makeProps(), { reboot: true });
	assert.deepStrictEqual(html.includes("<style>"), true);
	// reboot CSS is large, just check it's present
	assert.deepStrictEqual(html.length > 1000, true);
});

test("htmlHead - no reboot CSS by default", () => {
	const html = htmlHead(_makeProps());
	// Only charset + viewport, no style tags
	assert.deepStrictEqual(html.includes("<style>"), false);
});

test("htmlHead - inline CSS", () => {
	const html = htmlHead(_makeProps(), { css: "body { color: red; }" });
	assert.deepStrictEqual(html.includes("<style>body { color: red; }</style>"), true);
});

test("htmlHead - multiple inline CSS", () => {
	const html = htmlHead(_makeProps(), {
		css: ["body { color: red; }", "h1 { font-size: 2rem; }"],
	});
	assert.deepStrictEqual(html.includes("color: red"), true);
	assert.deepStrictEqual(html.includes("font-size: 2rem"), true);
});

test("htmlHead - external stylesheets", () => {
	const html = htmlHead(_makeProps(), {
		stylesheets: ["https://example.com/style.css"],
	});
	assert.deepStrictEqual(
		html.includes('<link rel="stylesheet" href="https://example.com/style.css" />'),
		true,
	);
});

test("htmlHead - script tags as strings", () => {
	const html = htmlHead(_makeProps(), {
		scripts: ["https://example.com/app.js"],
	});
	assert.deepStrictEqual(
		html.includes('<script src="https://example.com/app.js"></script>'),
		true,
	);
});

test("htmlHead - script tags with defer/async", () => {
	const html = htmlHead(_makeProps(), {
		scripts: [{ src: "app.js", defer: true }],
	});
	assert.deepStrictEqual(html.includes('src="app.js" defer'), true);
});

test("htmlHead - seo meta tags", () => {
	const html = htmlHead(
		_makeProps({ title: "About Us", description: "We build things" }),
		{ seo: { siteName: "MySite" } },
	);
	assert.deepStrictEqual(html.includes("About Us"), true);
	assert.deepStrictEqual(html.includes("We build things"), true);
	assert.deepStrictEqual(html.includes("og:title"), true);
});

test("htmlHead - extra raw HTML", () => {
	const html = htmlHead(_makeProps(), {
		extra: '<link rel="icon" href="/favicon.ico" />',
	});
	assert.deepStrictEqual(
		html.includes('<link rel="icon" href="/favicon.ico" />'),
		true,
	);
});

test("htmlHead - no tokens CSS by default", () => {
	const html = htmlHead(_makeProps());
	assert.deepStrictEqual(html.includes("--"), false);
});

test("htmlHead - escapes double quotes in stylesheet href", () => {
	const html = htmlHead(_makeProps(), {
		stylesheets: ['/x"y.css'],
	});
	assert.deepStrictEqual(html.includes('href="/x&quot;y.css"'), true);
	assert.deepStrictEqual(html.includes('"/x"y.css"'), false);
});

test("htmlHead - escapes double quotes in script src", () => {
	const html = htmlHead(_makeProps(), {
		scripts: ['/a"b.js', { src: '/c"d.js', defer: true }],
	});
	assert.deepStrictEqual(html.includes('src="/a&quot;b.js"'), true);
	assert.deepStrictEqual(html.includes('src="/c&quot;d.js" defer'), true);
});
