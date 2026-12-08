import assert from "node:assert/strict";
import { test } from "node:test";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

function fixture() {
  const moduleId = "pneuma-combattools";
  const setting = {
    namespace: moduleId,
    config: true,
    type: String,
    name: "Test setting",
  };
  const fullKey = (key) => moduleId + "." + key;
  const saved = [];
  const game = {
    user: { isGM: false },
    i18n: { localize: (label) => label },
    modules: new Map([
      [
        moduleId,
        { id: moduleId, title: "Pneuma's Combat Tools", active: true },
      ],
      [
        "pneuma-crewtools",
        { id: "pneuma-crewtools", title: "Pneuma's Crew Tools", active: true },
      ],
      [
        "pneuma-compendia",
        { id: "pneuma-compendia", title: "Pneuma Compendia", active: true },
      ],
      [
        "pneuma-scenetools",
        { id: "pneuma-scenetools", title: "Scene Tools", active: false },
      ],
    ]),
    settings: {
      settings: new Map([
        [fullKey("client"), { ...setting, scope: "client" }],
        [fullKey("user"), { ...setting, scope: "user" }],
        [fullKey("world"), { ...setting, scope: "world" }],
        [fullKey("hidden"), { ...setting, scope: "user", config: false }],
        [
          "pneuma-crewtools.discordMarkdownEnabled",
          { ...setting, namespace: "pneuma-crewtools", scope: "user" },
        ],
        [
          "pneuma-crewtools.hideCrewHud",
          { ...setting, namespace: "pneuma-crewtools", scope: "user" },
        ],
      ]),
      menus: new Map([
        [
          "pneuma-crewtools.iconCredits",
          {
            namespace: "pneuma-crewtools",
            label: "Icon credits",
            restricted: false,
          },
        ],
        [
          fullKey("menu"),
          { namespace: moduleId, label: "Player menu", restricted: false },
        ],
        [
          fullKey("gmMenu"),
          { namespace: moduleId, label: "GM menu", restricted: true },
        ],
      ]),
      get: (_module, key) => key + "-saved",
      set: async (...args) => saved.push(args),
    },
  };
  class StringField {
    toFormGroup(_group, input) {
      return input;
    }
  }
  class CrewToolsForm {
    async _prepareContext() {
      return {};
    }
  }
  const exports = {};
  vm.runInNewContext(
    ts.transpileModule(fs.readFileSync("src/player-settings.ts", "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText,
    {
      exports,
      game,
      String,
      foundry: {
        applications: { instances: new Map() },
        data: { fields: { StringField } },
      },
      require: (path) =>
        path === "./foundry-form"
          ? { CrewToolsForm }
          : {
              MODULE_ID: "pneuma-crewtools",
              DISCORD_MARKDOWN_ENABLED_SETTING: "discordMarkdownEnabled",
              ICON_CREDITS_MENU: "iconCredits",
            },
    },
  );
  return { api: exports, moduleId, fullKey, saved, game };
}

test("player settings render native fields for personal values and expose only unrestricted menus", async () => {
  const f = fixture();
  const app = f.api.createPlayerModuleSettings(f.moduleId);
  const fields = [];
  app.activateListeners({
    querySelector: () => ({
      before: (field) => fields.push(field),
      remove() {},
    }),
    querySelectorAll: () => [],
  });
  assert.deepEqual(
    fields.map(({ name, value }) => [name, value]),
    [
      [f.fullKey("user"), "user-saved"],
      [f.fullKey("hidden"), "hidden-saved"],
    ],
  );
  const context = await app._prepareContext({});
  assert.deepEqual(
    Array.from(context.menus, ({ key }) => key),
    [f.fullKey("menu")],
  );
});

test("player settings save only changed personal values for the selected module", async () => {
  const f = fixture();
  await f.api.createPlayerModuleSettings(f.moduleId)._updateObject(
    {},
    {
      [f.fullKey("client")]: "new",
      [f.fullKey("user")]: "user-saved",
      [f.fullKey("world")]: "untrusted",
      [f.fullKey("hidden")]: "changed",
      "other.module": "untrusted",
    },
  );
  assert.deepEqual(f.saved, [[f.moduleId, "hidden", "changed"]]);
});

test("only active big four modules appear", () => {
  const f = fixture();
  assert.deepEqual(
    Array.from(f.api.playerSettingsModules(), (module) => module.id),
    ["pneuma-combattools", "pneuma-crewtools"],
  );
});

test("Discord Markdown appears for GMs only and Icon credits stays out of the popup", async () => {
  for (const isGM of [false, true]) {
    const f = fixture();
    f.game.user.isGM = isGM;
    const app = f.api.createPlayerModuleSettings("pneuma-crewtools");
    const fields = [];
    app.activateListeners({
      querySelector: () => ({
        before: ({ name }) => fields.push(name),
        remove() {},
      }),
      querySelectorAll: () => [],
    });
    assert.deepEqual(fields, [...(isGM ? ["pneuma-crewtools.discordMarkdownEnabled"] : []), "pneuma-crewtools.hideCrewHud"]);
    assert.equal((await app._prepareContext({})).menus.length, 0);
    await app._updateObject({}, {
      "pneuma-crewtools.discordMarkdownEnabled": false,
    });
    assert.deepEqual(f.saved, isGM ? [["pneuma-crewtools", "discordMarkdownEnabled", false]] : []);
  }
});

test("the player window renders and saves a native user-scoped color field", async () => {
  const f = fixture();
  class ColorField {
    static hasFormSupport = true;
    toFormGroup(_group, input) { return input; }
  }
  const module = "pneuma-crewtools";
  const name = module + ".calendarFontColor";
  f.game.settings.settings.set(name, {
    namespace: module, config: true, scope: "user",
    name: "Calendar Font Color", type: new ColorField(),
  });
  const fields = [];
  const app = f.api.createPlayerModuleSettings(module);
  app.activateListeners({
    querySelector: () => ({ before: (field) => fields.push(field), remove() {} }),
    querySelectorAll: () => [],
  });
  assert.equal(fields.find(field => field.name === name)?.value, "calendarFontColor-saved");
  await app._updateObject({}, { [name]: "#123456" });
  assert.deepEqual(f.saved, [[module, "calendarFontColor", "#123456"]]);
});
