#!/usr/bin/env node

// npm `bin` entry (`emde`). Runs the CLI unconditionally: a bin must never silently do
// nothing. The CLI sets `process.exitCode` rather than calling `process.exit`, so
// buffered output is flushed.
import cli from "./cli.ts";

await cli();
