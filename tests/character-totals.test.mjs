import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const api = {};
const source = fs.readFileSync(
  new URL("../src/character-totals.ts", import.meta.url),
  "utf8",
);
vm.runInNewContext(
  ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText,
  { exports: api },
);

test("STAT total uses base values and maximum LUCK and EMP", () => {
  const stats = Object.fromEntries(
    ["int", "ref", "dex", "tech", "cool", "will", "move", "body"].map((key) => [
      key,
      { value: 6 },
    ]),
  );
  stats.luck = { value: 2, max: 6 };
  stats.emp = { value: 4, max: 8 };
  stats.extra = { value: 99 };
  const actor = {
    _source: { system: { stats } },
    system: { stats: { ...stats, ref: { value: 9 } } },
  };
  assert.equal(api.characterTotals(actor).stats, 62);
  stats.luck.value = 0;
  stats.emp.value = 1;
  assert.equal(api.characterTotals(actor).stats, 62);
  stats.body.value++;
  assert.equal(api.characterTotals(actor).stats, 63);
});

test("skill points count difficult levels twice and exclude bonuses and roles", () => {
  const skill = {
    type: "skill",
    system: { difficulty: "difficult", level: 8 },
    _source: { system: { difficulty: "difficult", level: 4 } },
  };
  const actor = {
    system: {},
    items: [
      skill,
      { type: "skill", system: { difficulty: "typical", level: 3 } },
      { type: "role", system: { level: 6 } },
      { type: "skill", system: { level: 0 } },
    ],
  };
  assert.equal(api.characterTotals(actor).skills, 11);
  skill._source.system.level++;
  assert.equal(api.characterTotals(actor).skills, 13);
  actor.itemTypes = { skill: [skill] };
  assert.equal(api.characterTotals(actor).skills, 10);
});
