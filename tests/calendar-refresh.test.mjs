import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import Handlebars from "handlebars";
import { runInFoundryContext } from "./support/foundry-v13.mjs";
test("calendar ignores unrelated hooks and leaves unchanged dates untouched", () => {
  const exports = {},
    hooks = {};
  let writes = 0;
  const line = {
    set textContent(value) {
      writes++;
    },
  };
  const label = { querySelector: () => line, setAttribute() {} };
  const root = { dataset: {}, querySelector: () => label };
  const game = {
    time: { worldTime: 0 },
    settings: { get: () => false, register() {} },
  };
  const deps = {
    "./hud-shortcuts": { refreshHudShortcuts() {} },
    "./action-coordinator": { isPrimaryGM: () => true },
    "./foundry-form": { CrewToolsForm: class {} },
    "./calendar-holidays": { registerCalendarHolidays() {} },
    "./calendar-weather": { registerWeather() {} },
    "./calendar-weather-settings": { registerCalendarWeatherMenu() {} },
    "./constants": { MODULE_ID: "pneuma-crewtools" },
    "./calendar-date": {
      DAY_SECONDS: 86400,
      getCampaignDate: () => (game.time.worldTime < 86400 ? "2078-02-06" : "2078-02-07"),
      parseDate: (value) => new Date(value + "T00:00:00Z"),
    },
  };
  vm.runInNewContext(
    ts.transpileModule(
      fs.readFileSync(new URL("../src/calendar.ts", import.meta.url), "utf8"),
      {
        compilerOptions: {
          module: ts.ModuleKind.CommonJS,
          target: ts.ScriptTarget.ES2022,
        },
      },
    ).outputText,
    {
      exports,
      require: (key) => deps[key],
      game,
      foundry: {
        applications: {
          api: {
            ApplicationV2: class {},
            HandlebarsApplicationMixin: (base) => base,
          },
        },
      },
      Hooks: { on: (name, fn) => (hooks[name] = fn) },
      document: { getElementById: () => root, addEventListener() {} },
    },
  );
  exports.registerCampaignCalendar();
  assert.deepEqual(Object.keys(hooks), ["updateWorldTime", "userConnected"]);
  exports.readyCampaignCalendar();
  assert.equal(writes, 3);
  game.time.worldTime = 6;
  hooks.updateWorldTime();
  assert.equal(writes, 3);
  game.time.worldTime = 86400;
  hooks.updateWorldTime();
  assert.equal(writes, 6);
});

test("both GM roles can set the date while Foundry's designated GM handles shared work", async () => {
  const gm = {id: "z-gm", role: 4, isGM: true, active: true};
  const assistant = {id: "a-assistant", role: 3, isGM: true, active: true};
  const player = {id: "player", role: 1, isGM: false, active: true};
  const game = {
    user: assistant,
    users: [assistant, player, gm],
    time: {worldTime: 0, async set(value) { this.worldTime = value; }},
  };
  let lockedActions = 0;
  const dependencies = {
    "./hud-shortcuts": {},
    "./resource-lock": {withResourceLock: async action => { lockedActions++; return action(); }},
    "./foundry-form": {CrewToolsForm: class {}},
    "./calendar-holidays": {calendarHolidays: () => []},
    "./calendar-weather": {savedForecasts: () => ({}), weatherTemperatureUnit: () => "F"},
    "./calendar-weather-data": {},
    "./calendar-weather-icons": {},
    "./calendar-weather-settings": {},
    "./constants": {MODULE_ID: "pneuma-crewtools"},
  };
  function load(name, expose = "") {
    const exports = {};
    const source = fs.readFileSync(new URL(`../src/${name}.ts`, import.meta.url), "utf8");
    const code = ts.transpileModule(source, {
      compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022},
    }).outputText;
    runInFoundryContext(code + expose, {game, exports, require: path => dependencies[path]});
    return exports;
  }
  const coordinator = dependencies["./action-coordinator"] = load("action-coordinator");
  dependencies["./calendar-date"] = load("calendar-date");
  const calendar = load("calendar", "\nexports.Week = CampaignWeekWindow;");
  const renderWeek = Handlebars.compile(fs.readFileSync(new URL("../static/templates/calendar-week.hbs", import.meta.url), "utf8"));
  const assistantView = renderWeek(await new calendar.Week()._prepareContext({}));
  assert.match(assistantView, /data-calendar-manage/);
  assert.doesNotMatch(assistantView, /data-calendar-edit-weather/);
  assert.equal(new calendar.CampaignCalendarForm().getData().canEdit, true);
  await assert.rejects(coordinator.withGMAction(() => assert.fail("Assistant is not designated")), /designated GM/);
  await calendar.setCampaignDate("2078-06-14");
  game.time.worldTime += 7199;
  await calendar.advanceCampaignDays(1);
  assert.equal(new Date(game.time.worldTime * 1000).toISOString(), "2078-06-15T01:59:59.000Z");

  game.user = gm;
  assert.equal(await coordinator.withGMAction(async () => true), true);
  assert.match(renderWeek(await new calendar.Week()._prepareContext({})), /data-calendar-edit-weather/);
  await calendar.setCampaignDate("2078-06-20");
  assert.equal(lockedActions, 3);

  game.user = player;
  assert.equal(new calendar.CampaignCalendarForm().getData().canEdit, false);
  assert.doesNotMatch(renderWeek(await new calendar.Week()._prepareContext({})), /data-calendar-manage/);
  await assert.rejects(calendar.setCampaignDate("2078-06-25"), /Only a GM/);
  await assert.rejects(calendar.advanceCampaignDays(1), /Only a GM/);
  assert.equal(lockedActions, 3);
  gm.active = false;
  game.user = assistant;
  assert.equal(coordinator.isPrimaryGM(), true);
});
