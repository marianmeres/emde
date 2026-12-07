import assert from "node:assert/strict";
import { test } from "node:test";
import type { Props } from "../src/emde.ts";
import { seoMeta } from "../src/template-helpers/seo.ts";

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

test("seoMeta - basic title and description", () => {
	const html = seoMeta(_makeProps({ title: "About Us", description: "We are great" }));
	assert.deepStrictEqual(html.includes("<title>About Us</title>"), true);
	assert.deepStrictEqual(html.includes('content="We are great"'), true);
});

test("seoMeta - title with siteName suffix on non-root", () => {
	const html = seoMeta(_makeProps({ title: "About" }, "/about"), {
		siteName: "MySaaS",
	});
	assert.deepStrictEqual(html.includes("<title>About | MySaaS</title>"), true);
});

test("seoMeta - root page uses siteName alone", () => {
	const html = seoMeta(_makeProps({ title: undefined }, "/"), { siteName: "MySaaS" });
	assert.deepStrictEqual(html.includes("<title>MySaaS</title>"), true);
});

test("seoMeta - custom titleSuffix overrides siteName", () => {
	const html = seoMeta(_makeProps({ title: "Pricing" }), {
		siteName: "MySaaS",
		titleSuffix: "My Cool Product",
	});
	assert.deepStrictEqual(
		html.includes("<title>Pricing | My Cool Product</title>"),
		true,
	);
});

test("seoMeta - noindex emits robots meta", () => {
	const html = seoMeta(_makeProps({ noindex: true }));
	assert.deepStrictEqual(html.includes("noindex,nofollow"), true);
});

test("seoMeta - no noindex means no robots tag", () => {
	const html = seoMeta(_makeProps({ title: "Hi" }));
	assert.deepStrictEqual(html.includes("robots"), false);
});

test("seoMeta - canonical URL", () => {
	const html = seoMeta(_makeProps({ title: "X" }, "/pricing"), {
		siteUrl: "https://example.com",
	});
	assert.deepStrictEqual(html.includes('href="https://example.com/pricing/"'), true);
});

test("seoMeta - Open Graph tags", () => {
	const html = seoMeta(
		_makeProps({
			title: "About",
			description: "Desc",
			image: "/img/about.jpg",
		}),
		{ siteUrl: "https://example.com", siteName: "MySaaS" },
	);
	assert.deepStrictEqual(html.includes('property="og:title" content="About"'), true);
	assert.deepStrictEqual(
		html.includes('property="og:description" content="Desc"'),
		true,
	);
	assert.deepStrictEqual(
		html.includes('property="og:image" content="https://example.com/img/about.jpg"'),
		true,
	);
	assert.deepStrictEqual(
		html.includes('property="og:site_name" content="MySaaS"'),
		true,
	);
	assert.deepStrictEqual(html.includes('property="og:type" content="website"'), true);
});

test("seoMeta - Twitter Card tags", () => {
	const html = seoMeta(
		_makeProps({ title: "T", description: "D", image: "/img.jpg" }),
		{ siteUrl: "https://x.com", twitterHandle: "@me" },
	);
	assert.deepStrictEqual(
		html.includes('name="twitter:card" content="summary_large_image"'),
		true,
	);
	assert.deepStrictEqual(html.includes('name="twitter:site" content="@me"'), true);
	assert.deepStrictEqual(html.includes('name="twitter:title" content="T"'), true);
});

test("seoMeta - missing values produce no empty tags", () => {
	const html = seoMeta(_makeProps({}));
	assert.deepStrictEqual(html.includes('content=""'), false);
	// no title, no description -> no og:title, no og:description
	assert.deepStrictEqual(html.includes("og:title"), false);
	assert.deepStrictEqual(html.includes("og:description"), false);
});

test("seoMeta - default image fallback", () => {
	const html = seoMeta(_makeProps({ title: "X" }), {
		siteUrl: "https://example.com",
		defaultImage: "/default.png",
	});
	assert.deepStrictEqual(
		html.includes('content="https://example.com/default.png"'),
		true,
	);
});

test("seoMeta - escapes special characters", () => {
	const html = seoMeta(_makeProps({ title: 'He said "hello" & <bye>' }));
	assert.deepStrictEqual(html.includes("&amp;"), true);
	assert.deepStrictEqual(html.includes("&quot;"), true);
	assert.deepStrictEqual(html.includes("&lt;"), true);
});
