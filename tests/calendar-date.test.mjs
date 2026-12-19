import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";
const api = {};
vm.runInNewContext(
  ts.transpileModule(
    fs.readFileSync(
      new URL("../src/calendar-date.ts", import.meta.url),
      "utf8",
    ),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    },
  ).outputText,
  { exports: api, Date },
);

test("Gregorian boundaries include leap centuries and reject invalid input", () => {
  assert.equal(api.shiftDate("2048-02-28", 1), "2048-02-29");
  assert.equal(api.shiftDate("2048-02-29", 1), "2048-03-01");
  assert.equal(api.shiftDate("2100-02-28", 1), "2100-03-01");
  assert.equal(api.shiftDate("2000-02-28", 1), "2000-02-29");
  assert.equal(api.shiftDate("2045-12-31", 1), "2046-01-01");
  assert.equal(api.shiftDate("2045-01-01", -1), "2044-12-31");
  assert.equal(api.shiftDate("0099-12-31", 1), "0100-01-01");
  for (const invalid of [
    "2045-02-29",
    "2045-04-31",
    "2045-13-01",
    "0000-01-01",
    "45-01-01",
    "2045-1-1",
    "hello",
  ])
    assert.throws(() => api.parseDate(invalid));
  assert.throws(() => api.shiftDate("9999-12-31", 1));
  assert.throws(() => api.shiftDate("2045-01-01", 0.5));
});
test("world time uses the Unix epoch, including negative seconds", () => {
  assert.equal(api.worldDate(0), "1970-01-01");
  assert.equal(api.worldDate(-1), "1969-12-31");
  assert.equal(api.worldDate(86399), "1970-01-01");
  assert.equal(api.worldDate(86400), "1970-01-02");
  assert.equal(api.worldDate(2732918400), "2056-08-08");
});

test("Gregorian dates round-trip across leap years and centuries", () => {
  for (const year of [2000, 2055, 2056, 2057, 2100]) {
    for (
      let ms = Date.UTC(year, 0);
      ms < Date.UTC(year + 1, 0);
      ms += 86400000
    ) {
      const value = new Date(ms).toISOString().slice(0, 10);
      const seconds = api.parseDate(value).getTime() / 1000;
      assert.equal(seconds, ms / 1000);
      assert.equal(api.worldDate(seconds + 86399), value);
    }
  }
});
