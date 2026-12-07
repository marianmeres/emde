// A package import (resolved from node_modules, or Deno's import map) and a relative one.
import { marked } from "marked";
import { greeting } from "./_lib/greeting.js";

export function fromPackage() {
	return marked.parseInline("**pkg**");
}

export function fromRelative() {
	return greeting;
}
