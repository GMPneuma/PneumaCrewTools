import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";

function load(name, globals = {}, dependencies = {}) {
  const source = fs.readFileSync(
    new URL(`../src/${name}.ts`, import.meta.url),
    "utf8",
  );
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  });
  const exports = {};
  vm.runInNewContext(outputText, {
    exports,
    require: (key) => dependencies[key],
    ...globals,
  });
  return exports;
}

const specs = load("calendar-weather-data");
const dates = load("calendar-date");
const moduleId = "pneuma-crewtools";
const icons = load(
  "calendar-weather-icons",
  {},
  { "./constants": { MODULE_ID: moduleId } },
);

function fixture() {
  const settings = new Map();
  const tables = [];
  const drawNames = new Map();
  const dice = [];
  const writes = [];
  let nextDocumentId = 0;
  let canManage = true;
  const game = {
    tables,
    folders: [{ id: "folder", name: "CrewTools Weather", type: "RollTable" }],
    settings: {
      get: (_namespace, key) => settings.get(key),
      async set(_namespace, key, value) {
        settings.set(key, value);
        writes.push(key);
      },
    },
  };
  const weather = load(
    "calendar-weather",
    {
      game,
      foundry: {
        utils: {
          randomID: (length) => String(++nextDocumentId).padStart(length, "x"),
        },
        documents: {
          RollTable: {
            implementation: {
              async create(data) {
                tables.push({
                  ...data,
                  id: String(tables.length + 1),
                  getFlag: (namespace, key) => data.flags[namespace]?.[key],
                });
              },
            },
          },
        },
        dice: {
          Roll: class {
            constructor(formula) {
              this.formula = formula;
            }
            async evaluate() {
              assert.equal(this.formula, dice[0]?.formula);
              return { total: dice.shift().total };
            }
          },
        },
      },
    },
    {
      "./action-coordinator": { isPrimaryGM: () => canManage },
      "./calendar-date": dates,
      "./constants": { MODULE_ID: moduleId },
      "./calendar-weather-data": specs,
      "./calendar-weather-icons": icons,
      "./table-roll": {
        tableResultText: (result) =>
          result.name +
          "\n" +
          result.description.replace(/<p>/g, "").replace(/<\/p>/g, "\n"),
        async rollTableReadOnly(table) {
          const key = table.getFlag(moduleId, "calendarWeatherTable");
          const expected = drawNames.get(key)?.shift();
          return {
            results: [
              expected
                ? table.results.find((row) => row.name === expected)
                : table.results[0],
            ],
          };
        },
      },
    },
  );
  return {
    weather,
    tables,
    drawNames,
    dice,
    writes,
    disableGM: () => {
      canManage = false;
    },
  };
}

test("starter weather tables cover each die without gaps and omit blackout", () => {
  const { weather } = fixture();
  assert.equal(specs.WEATHER_TABLES.length, 10);
  let illustrated = 0;
  for (const spec of specs.WEATHER_TABLES) {
    const data = weather.starterWeatherTableData(spec, "folder");
    let next = 1;
    for (const result of data.results) {
      assert.equal(result.type, "text");
      assert.equal(result.range[0], next);
      assert.equal(result.weight, result.range[1] - result.range[0] + 1);
      if (spec.key.endsWith("-temperature")) {
        assert.match(result.description, /High: \d+ °F \(-?\d+ °C\)/);
        assert.match(result.description, /Low: \d+ °F \(-?\d+ °C\)/);
      }
      assert.doesNotMatch(result.name, /blackout/i);
      if (result.img) {
        ++illustrated;
        const path = result.img.replace(`modules/${moduleId}/`, "static/");
        assert.equal(
          fs.existsSync(new URL(`../${path}`, import.meta.url)),
          true,
        );
      }
      next = result.range[1] + 1;
    }
    assert.equal(next - 1, Number(data.formula.slice(2)));
  }
  assert.equal(illustrated, 39);
});

