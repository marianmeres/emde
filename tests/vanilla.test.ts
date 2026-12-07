import assert from "node:assert/strict";
import { test } from "node:test";
import { vanilla } from "../src/template-helpers/vanilla.ts";

test("vanilla - returns a non-empty JS string", () => {
	const js = vanilla();
	assert.deepStrictEqual(typeof js, "string");
	assert.deepStrictEqual(js.length > 1000, true);
});

test("vanilla - binds the library to globalThis.vanilla", () => {
	assert.deepStrictEqual(vanilla().includes("globalThis.vanilla=vanilla"), true);
});

test("vanilla - is an IIFE, not ESM (no bare exports)", () => {
	assert.deepStrictEqual(vanilla().includes("export {"), false);
});

test("vanilla - is safe to inline verbatim in <script>...</script>", () => {
	const js = vanilla();
	// premature script-close / HTML-comment sequences must be neutralized
	assert.deepStrictEqual(js.includes("</script"), false);
	assert.deepStrictEqual(js.includes("<!--"), false);
});

test("vanilla - exposes the documented public API names", () => {
	const js = vanilla();
	for (const name of ["observable", "reactTo", "computed", "fromTemplate"]) {
		assert.deepStrictEqual(js.includes(name), true);
	}
});
