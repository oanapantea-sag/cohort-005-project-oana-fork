import { readdirSync, readFileSync } from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { describe, expect, it } from "vitest";

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(full);
    return /\.tsx?$/.test(entry.name) ? [full] : [];
  });
}

const files = sourceFiles(appDir)
  .map((full) => ({
    file: path.relative(appDir, full),
    lines: readFileSync(full, "utf8").split("\n"),
  }))
  .filter(({ file }) => file !== path.join("test", "conventions.test.ts"));

function findLines(
  pattern: RegExp,
  keep: (file: string, lines: string[], index: number) => boolean
) {
  return files.flatMap(({ file, lines }) =>
    lines.flatMap((line, i) =>
      pattern.test(line) && keep(file, lines, i) ? [`app/${file}:${i + 1}`] : []
    )
  );
}

describe("shared database types", () => {
  it("defines Db only in app/db/index.ts", () => {
    const copies = findLines(
      /BetterSQLite3Database<typeof schema>/,
      (file) => file !== path.join("db", "index.ts")
    );
    expect(copies, 'Use `import type { Db } from "~/db"`').toEqual([]);
  });

  it("defines TestDb only in app/test/setup.ts", () => {
    const copies = findLines(
      /ReturnType<typeof createTestDb>/,
      (file) => file !== path.join("test", "setup.ts")
    );
    expect(copies, 'Use `import { type TestDb } from "~/test/setup"`').toEqual([]);
  });
});

describe("test setup", () => {
  it("writes rows through service functions or app/test/setup.ts fixtures", () => {
    const rawWrites = findLines(
      /\.(insert|update|delete)\(/,
      (file, lines, i) =>
        /\.test\.tsx?$/.test(file) &&
        !lines.slice(Math.max(0, i - 4), i).some((l) => l.includes("// raw write:"))
    );
    expect(
      rawWrites,
      "Set up test data with the module's own functions, or add a fixture to " +
        "app/test/setup.ts. A test that must reach the table directly (a " +
        "unique index, data the service can't produce) puts a " +
        "`// raw write: <why>` comment just above it."
    ).toEqual([]);
  });
});
