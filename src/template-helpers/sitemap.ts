import type { Page, Pages, Props } from "../emde.ts";
import { relative } from "./relative.ts";

/**
 * Configuration options for sitemap HTML generation.
 */
export interface SitemapOpts {
	/** CSS class for `<ul>` elements */
	ulClass: string;
	/** CSS class for `<li>` elements */
	liClass: string;
	/** CSS class for `<a>` elements */
	aClass: string;
}

/**
 * The path of the nearest page above `path`: its parent page, or a page further up
 * when a directory in between has no `index.md`. `null` for a top-level page.
 */
function _parentPath(path: string, pages: Pages): string | null {
	let p = path;
	while (p !== "/") {
		p = p.slice(0, p.lastIndexOf("/")) || "/";
		if (pages[p]) return p;
	}
	return null;
}

function _list(
	self: Page,
	tree: Map<string | null, [string, Page][]>,
	parent: string | null,
	depth: number,
	config: Partial<SitemapOpts>,
): string {
	const { ulClass = "", liClass = "", aClass = "" } = config ?? {};
	const items = tree.get(parent) ?? [];
	if (!items.length) return "";
	let out = `\n<ul class="${ulClass}" data-depth="${depth}" >`;
	for (const [path, page] of items) {
		const current = page === self ? ' aria-current="page"' : "";
		out += [
			`\n<li data-depth="${depth}" class="${liClass}">`,
			`<a href="${relative(self.path, page.path)}/" class="${aClass}" data-depth="${depth}"${current} >`,
			page.meta.title || page.path,
			"</a>",
			_list(self, tree, path, depth + 1, config),
			"</li>",
		].join("");
	}
	return `${out}\n</ul>`;
}

/**
 * Generates a hierarchical HTML sitemap of all pages.
 *
 * Creates nested `<ul>` / `<li>` / `<a>` structure representing the entire site hierarchy,
 * the same on every page. Links are generated with relative paths from the current page,
 * and the current page's link carries `aria-current="page"`. Each element includes a
 * `data-depth` attribute indicating its nesting level in the list.
 *
 * A page nests under its parent page. Where a directory has no `index.md` of its own,
 * the pages below it nest under the nearest page above it, and without a root
 * `index.md` the top-level pages form the outermost list.
 *
 * @param props - The template props object
 * @param config - Optional CSS class configuration for generated elements
 * @returns HTML string containing the sitemap navigation
 *
 * @example
 * ```ejs
 * <nav aria-label="Site navigation">
 *   <%= _helpers.sitemap(props) %>
 * </nav>
 * ```
 *
 * @example
 * ```ejs
 * <!-- With custom classes for styling -->
 * <%= _helpers.sitemap(props, {
 *   ulClass: 'nav-list',
 *   liClass: 'nav-item',
 *   aClass: 'nav-link'
 * }) %>
 * ```
 */
export function sitemap(props: Props, config: Partial<SitemapOpts> = {}): string {
	const { page, _pages } = props;
	// parent path -> its child pages, in `_pages` order
	const tree = new Map<string | null, [string, Page][]>();
	for (const [path, p] of Object.entries(_pages)) {
		const parent = _parentPath(path, _pages);
		const siblings = tree.get(parent) ?? [];
		siblings.push([path, p]);
		tree.set(parent, siblings);
	}
	return _list(page, tree, null, 0, config);
}
