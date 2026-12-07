// Copyright 2018-2026 the Deno authors. MIT license.
//
// Vendored from `@std/collections` 1.2.0 (`deep_merge.ts`), the runtime path only, with
// the default options fixed (arrays, sets and maps merge) since that is the only way
// emde calls it. Same algorithm, same results; the generic result typing is dropped.
// Internal: not exported from the package.

type AnyRecord = Record<PropertyKey, any>;

/**
 * Merges `other` into `record` deeply and returns a new object (neither operand is
 * mutated). On a key both have: plain objects merge recursively, arrays concatenate,
 * sets and maps merge, anything else is taken from `other`.
 */
export function deepMerge(record: AnyRecord, other: AnyRecord): AnyRecord {
	return deepMergeInternal(record, other, new Set());
}

function deepMergeInternal(
	record: AnyRecord,
	other: AnyRecord,
	seen: Set<NonNullable<unknown>>,
): AnyRecord {
	// Clone left operand to avoid performing mutations in-place
	const result: AnyRecord = {};

	const keys = new Set([...getKeys(record), ...getKeys(other)]);

	// Iterate through each key of other object and use correct merging strategy
	for (const key of keys) {
		// Skip to prevent Object.prototype.__proto__ accessor property calls on non-Deno platforms
		if (key === "__proto__") {
			continue;
		}

		const a = record[key];

		if (!Object.hasOwn(other, key)) {
			result[key] = a;
			continue;
		}

		const b = other[key];

		if (isNonNullObject(a) && isNonNullObject(b) && !seen.has(a) && !seen.has(b)) {
			seen.add(a);
			seen.add(b);
			result[key] = mergeObjects(a, b, seen);
			continue;
		}

		// Override value
		result[key] = b;
	}

	return result;
}

function mergeObjects(
	left: NonNullable<AnyRecord>,
	right: NonNullable<AnyRecord>,
	seen: Set<NonNullable<unknown>>,
): unknown {
	// Recursively merge mergeable objects
	if (isMergeable(left) && isMergeable(right)) {
		return deepMergeInternal(left, right, seen);
	}

	if (isIterable(left) && isIterable(right)) {
		// Handle arrays
		if (Array.isArray(left) && Array.isArray(right)) {
			return left.concat(right);
		}

		// Handle maps
		if (left instanceof Map && right instanceof Map) {
			const result = new Map(left);
			for (const [k, v] of right) {
				result.set(k, v);
			}
			return result;
		}

		// Handle sets
		if (left instanceof Set && right instanceof Set) {
			const result = new Set(left);
			for (const v of right) {
				result.add(v);
			}
			return result;
		}
	}

	return right;
}

function isMergeable(value: NonNullable<unknown>): value is AnyRecord {
	return Object.getPrototypeOf(value) === Object.prototype;
}

function isIterable(value: NonNullable<unknown>): value is Iterable<unknown> {
	return typeof (value as Iterable<unknown>)[Symbol.iterator] === "function";
}

function isNonNullObject(value: unknown): value is NonNullable<AnyRecord> {
	return value !== null && typeof value === "object";
}

function getKeys(record: AnyRecord): PropertyKey[] {
	const keys: PropertyKey[] = Object.keys(record);
	const symbols = Object.getOwnPropertySymbols(record);

	// Fast path: most objects have no symbol keys
	if (symbols.length === 0) return keys;

	for (const sym of symbols) {
		if (Object.prototype.propertyIsEnumerable.call(record, sym)) {
			keys.push(sym);
		}
	}

	return keys;
}
