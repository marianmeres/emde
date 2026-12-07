import assert from "node:assert/strict";
import { test } from "node:test";
import { parseFrontMatter } from "../src/utils/frontmatter.ts";

test("parse front matter works", () => {
	const md = `
---
foo: bar
---
# baz
    `;

	assert.deepStrictEqual(parseFrontMatter(md), {
		meta: { foo: "bar" },
		content: "# baz",
	});
});

test("parse front matter strict by default", () => {
	const md = `
---
foo: bar
- )
---
# baz
    `;

	// invalid throws by default
	assert.throws(() => parseFrontMatter(md));

	// but can be silenced
	const { content, meta } = parseFrontMatter(md, false);
	assert.deepStrictEqual(content, md);
	assert.deepStrictEqual(meta, null);
});
