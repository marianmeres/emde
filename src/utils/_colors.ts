import process from "node:process";
import { styleText } from "node:util";

type StyleFormat = Parameters<typeof styleText>[0];

/**
 * Styles `text` for `stream` (default stdout). `styleText` leaves the escape codes out
 * when the stream is not a terminal or `NO_COLOR` is set, so piped output stays plain.
 * Internal: not exported from the package.
 */
export function paint(
	format: StyleFormat,
	text: string,
	stream: typeof process.stdout | typeof process.stderr = process.stdout,
): string {
	return styleText(format, text, { stream });
}
