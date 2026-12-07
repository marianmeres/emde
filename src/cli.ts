/**
 * @module
 * CLI entry point for the emde static site generator.
 * Parses command-line arguments and runs the build pipeline.
 */

import { watch } from "node:fs";
import process from "node:process";
import { parseArgs } from "node:util";
import { emde } from "./mod.ts";
import { paint } from "./utils/_colors.ts";

function usage(): string {
	return `
${paint("dim", "Usage:")} ${paint("bold", "emde --indir <src> --outdir <dist> [options]")}

${paint("dim", "Run it with:")}
  npx @marianmeres/emde ...
  deno run -A jsr:@marianmeres/emde/cli ...

${paint("dim", "Options:")}
  --indir <path>       Source directory containing markdown files (required)
  --outdir <path>      Destination directory for generated HTML (required)
  --force              Overwrite a non-empty destination directory
  --verbose            Log each processed page
  --watch              Rebuild on file changes in --indir and --layouts
  --layouts <path>     Extra layout directory (repeat for multiple, priority left→right)
  --help, -h           Show this help

${paint("dim", "Example:")}
  ${paint("bold", "npx @marianmeres/emde --indir src --outdir dist \\")}
    ${paint("bold", "--layouts ./my-layouts --layouts ./shared --force --verbose")}
`;
}

function parse(args: string[]) {
	return parseArgs({
		args,
		options: {
			help: { type: "boolean", short: "h", default: false },
			force: { type: "boolean", default: false },
			verbose: { type: "boolean", default: false },
			watch: { type: "boolean", default: false },
			indir: { type: "string" },
			outdir: { type: "string" },
			layouts: { type: "string", multiple: true },
		},
		strict: true,
		allowPositionals: false,
	});
}

/**
 * Runs the CLI with `args` (default: the process arguments).
 *
 * Sets `process.exitCode` instead of exiting: 0 on success, 1 when the build fails,
 * 2 on invalid arguments (an unknown option, a positional argument, a missing option
 * value). Missing `--indir` / `--outdir` prints the usage. With `--watch` the returned
 * promise does not resolve: a failing build is reported and the watcher keeps running.
 */
export default async function cli(args: string[] = process.argv.slice(2)): Promise<void> {
	let flags: ReturnType<typeof parse>["values"];
	try {
		flags = parse(args).values;
	} catch (e: any) {
		console.error(paint("red", `${e?.message ?? e}`, process.stderr));
		console.error("Run with --help for usage.");
		process.exitCode = 2;
		return;
	}

	const { indir, outdir, force, verbose, watch: watchMode, layouts } = flags;
	if (flags.help || !args.length || !indir || !outdir) {
		console.log(usage());
		return;
	}

	const build = async () => {
		const start = Date.now();
		await emde(indir, outdir, { verbose, force, layouts });
		console.log(paint("green", `OK in ${Date.now() - start}ms`));
	};

	try {
		await build();
	} catch (e: any) {
		if (!watchMode) {
			console.error(paint("red", `${e}`, process.stderr));
			process.exitCode = 1;
			return;
		}
		console.error(paint("red", `Build error: ${e}`, process.stderr));
	}

	if (!watchMode) return;

	// Watch mode
	const watchPaths = [indir, ...(layouts ?? [])];
	console.log(paint("yellow", `\nWatching for changes: ${watchPaths.join(", ")}`));

	let debounceTimer: ReturnType<typeof setTimeout> | undefined;
	let building = false;
	let pending = false;

	async function rebuild() {
		// Serialize: if a build is in flight, mark a rebuild as pending and
		// the in-flight one will trigger it on completion.
		if (building) {
			pending = true;
			return;
		}
		building = true;
		try {
			console.log(paint("dim", `\nChange detected, rebuilding...`));
			await build();
		} catch (e: any) {
			console.error(paint("red", `Build error: ${e}`, process.stderr));
		} finally {
			building = false;
			if (pending) {
				pending = false;
				rebuild();
			}
		}
	}

	// The watchers keep the process alive until it is interrupted.
	for (const path of watchPaths) {
		watch(path, { recursive: true }, () => {
			clearTimeout(debounceTimer);
			debounceTimer = setTimeout(rebuild, 300);
		});
	}
	await new Promise<never>(() => {});
}

//////////////////////////////////////////////////////////////////////////////////////////
// Run as a CLI when this module is the program entrypoint: the JSR `./cli` export, as
// `deno run -A jsr:@marianmeres/emde/cli` executes it, or `node src/cli.ts`. The npm
// `emde` bin is src/bin.ts.
if (import.meta.main) {
	await cli();
}