test("rare weather covers all nine categories and splits lightning and thermal variants", () => {
  const { weather } = fixture();
  const spec = specs.WEATHER_TABLES.find(({ key }) => key === "rare");
  const { results, formula } = weather.starterWeatherTableData(spec, "folder");
  assert.equal(formula, "1d90");
  const weights = Object.fromEntries(
    results.map((row) => [row.name, row.weight]),
  );
  assert.deepEqual(Object.keys(weights), [
    "Radioactive Windstorm", "Ash Storm", "Flooding", "Blood Rain", "Acid Rain",
    "Dry lightning", "Deadly Thunderstorm", "Inversion Smog", "Cold Snap",
    "Heat Wave", "Dust Storm",
  ]);
  for (const name of ["Radioactive Windstorm", "Flooding", "Dust Storm"])
    assert.equal(weights[name], 10);
  assert.equal(weights["Cold Snap"] + weights["Heat Wave"], 10);
  assert.equal(weights["Deadly Thunderstorm"] + weights["Dry lightning"], 10);
  assert.match(results.find(({ name }) => name === "Blood Rain").img, /overcast-drizzle\.png$/);
});

test("old rare weather tables gain missing rows while keeping result IDs and replacement images", async () => {
  const { weather, tables } = fixture();
  const ends = [5, 9, 13, 16, 19, 20];
  let patch;
  tables.push({
    formula: "1d20",
    replacement: true,
    getFlag: () => "rare",
    async update(data) {
      patch = data;
    },
    results: specs.LEGACY_RARE_WEATHER.map(([name, icon, note], index) => {
      const first = (ends[index - 1] ?? 0) + 1;
      const last = ends[index];
      return {
        id: String(index + 1),
        type: "text",
        name,
        description: `<p>Icon: ${icon}</p><p>${note}</p>`,
        range: [first, last],
        weight: last - first + 1,
        img: index === 1 ? "worlds/test/custom-rain.png" : undefined,
        toObject() {
          return { _id: this.id };
        },
      };
    }),
  });
  await weather.ensureForecasts([]);
  assert.equal(patch.formula, "1d90");
  assert.equal(patch.results.length, 11);
  assert.equal(new Set(patch.results.map((row) => row._id)).size, 11);
  const squall = patch.results.find((row) => row.name === "Acid Rain");
  assert.equal(squall._id, "2");
  assert.equal(squall.img, "worlds/test/custom-rain.png");
});

test("existing rare table rows and saved forecasts receive name-only updates", async () => {
  const { weather, tables, writes } = fixture();
  const old = {
    id: "acid",
    name: "Caustic squall",
    type: "text",
    img: "worlds/test/custom-rain.png",
    description: "<p>Icon: fa-cloud-showers-heavy</p><p>A custom note.</p>",
    range: [41, 50],
    weight: 10,
  };
  const result = { ...old };
  const patches = [];
  tables.push({
    id: "rare-table",
    formula: "1d90",
    replacement: true,
    getFlag: () => "rare",
    results: [result],
    async updateEmbeddedDocuments(type, updates) {
      assert.equal(type, "TableResult");
      patches.push(...updates);
      for (const { _id, ...changes } of updates) {
        assert.equal(_id, result.id);
        Object.assign(result, changes);
      }
    },
  });
  const condition = {
    name: old.name,
    icon: "fa-cloud-showers-heavy",
    image: old.img,
    note: "A custom note.",
    special: true,
  };
  await weather.saveWeatherEdits([
    { date: "2045-09-30", period: "day", condition, temperature: 64 },
  ]);
  await weather.ensureForecasts([]);
  await weather.ensureForecasts([]);
  assert.deepEqual(JSON.parse(JSON.stringify(patches)), [{ _id: old.id, name: "Acid Rain" }]);
  assert.deepEqual(result, { ...old, name: "Acid Rain" });
  assert.deepEqual(JSON.parse(JSON.stringify(weather.savedForecasts()["2045-09-30"].day)), {
    ...condition,
    name: "Acid Rain",
    temperature: 64,
  });
  assert.deepEqual(writes, ["calendarForecast", "calendarForecast"]);
});

