import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";

test("settings clicks submit once even when canceled and allow retry after failure", async () => {
  const exports = {};
  const { outputText } = ts.transpileModule(
    fs.readFileSync("src/foundry-form.ts", "utf8"),
    {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.CommonJS,
      },
    },
  );
  vm.runInNewContext(outputText, {
    exports,
    foundry: {
      applications: {
        api: {
          ApplicationV2: class {
            _attachPartListeners() {}
          },
          HandlebarsApplicationMixin: (base) => base,
        },
      },
    },
  });
  const app = new exports.CrewToolsForm();
  const button = new EventTarget();
  let pending;
  let submissions = 0;
  button.form = {
    requestSubmit(submitter) {
      assert.equal(submitter, button);
      submissions++;
      pending = exports.CrewToolsForm.DEFAULT_OPTIONS.form.handler.call(
        app,
        new Event("submit"),
        button.form,
        { object: { value: 7 } },
      );
    },
  };
  app._updateObject = async (_event, data) => {
    assert.equal(data.value, 7);
    if (submissions === 1) throw Error("Write failed");
  };
  app._attachPartListeners("content", { querySelector: () => button }, {});
  const click = () => {
    const event = new Event("click", { cancelable: true });
    event.preventDefault();
    button.dispatchEvent(event);
  };
  click();
  click();
  assert.equal(submissions, 1);
  await assert.rejects(pending, /Write failed/);
  click();
  await pending;
  assert.equal(submissions, 2);
});
