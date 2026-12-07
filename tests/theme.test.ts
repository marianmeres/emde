import assert from "node:assert/strict";
import { test } from "node:test";
import { theme, themeNames } from "../src/template-helpers/theme.ts";

test("theme - returns CSS with design tokens + reboot bridge", () => {
	const css = theme("indigo-amber");
	assert.deepStrictEqual(css.length > 1000, true);
	assert.deepStrictEqual(css.includes(":root"), true);
	assert.deepStrictEqual(css.includes("--bs-"), true); // reboot bridge
	assert.deepStrictEqual(css.includes("--site-"), true); // default prefix
});

test("theme - includes a dark-mode block", () => {
	assert.deepStrictEqual(theme("zinc").includes(":root.dark"), true);
});

test("theme - honors a custom prefix", () => {
	const css = theme("zinc", "my-");
	assert.deepStrictEqual(css.includes("--my-"), true);
	assert.deepStrictEqual(css.includes("--site-"), false);
});

test("theme - resolves kebab-case names", () => {
	for (const name of ["zinc", "slate-teal-ocean", "violet-rose-dusk"]) {
		assert.deepStrictEqual(theme(name).length > 1000, true);
	}
});

test("theme - throws on unknown name with a helpful message", () => {
	assert.throws(
		() => theme("indigoAmber"), // camelCase is NOT accepted
		(e: unknown) =>
			e instanceof Error && e.message.includes('Theme "indigoAmber" not found'),
	);
});

test("theme - themeNames is the sorted kebab list of all bundled themes", () => {
	assert.deepStrictEqual(themeNames.length > 0, true);
	assert.deepStrictEqual([...themeNames], [...themeNames].sort());
	assert.deepStrictEqual(themeNames.includes("zinc"), true);
	assert.deepStrictEqual(themeNames.includes("indigo-amber"), true);
});