test("a thermal extreme chooses the cooler or warmer row without changing the temperature roll", async () => {
  const { weather, drawNames, dice } = fixture();
  drawNames.set("winter", ["Roll rare weather", "Clear skies"]);
  drawNames.set("summer", ["Roll rare weather", "Clear skies"]);
  drawNames.set("summer-temperature", ["Warm edge"]);
  drawNames.set("rare", ["Heat Wave", "Cold Snap"]);
  for (let index = 0; index < 2; index++)
    dice.push(
      { formula: "2d8 - 9", total: 0 },
      { formula: "1d6 - 1d6", total: 0 },
      { formula: "1d6 - 1d6", total: 0 },
    );
  await weather.ensureForecasts(["2045-01-01", "2045-07-01"]);
  const forecasts = weather.savedForecasts();
  assert.equal(forecasts["2045-01-01"].day.name, "Cold Snap");
  assert.equal(forecasts["2045-01-01"].day.temperature, 41);
  assert.equal(forecasts["2045-07-01"].day.name, "Heat Wave");
  assert.equal(forecasts["2045-07-01"].day.temperature, 100);
});

test("seasonal condition categories retain the reference frequencies", () => {
  const { weather } = fixture();
  const odds = {
    winter: { clear: 10, light: 10, overcast: 20, heavy: 10, rare: 10 },
    spring: { clear: 10, light: 20, overcast: 10, heavy: 10, rare: 10 },
    summer: { clear: 20, light: 10, overcast: 20, heavy: 0, rare: 10 },
    fall: { clear: 20, light: 10, overcast: 20, heavy: 0, rare: 10 },
  };
  for (const [season, weights] of Object.entries(odds)) {
    const spec = specs.WEATHER_TABLES.find(({ key }) => key === season);
    const { results } = weather.starterWeatherTableData(spec, "folder");
    const actual = { clear: 0, light: 0, overcast: 0, heavy: 0, rare: 0 };
    for (const { name, description, weight } of results) {
      if (name === "Roll rare weather") actual.rare += weight;
      else if (description.includes("Icon: fa-cloud-showers-heavy"))
        actual.heavy += weight;
      else if (description.includes("Icon: fa-cloud-rain"))
        actual.light += weight;
      else if (/overcast/i.test(name)) actual.overcast += weight;
      else if (/^Clear/.test(name)) actual.clear += weight;
      else assert.fail(`Unhandled weather result: ${name}`);
    }
    assert.deepEqual(actual, weights, season);
  }
});

test("an untouched winter table is upgraded in place while edited odds are preserved", async () => {
  const { weather, tables } = fixture();
  function oldWinter() {
    const ends = specs.WEATHER_SEASONS[0].previousConditionEnds;
    return {
      id: "old-winter",
      formula: "1d100",
      replacement: true,
      getFlag: () => "winter",
      results: specs.LEGACY_WEATHER_CONDITIONS.map(([name, icon], index) => {
        const start = (ends[index - 1] ?? 0) + 1;
        const end = ends[index];
        return {
          id: String(index + 1),
          type: "text",
          name,
          description: icon ? `<p>Icon: ${icon}</p>` : "",
          range: [start, end],
          weight: end - start + 1,
          img: "icons/svg/d20-grey.svg",
          toObject() {
            return { _id: this.id, flags: { world: { test: true } } };
          },
        };
      }),
    };
  }
  const legacy = oldWinter();
  const edited = oldWinter();
  edited.id = "edited-winter";
  edited.results[0].weight++;
  edited.update = () => assert.fail("edited starter odds must not be replaced");
  edited.updateEmbeddedDocuments = async () => {};
  let patch;
  legacy.update = async (data) => {
    patch = data;
  };
  tables.push(legacy, edited);
  await weather.ensureForecasts([]);
  assert.equal(patch.formula, "1d60");
  assert.equal(patch.results.length, 8);
  assert.equal(patch.results[4]._id, legacy.results[4].id);
  assert.equal(patch.results[4].flags.world.test, true);
  assert.equal(
    patch.results
      .filter((row) => /overcast/i.test(row.name))
      .reduce((sum, row) => sum + row.weight, 0),
    20,
  );
  assert.equal(edited.formula, "1d100");
  assert.equal(
    tables.filter((table) =>
      table
        .getFlag("pneuma-crewtools", "calendarWeatherTable")
        ?.endsWith("-temperature"),
    ).length,
    4,
  );
});

