import assert from "node:assert/strict";
import { test } from "node:test";
import type { Props } from "../src/emde.ts";
import { htmlShell } from "../src/template-helpers/html-shell.ts";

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

test("htmlShell - produces complete HTML document", () => {
	const html = htmlShell(_makeProps(), { body: "<main>Hello</main>" });
	assert.deepStrictEqual(html.includes("<!DOCTYPE html>"), true);
	assert.deepStrictEqual(html.includes("<html"), true);
	assert.deepStrictEqual(html.includes("</html>"), true);
	assert.deepStrictEqual(html.includes("<head>"), true);
	assert.deepStrictEqual(html.includes("</head>"), true);
	assert.deepStrictEqual(html.includes("<body>"), true);
	assert.deepStrictEqual(html.includes("</body>"), true);
	assert.deepStrictEqual(html.includes("<main>Hello</main>"), true);
});

test("htmlShell - default lang is en", () => {
	const html = htmlShell(_makeProps(), { body: "" });
	assert.deepStrictEqual(html.includes('lang="en"'), true);
});

test("htmlShell - lang from option", () => {
	const html = htmlShell(_makeProps(), { lang: "sk", body: "" });
	assert.deepStrictEqual(html.includes('lang="sk"'), true);
});

test("htmlShell - lang from page.meta.lang", () => {
	const html = htmlShell(_makeProps({ lang: "de" }), { body: "" });
	assert.deepStrictEqual(html.includes('lang="de"'), true);
});

test("htmlShell - option lang overrides meta.lang", () => {
	const html = htmlShell(_makeProps({ lang: "de" }), {
		lang: "fr",
		body: "",
	});
	assert.deepStrictEqual(html.includes('lang="fr"'), true);
});

test("htmlShell - bodyClass", () => {
	const html = htmlShell(_makeProps(), {
		bodyClass: "dark-mode",
		body: "",
	});
	assert.deepStrictEqual(html.includes('class="dark-mode"'), true);
});

test("htmlShell - bodyAttrs", () => {
	const html = htmlShell(_makeProps(), {
		bodyAttrs: { "data-theme": "dark", id: "app" },
		body: "",
	});
	assert.deepStrictEqual(html.includes('data-theme="dark"'), true);
	assert.deepStrictEqual(html.includes('id="app"'), true);
});

test("htmlShell - delegates head options", () => {
	const html = htmlShell(_makeProps({ title: "Test Page" }), {
		reboot: true,
		body: "<p>content</p>",
	});
	assert.deepStrictEqual(html.includes("<title>Test Page</title>"), true);
	assert.deepStrictEqual(html.includes("<style>"), true); // reboot CSS
});

test("htmlShell - no body attributes when none provided", () => {
	const html = htmlShell(_makeProps(), { body: "hello" });
	assert.deepStrictEqual(html.includes("<body>"), true);
	// Should NOT have <body followed by space (which would mean attributes)
	assert.deepStrictEqual(html.includes("<body "), false);
});
