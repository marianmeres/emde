import assert from "node:assert/strict";
import { test } from "node:test";
import type { Page, Props } from "../src/emde.ts";
import { jsonLd } from "../src/template-helpers/json-ld.ts";

function _makePage(path: string, title: string, parent: Page | null): Page {
	return {
		path,
		parent,
		meta: { title },
		content: "",
		depth: path === "/" ? 0 : path.split("/").filter(Boolean).length,
	};
}

function _makeProps(chain: { path: string; title: string }[]): Props {
	// Build parent chain: first is root, last is current page
	const pages: Page[] = [];
	for (let i = 0; i < chain.length; i++) {
		pages.push(_makePage(chain[i].path, chain[i].title, i > 0 ? pages[i - 1] : null));
	}
	const current = pages[pages.length - 1];
	const _pages: Record<string, Page> = {};
	for (const p of pages) {
		_pages[p.path] = p;
	}
	return {
		page: current,
		root: pages[0] || null,
		parent: current.parent,
		_pages,
		_helpers: {} as any,
	};
}

test("jsonLd - returns empty without siteUrl", () => {
	const props = _makeProps([
		{ path: "/", title: "Home" },
		{ path: "/about", title: "About" },
	]);
	assert.deepStrictEqual(jsonLd(props), "");
});

test("jsonLd - returns empty on root (single breadcrumb)", () => {
	const props = _makeProps([{ path: "/", title: "Home" }]);
	assert.deepStrictEqual(jsonLd(props, { siteUrl: "https://example.com" }), "");
});

test("jsonLd - generates BreadcrumbList for nested page", () => {
	const props = _makeProps([
		{ path: "/", title: "Home" },
		{ path: "/blog", title: "Blog" },
		{ path: "/blog/post-1", title: "First Post" },
	]);
	const html = jsonLd(props, { siteUrl: "https://example.com" });

	assert.deepStrictEqual(html.includes("application/ld+json"), true);
	assert.deepStrictEqual(html.includes("BreadcrumbList"), true);

	// Parse out the JSON (unescape the HTML entities first)
	const jsonStr = html
		.replace(/<script type="application\/ld\+json">/, "")
		.replace(/<\/script>/, "")
		.replace(/&amp;/g, "&")
		.replace(/&lt;/g, "<")
		.replace(/&gt;/g, ">");

	const data = JSON.parse(jsonStr);
	assert.deepStrictEqual(data["@type"], "BreadcrumbList");
	assert.deepStrictEqual(data.itemListElement.length, 3);
	assert.deepStrictEqual(data.itemListElement[0].name, "Home");
	assert.deepStrictEqual(data.itemListElement[0].position, 1);
	assert.deepStrictEqual(data.itemListElement[0].item, "https://example.com//");
	assert.deepStrictEqual(data.itemListElement[2].name, "First Post");
	assert.deepStrictEqual(data.itemListElement[2].position, 3);
	assert.deepStrictEqual(
		data.itemListElement[2].item,
		"https://example.com/blog/post-1/",
	);
});

test("jsonLd - escaped < and > round-trip cleanly through JSON.parse", () => {
	const props = _makeProps([
		{ path: "/", title: "Home" },
		{ path: "/math", title: "5 < 10 & 10 > 5" },
	]);
	const html = jsonLd(props, { siteUrl: "https://example.com" });

	// The raw HTML must NOT contain literal < or > inside the JSON body
	// (only the surrounding <script> tags should contain them).
	const jsonStr = html
		.replace(/^<script type="application\/ld\+json">/, "")
		.replace(/<\/script>$/, "");
	assert.deepStrictEqual(jsonStr.includes("<"), false);
	assert.deepStrictEqual(jsonStr.includes(">"), false);

	// JSON.parse must restore the exact original characters.
	const data = JSON.parse(jsonStr);
	assert.deepStrictEqual(data.itemListElement[1].name, "5 < 10 & 10 > 5");
});

test("jsonLd - escapes </script> safely", () => {
	const props = _makeProps([
		{ path: "/", title: "Home" },
		{ path: "/x", title: "</script><script>alert(1)</script>" },
	]);
	const html = jsonLd(props, { siteUrl: "https://example.com" });

	// Must not contain a script-end sequence inside the JSON payload
	const jsonStr = html
		.replace(/^<script type="application\/ld\+json">/, "")
		.replace(/<\/script>$/, "");
	assert.deepStrictEqual(jsonStr.includes("</script>"), false);

	// And must still parse to the original string.
	const data = JSON.parse(jsonStr);
	assert.deepStrictEqual(
		data.itemListElement[1].name,
		"</script><script>alert(1)</script>",
	);
});

test("jsonLd - two breadcrumbs (direct child of root)", () => {
	const props = _makeProps([
		{ path: "/", title: "Home" },
		{ path: "/about", title: "About" },
	]);
	const html = jsonLd(props, { siteUrl: "https://example.com" });
	assert.deepStrictEqual(html.includes("BreadcrumbList"), true);

	const jsonStr = html
		.replace(/<script type="application\/ld\+json">/, "")
		.replace(/<\/script>/, "")
		.replace(/&amp;/g, "&")
		.replace(/&lt;/g, "<")
		.replace(/&gt;/g, ">");

	const data = JSON.parse(jsonStr);
	assert.deepStrictEqual(data.itemListElement.length, 2);
});