test("existing starter results get artwork once, preserving custom rows and images", async () => {
  const { weather, tables } = fixture();
  const updates = [];
  tables.push(
    {
      getFlag: () => "winter",
      results: [
        {
          id: "1",
          type: "text",
          name: "Clear skies",
          description: "<p>Icon: fa-sun</p>",
          img: "icons/svg/d20-grey.svg",
        },
        {
          id: "2",
          type: "text",
          name: "High clouds",
          description: "<p>Icon: fa-cloud-sun</p>",
          img: "worlds/test/custom-cloud.png",
        },
        {
          id: "3",
          type: "text",
          name: "Custom snow",
          description: "<p>Icon: fa-snowflake</p>",
        },
      ],
      async updateEmbeddedDocuments(type, changes) {
        assert.equal(type, "TableResult");
        updates.push(...changes);
      },
    },
    {
      getFlag: () => undefined,
      results: [
        {
          id: "4",
          type: "text",
          name: "Clear skies",
          description: "<p>Icon: fa-sun</p>",
        },
      ],
    },
  );
  await Promise.all([weather.ensureForecasts([]), weather.ensureForecasts([])]);
  assert.deepEqual(JSON.parse(JSON.stringify(updates)), [
    { _id: "1", img: "modules/pneuma-crewtools/images/weather/clear-day.png" },
  ]);
});

test("existing temperature tables add Celsius without changing result IDs, odds or notes", async () => {
  const { weather, tables } = fixture();
  const updates = [];
  const custom = {
    id: "custom",
    getFlag: () => undefined,
    results: [{
      id: "band", type: "text", range: [1, 20], weight: 20,
      description: "<p>High: 68 °F</p><p>Low: -4 °F</p><p><em>Freezing wind</em></p>",
    }],
    async updateEmbeddedDocuments(type, changes) {
      assert.equal(type, "TableResult");
      updates.push(...changes);
      this.results[0].description = changes[0].description;
    },
  };
  tables.push(custom);
  await weather.saveWeatherTableChoices({ "winter-temperature": custom.id });
  await weather.ensureForecasts([]);
  await weather.ensureForecasts([]);
  assert.equal(updates.length, 1);
  assert.deepEqual({ ...updates[0] }, {
    _id: "band",
    description: "<p>High: 68 °F (20 °C)</p><p>Low: -4 °F (-20 °C)</p><p><em>Freezing wind</em></p>",
  });
  assert.deepEqual(custom.results[0].range, [1, 20]);
  assert.equal(custom.results[0].weight, 20);
});

test("forecast temperature varies per period and a daytime rare event does not carry into night on Hold", async () => {
  const { weather, tables, drawNames, dice, disableGM } = fixture();
  drawNames.set("summer", ["Roll rare weather", "Clear skies"]);
  drawNames.set("summer-temperature", ["Milder band"]);
  drawNames.set("rare", ["Acid Rain"]);
  dice.push(
    { formula: "2d8 - 9", total: 4 },
    { formula: "1d6 - 1d6", total: -2 },
    { formula: "1d6 - 1d6", total: 1 },
  );
  await Promise.all([
    weather.ensureForecasts(["2045-07-01"]),
    weather.ensureForecasts(["2045-07-01"]),
  ]);
  const saved = weather.savedForecasts()["2045-07-01"];
  assert.equal(tables.length, 10);
  assert.equal(saved.day.temperature, 92);
  assert.equal(saved.day.icon, "fa-cloud-showers-heavy");
  assert.match(saved.day.image, /\/extreme-rain\.png$/);
  assert.equal(saved.day.special, true);
  assert.equal(saved.night.temperature, 75);
  assert.equal(saved.night.name, "Clear skies");
  assert.equal(saved.night.special, false);
  assert.equal(dice.length, 0);
  disableGM();
  await assert.rejects(
    weather.saveWeatherEdits([{ date: "2045-07-01", period: "day", temperature: 90 }]),
    /first active GM/,
  );
  assert.equal(weather.savedForecasts()["2045-07-01"].day.temperature, 92);
});

