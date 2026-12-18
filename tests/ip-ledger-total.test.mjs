import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const source = fs.readFileSync(
  new URL("../src/ip-ledger-total.ts", import.meta.url),
  "utf8",
);
const english = "{property} increased by {amount} to {total}";
const api = {};
const hooks = {};
vm.runInNewContext(
  ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText,
  {
    exports: api,
    Hooks: { on: (event, callback) => (hooks[event] = callback) },
    game: { i18n: { localize: () => english } },
    document: {
      createElement: () => ({
        append(label, value) {
          this.label = label;
          this.value = value;
        },
      }),
    },
  },
);

test("count each recorded award once, ignoring spending, reasons and balance changes", () => {
  const entries = [
    ["improvementPoints increased by 80 to 80", "Award"],
    ["Decreased by 60 to 20", "Brawling 2 -> 3"],
    ["Increased by 40 to 60", "Session 3 - Payout"],
    ["improvementPoints decreased by 20 to 40", "Increased by 90 to 90"],
    ["Set to 500", "Correction"],
    ["Increased by 40 to 540", "Session 4 - Payout"],
    null,
    [],
  ];
  assert.equal(api.totalIpAwarded(entries, english), 160);
  assert.equal(api.totalIpAwarded([], english), 0);
});

test("localized native entries and English payouts can share one IP ledger", () => {
  const entries = [
    ["improvementPoints augmenté de 50 sur 50", "A"],
    ["Diminué de 40 sur 10", "B"],
    ["Increased by 30 to 40", "C"],
    ["Augmenté de 20 sur 60", "D"],
  ];
  assert.equal(
    api.totalIpAwarded(entries, "{property} augmenté de {amount} sur {total}"),
    100,
  );
});

test("only open IP ledgers receive updates for their own actor", () => {
  api.registerIpLedgerTotal();
  const transactions = [["Increased by 60 to 60", "Payout"]];
  const actor = { system: { improvementPoints: { transactions } } };
  const app = { propName: "improvementPoints", actor };
  const lines = [];
  const info = {
    querySelector: () => lines[0]?.value,
    append: (line) => lines.push(line),
  };
  const root = { querySelector: () => info };
  for (const propName of ["reputation", "wealth"])
    hooks.renderCPRLedger({ actor, propName }, root);
  assert.equal(lines.length, 0);
  hooks.renderCPRLedger(app, root);
  hooks.renderCPRLedger(app, root);
  assert.equal(lines.length, 1);
  assert.equal(lines[0].label.trim(), "Total IP awarded");
  assert.equal(lines[0].value.textContent, "60");
  transactions.push(["Increased by 10 to 70", "Bonus"]);
  hooks.updateActor({ ...actor }, { system: actor.system });
  assert.equal(lines[0].value.textContent, "60");
  hooks.updateActor(actor, { system: actor.system });
  assert.equal(lines[0].value.textContent, "70");
  transactions.shift();
  hooks.updateActor(actor, {
    "system.improvementPoints.transactions": transactions,
  });
  assert.equal(lines[0].value.textContent, "10");
  hooks.closeCPRLedger(app);
  transactions.length = 0;
  hooks.updateActor(actor, { system: actor.system });
  assert.equal(lines[0].value.textContent, "10");
});