test("forecast edits validate the entire batch before saving changes once", async () => {
  const { weather, writes } = fixture();
  const condition = { name: "Clear skies", icon: "fa-sun", note: "", special: false };
  const first = { date: "2045-09-30", period: "day", condition, temperature: 70 };
  const second = { date: "2045-10-01", period: "night", condition, temperature: 41 };
  await assert.rejects(
    weather.saveWeatherEdits([first, { ...second, temperature: 41.5 }]),
    /whole-number temperature/,
  );
  assert.equal(writes.length, 0);
  await weather.saveWeatherEdits([first, second]);
  assert.deepEqual(writes, ["calendarForecast"]);
  await weather.saveWeatherEdits([
    { date: first.date, period: first.period, temperature: 71 },
    { date: second.date, period: second.period, condition: { ...condition, name: "Rain" } },
  ]);
  await weather.saveWeatherEdits([]);
  assert.equal(writes.length, 2);
  const saved = weather.savedForecasts();
  assert.equal(saved[first.date].day.name, condition.name);
  assert.equal(saved[first.date].day.temperature, 71);
  assert.equal(saved[second.date].night.temperature, 41);
  assert.equal(saved[second.date].night.name, "Rain");
});

test("weather editor groups extreme options and submits changed periods across dates", async () => {
  const choices = [
    { name: "Heavy storm", special: true },
    { name: "Light rain", special: false },
    { name: "Dust event", special: true },
  ];
  let config, saved, mounted;
  const element = {};
  const editor = load("calendar-weather-settings", {}, {
    "./action-coordinator": { isPrimaryGM: () => true },
    "./calendar-holidays": {
      embeddedHolidayEditor: async () => ({ mount(html) { mounted = html; }, prepareSave() {} }),
    },
    "./calendar-weather-data": specs,
    "./calendar-weather": {
      weatherTemperatureUnit: () => "C",
      weatherOptions: () => choices,
      savedForecasts: () => ({ "2045-09-30": { night: { ...choices[0], temperature: 42 } } }),
      async saveWeatherEdits(edits) { saved = JSON.parse(JSON.stringify(edits)); },
    },
    "./constants": { MODULE_ID: moduleId },
    "./crew-dialog": { crewDialog: (options) => {
      config = options;
      return { async render() { this.element = element; } };
    } },
    "./foundry-form": { CrewToolsForm: class {} },
    "./journal-format": { recordEscape: String },
  });
  await editor.editCalendarWeather([
    { iso: "2045-09-30", label: "September 30" },
    { iso: "2045-10-01", label: "October 1" },
  ]);
  assert.equal(config.title, "Weather & Holidays");
  assert.equal(mounted, element);
  assert.match(config.content, /value="6" aria-label="Night temperature in degrees Celsius"/);
  assert.match(config.content, /<strong>September 30<\/strong>/);
  assert.match(config.content, /<strong>October 1<\/strong>/);
  assert.match(config.content, /<optgroup label="Regular Weather"><option value="1">Light rain<\/option><\/optgroup>/);
  assert.match(config.content, /<option value="">Keep Heavy storm<\/option><optgroup/);
  assert.match(config.content, /<optgroup label="Extreme Weather"><option value="0">Heavy storm<\/option><option value="2">Dust event<\/option><\/optgroup>/);
  const values = {
    "weather-2045-09-30-night-condition": "2",
    "weather-2045-09-30-night-temperature": "6",
    "weather-2045-10-01-day-condition": "1",
    "weather-2045-10-01-day-temperature": "20",
  };
  await config.buttons.save.callback({
    querySelector: (selector) => ({ value: values[selector.slice(7, -2)] ?? "", validity: { badInput: false } }),
  });
  assert.deepEqual(saved, [
    { date: "2045-09-30", period: "night", condition: choices[2] },
    { date: "2045-10-01", period: "day", condition: choices[1], temperature: 68 },
  ]);
});
