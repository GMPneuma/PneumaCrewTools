// Real DOM integration with mocked Foundry services. Requires Playwright and Edge.
import { createRequire } from "node:module";
import fs from "node:fs";
import Handlebars from "handlebars";
import ts from "typescript";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const calendarTemplate = Handlebars.precompile(
  fs.readFileSync(new URL("../static/templates/calendar.hbs", import.meta.url), "utf8"),
);
const weekTemplate = Handlebars.precompile(
  fs.readFileSync(new URL("../static/templates/calendar-week.hbs", import.meta.url), "utf8"),
);
const holidayTemplate = Handlebars.precompile(
  fs.readFileSync(new URL("../static/templates/calendar-holidays.hbs", import.meta.url), "utf8"),
);
const weatherTemplate = Handlebars.precompile(
  fs.readFileSync(new URL("../static/templates/calendar-weather-settings.hbs", import.meta.url), "utf8"),
);
const sources = Object.fromEntries(
  [
    "action-coordinator",
    "ui-refresh",
    "crew-dialog",
    "foundry-form",
    "date-format",
    "journal-format",
    "calendar-date",
    "calendar-holidays",
    "table-roll",
    "calendar-weather-data",
    "calendar-weather-icons",
    "calendar-weather",
    "calendar-weather-settings",
    "hud-shortcuts",
    "calendar",
    "ui-appearance",
  ].map((name) => [
    name,
    ts.transpileModule(
      fs.readFileSync(new URL(`../src/${name}.ts`, import.meta.url), "utf8"),
      {
        compilerOptions: {
          module: ts.ModuleKind.CommonJS,
          target: ts.ScriptTarget.ES2022,
        },
      },
    ).outputText,
  ]),
);
const browser = await chromium.launch({ channel: "msedge", headless: true });
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
  });
  await page.addScriptTag({ path: require.resolve("handlebars/dist/handlebars.runtime.js") });
  await page.evaluate(({ sources, calendarTemplate, weekTemplate, holidayTemplate, weatherTemplate }) => {
    Handlebars.registerHelper("disabled", value => value ? "disabled" : "");
    Handlebars.registerHelper("selectOptions", (choices, { hash }) =>
      new Handlebars.SafeString(Object.entries(choices).map(([value, label]) =>
        new Option(label, value, value === hash.selected).outerHTML,
      ).join("")),
    );
    const templates = Object.fromEntries(
      Object.entries({
        "pneuma-crewtools-calendar-form": calendarTemplate,
        "pneuma-crewtools-calendar-week": weekTemplate,
        "pneuma-crewtools-calendar-holidays": holidayTemplate,
        "pneuma-crewtools-calendar-weather": weatherTemplate,
      }).map(([id, source]) => [id, Handlebars.template(new Function(`return (${source})`)())]),
    );
    window.assert = (value, message) => {
      if (!value) throw Error(message);
    };
    window.rejects = async (fn, message) => {
      let failed = false;
      try {
        await fn();
      } catch {
        failed = true;
      }
      assert(failed, message);
    };
    window.install = async () => {
      await window.weather?.ensureForecasts([]);
      hooks.clear();
      const modules = {
        "./resource-lock": { withResourceLock: (work) => work() },
        "./constants": { MODULE_ID: "pneuma-crewtools" },
      };
      for (const [name, source] of Object.entries(sources)) {
        const exports = {};
        new Function("exports", "require", source)(
          exports,
          (dependency) => modules[dependency],
        );
        modules[`./${name}`] = exports;
      }
      window.api = modules["./calendar"];
      window.weather = modules["./calendar-weather"];
      window.appearance = modules["./ui-appearance"];
      window.crewRefresh = modules["./ui-refresh"];
      api.registerCampaignCalendar();
      await api.readyCampaignCalendar();
    };
    window.nativeClock = () => {
      game.time.calendar = {
        years: { yearZero: 2000 },
        timeToComponents() { throw Error("Do not read native calendar dates"); },
        componentsToTime() { throw Error("Do not convert through the native calendar"); },
      };
      game.time.set = async (value) => {
        calls.set++;
        return game.time.advance(value - game.time.worldTime);
      };
    };
    window.reset = async (options = {}) => {
      await window.weather?.ensureForecasts([]);
      document.body.replaceChildren();
      const sidebar = document.createElement("aside");
      sidebar.id = "ui-left";
      sidebar.style.cssText =
        "position:absolute;left:10px;top:10px;display:flex;gap:16px;padding:16px";
      sidebar.innerHTML =
        '<div id="ui-left-column-1" style="display:flex;flex-direction:column;gap:16px;width:72px"><aside id="scene-controls">Scene controls</aside></div><div id="ui-left-column-2"><nav id="scene-navigation">Scene navigation</nav></div>';
      document.body.append(sidebar);
      window.hooks = new Map();
      window.fail = {};
      window.messages = [];
      window.calls = { advance: 0, set: 0, journal: 0 };
      window.holidays = options.holidays ?? [];
      const settings = new Map();
      const values = new Map([["calendarForecast", options.forecasts ?? {}]]);
      window.Hooks = {
        on: (event, fn) => hooks.set(event, [...(hooks.get(event) ?? []), fn]),
      };
      window.fire = (event, ...args) => {
        for (const fn of hooks.get(event) ?? []) fn(...args);
      };
      window.ui = {
        notifications: Object.fromEntries(
          ["error", "warn", "info"].map((key) => [
            key,
            (text) => messages.push({ key, text }),
          ]),
        ),
      };
      class ApplicationV2 extends EventTarget {
        async _prepareContext() {
          return {};
        }
        _attachPartListeners() {}
        async render(options) {
          const id = this.constructor.DEFAULT_OPTIONS.id;
          const context = await this._prepareContext(options);
          const template = templates[id];
          if (template) {
            const form = Object.getPrototypeOf(this.constructor).DEFAULT_OPTIONS?.form;
            this.element ??= document.createElement(form ? "form" : "section");
            this.element.id = id;
            const appOptions = this.constructor.DEFAULT_OPTIONS;
            const inherited = Object.getPrototypeOf(this.constructor).DEFAULT_OPTIONS;
            this.element.className = [
              "application",
              ...(inherited?.classes ?? []),
              ...(appOptions.classes ?? []),
            ].join(" ");
            this.element.style.width = `${appOptions.position.width}px`;
            const framed = appOptions.window?.frame !== false;
            this.element.innerHTML = framed
              ? '<header class="window-header">Native window header</header><div class="window-content"></div>'
              : '<div class="window-content"></div>';
            const content = this.element.querySelector(".window-content");
            content.innerHTML = template(context);
            const host = id === "pneuma-crewtools-calendar-week" && document.getElementById("calendar-test-interface");
            (host || document.body).append(this.element);
            this._attachPartListeners("content", content.firstElementChild, options);
            if (form) {
              this.element.onsubmit = (event) => {
                event.preventDefault();
                const object = Object.fromEntries(new FormData(this.element));
                window.pendingSave = form.handler.call(this, event, this.element, { object });
              };
            }
          }
          this.rendered = true;
          window.lastRenderedApp = id;
          return this;
        }
        async close() {
          this.element.remove();
          this.rendered = false;
          this.dispatchEvent(new Event("close"));
        }
      }
      class DialogV2 extends EventTarget {
        constructor(options) {
          super();
          this.options = options;
        }
        async render() {
          const element = this.element = document.createElement("form");
          element.id = "weather-edit-dialog";
          element.style.width = this.options.position.width + "px";
          element.className = this.options.classes.join(" ");
          element.innerHTML = this.options.content;
          // Dialog content must work even when inert templates are stripped.
          element.querySelectorAll("template").forEach(template => template.remove());
          const save = this.options.buttons.find(button => button.action === "save");
          const submit = document.createElement("button");
          submit.type = "submit";
          submit.textContent = save.label;
          element.append(submit);
          element.onsubmit = event => {
            event.preventDefault();
            window.pendingSave = save.callback(event, submit, this);
          };
          document.body.append(element);
          this.dispatchEvent(new Event("render"));
          return this;
        }
        async close() {
          this.element.remove();
        }
      }
      window.foundry = {
        applications: {
          api: { ApplicationV2, DialogV2, HandlebarsApplicationMixin: (base) => base },
          handlebars: {
            async renderTemplate(path, data) {
              assert(path.endsWith("/templates/calendar-holidays.hbs"), "uses holiday template");
              return templates["pneuma-crewtools-calendar-holidays"](data);
            },
          },
        },
        data: { fields: { ColorField: class ColorField {} } },
        dice: { Roll: class { async evaluate() { return { total: 0 }; } } },
        documents: {
          Folder: { implementation: { async create(data) {
            const folder = { ...data, id: "weather-folder" };
            game.folders.push(folder);
            return folder;
          } } },
          RollTable: { implementation: { async create(data) {
            const table = {
              ...data,
              id: `table-${game.tables.length + 1}`,
              getFlag: (scope, key) => data.flags?.[scope]?.[key],
              async roll() { return { results: this.results.slice(0, 1) }; },
            };
            game.tables.push(table);
            return table;
          } } },
        },
      };
      const gm = { id: "a", name: "GM", active: true, isGM: true };
      window.game = {
        user: gm,
        users: Object.assign([gm, { id: "b", name: "Player", active: true, isGM: false }], { activeGM: gm }),
        folders: [],
        tables: [],
        get journal() {
          throw Error("Unexpected Journal access");
        },
        settings: {
          register(_namespace, key, config) {
            if (key === "hideCrewHud") return;
            const personal = key === "calendarWeatherTemperatureUnit";
            assert(config.scope === (personal ? "user" : "world") && config.config === personal, "only the temperature unit is configurable");
            assert(!/epoch|1970/i.test(key), "no calendar epoch settings");
            settings.set(key, config);
          },
          registerMenu(_namespace, key, config) {
            assert(config.restricted, "calendar settings menu is GM-only");
            if (key === "calendarHolidaysMenu") window.HolidaySettings = config.type;
            if (key === "calendarWeatherMenu") window.WeatherSettings = config.type;
          },
          get(_namespace, key) {
            if (key === "hideCrewHud")
              return false;
            if (key === "calendarHolidays") return holidays;
            return values.get(key) ?? settings.get(key)?.default;
          },
          async set(_namespace, key, value) {
            assert(settings.has(key) && (settings.get(key).scope === "user" || game.user.isGM), "only GMs write world settings");
            if (key === "calendarHolidays") window.holidays = value;
            else values.set(key, value);
            settings.get(key).onChange();
          },
        },
        time: {
          worldTime: options.time ?? 0,
          async advance(delta) {
            if (fail.clock) throw Error("clock failure");
            calls.advance++;
            game.time.worldTime += delta;
            fire(
              "updateWorldTime",
              game.time.worldTime,
              delta,
              {},
              game.user.id,
            );
            return game.time.worldTime;
          },
        },
      };
      window.JournalEntry = {
        create() {
          calls.journal++;
          throw Error("Calendar must not create Journals");
        },
      };
      if (options.player) game.user = game.users[1];
      if (options.native) nativeClock();
      await install();
      await weather.ensureForecasts([]);
    };
  }, { sources, calendarTemplate, weekTemplate, holidayTemplate, weatherTemplate });
  const check = async (name, test) => {
    await page.evaluate(test);
    console.log(`PASS ${name}`);
  };
  await check("world clock is authoritative; no Journal needed", async () => {
    await reset();
    assert(
      api.getCampaignDate() === "1970-01-01" && calls.advance === 0,
      "display existing clock without changing it",
    );
    await api.setCampaignDate("2048-02-28");
    await game.time.advance(43200);
    const before = game.time.worldTime;
    await Promise.all([api.advanceCampaignDays(1), api.advanceCampaignDays(1)]);
    assert(
      api.getCampaignDate() === "2048-03-01" &&
        game.time.worldTime === before + 172800,
      "leap days and queued whole-day advances",
    );
    await install();
    assert(
      api.getCampaignDate() === "2048-03-01" && calls.journal === 0,
      "reload without accessing Journals",
    );
    await game.time.advance(86400);
    assert(
      document
        .getElementById("pneuma-crewtools-calendar")
        .querySelector(".pneuma-calendar-date")
        .getAttribute("aria-label")
        .includes("Mar 2, 2048"),
      "external clock changes update display",
    );
    assert(!hooks.has("updateJournalEntryPage"), "no Journal hooks");
  });
  await check("player permissions and failed clock writes", async () => {
    const before = game.time.worldTime;
    game.user = game.users[1];
    fire("updateUser");
    assert(
      document.querySelectorAll("#pneuma-crewtools-calendar button").length ===
        0,
      "read-only player display",
    );
    await rejects(() => api.setCampaignDate("2077-01-01"), "player set denied");
    await rejects(() => api.advanceCampaignDays(1), "player advance denied");
    game.user = game.users[0];
    fail.clock = true;
    await rejects(
      () => api.setCampaignDate("2077-01-01"),
      "clock failure surfaced",
    );
    assert(game.time.worldTime === before, "failed write doesn't change time");
    fail.clock = false;
  });
  await check("Foundry calendar configuration does not change the Unix epoch", async () => {
    await reset({ native: true });
    assert(api.getCampaignDate() === "1970-01-01" && !calls.advance && !calls.set, "initial clock unchanged");
    await api.setCampaignDate("2056-02-28");
    await game.time.advance(43200);
    const before = game.time.worldTime;
    await api.advanceCampaignDays(1);
    assert(game.time.worldTime === before + 86400 && api.getCampaignDate() === "2056-02-29", "leap day at noon");
    await game.time.advance(86400);
    assert(api.getCampaignDate() === "2056-03-01", "external advances follow the same clock");
  });
  await check("older worlds leave the clock alone until the GM sets the campaign date", async () => {
    const before = (2056 * 365 + 58) * 86400 + 43200;
    await reset({ time: before, native: true });
    assert(game.time.worldTime === before && !calls.set && !calls.advance, "no automatic migration");
    assert(api.getCampaignDate() === new Date(before * 1000).toISOString().slice(0, 10), "old clock uses 1970 too");
    const form = new api.CampaignCalendarForm();
    await form._updateObject(new Event("submit"), { year: "2056", month: "8", day: "8" });
    assert(api.getCampaignDate() === "2056-08-08" && calls.set === 1, "GM sets the date once");
    assert(game.time.worldTime === 2732918400, "matches Reborn Gregorian seconds");
    await install();
    assert(api.getCampaignDate() === "2056-08-08" && calls.set === 1, "reload preserves corrected clock");
  });
  await check("month picker selects dates without changing time until Set Date", async () => {
    const time = Date.UTC(2056, 0, 31) / 1000;
    await reset({ time, holidays: [{ date: "2056-02-14", text: "Night Market", icon: "fa-star" }] });
    const form = new api.CampaignCalendarForm();
    await form.render({ force: true });
    const field = selector => form.element.querySelector(selector);
    assert(field('[aria-current="date"]').dataset.day === "31", "current campaign date");
    field('[data-day="31"]').dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    assert(field('[aria-pressed="true"]').dataset.day === "1" && field('[name="month"]').value === "2", "arrow keys cross month boundaries");
    field('[data-day="1"]').dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
    field('[data-month-step="1"]').click();
    assert(field('[aria-pressed="true"]').dataset.day === "29" && !field('[data-day="30"]'), "clamps to leap February");
    assert(field(".has-holiday").title.includes("Night Market"), "holiday tooltip");
    field('[name="year"]').value = "2055";
    field('[name="year"]').dispatchEvent(new Event("change"));
    assert(!field('[data-day="29"]') && field('[name="day"]').value === "28", "non-leap February");
    field('[name="year"]').value = "2056";
    field('[name="month"]').value = "8";
    field('[name="month"]').dispatchEvent(new Event("change"));
    field('[data-day="8"]').click();
    assert(game.time.worldTime === time, "month navigation and day selection only preview");
    form.element.requestSubmit();
    await pendingSave;
    assert(api.getCampaignDate() === "2056-08-08", "Set Date uses selected cell");
    field('[data-day="22"]').click();
    field('[name="days"]').value = "3";
    field('[data-calendar-advance]').click();
    await new Promise(resolve => setTimeout(resolve, 0));
    assert(api.getCampaignDate() === "2056-08-11", "Advance Days remains independent");
    field('[name="days"]').value = "2";
    field('[name="days"]').dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await new Promise(resolve => setTimeout(resolve, 0));
    assert(api.getCampaignDate() === "2056-08-13", "Enter in Days advances the current date");
  });
  await check("date form retains controls and HUD opens the campaign week", async () => {
    await reset();
    const form = new api.CampaignCalendarForm();
    await form._updateObject(new Event("submit"), {
      year: "2077",
      month: "12",
      day: "31",
    });
    assert(api.getCampaignDate() === "2077-12-31", "forward era change");
    await form._updateObject(new Event("submit"), {
      year: "2045",
      month: "1",
      day: "1",
    });
    assert(api.getCampaignDate() === "2045-01-01", "backward era change");
    const before = game.time.worldTime;
    await form._updateObject(new Event("submit"), {
      year: "2045",
      month: "2",
      day: "30",
    });
    assert(game.time.worldTime === before, "invalid date rejected");
    await api.setCampaignDate("2078-01-01");
    const badge = document.getElementById("pneuma-crewtools-calendar");
    assert(
      badge.querySelector(".pneuma-calendar-month-day").textContent ===
        "Jan 1" &&
        badge.querySelector(".pneuma-calendar-year").textContent === "2078",
      "three-line date format",
    );
    assert(
      badge.querySelector(".pneuma-calendar-weekday").textContent ===
        "Saturday",
      "weekday follows campaign date in UTC",
    );
    assert(
      badge.parentElement.id === "ui-left-column-1" &&
        badge.nextElementSibling.id === "scene-controls",
      "clock docks above native scene controls on v13",
    );
    assert(
      badge.querySelector('.pneuma-calendar-date[role="button"][tabindex="0"]'),
      "the clock is keyboard accessible",
    );
    const unchanged = game.time.worldTime;
    badge.querySelector(".pneuma-calendar-date").click();
    assert(game.time.worldTime === unchanged, "opening the calendar does not change time");
  });
  const week = page.locator("#pneuma-crewtools-calendar-week");
  await week.locator("[aria-current=date]").waitFor();
  await week.locator('[aria-current="date"] [data-weather-period="day"]:not([data-weather-pending])').waitFor();
  await check("the six cards start yesterday and show both forecasts", () => {
    const calendar = document.querySelector("#pneuma-crewtools-calendar-week");
    const cards = [...calendar.querySelectorAll(".pneuma-week-day")];
    assert(cards.length === 6, "calendar covers six days");
    assert(cards[0].querySelector("time").dateTime === "2077-12-31", "first day is yesterday");
    assert(cards[0].querySelector(".pneuma-week-weekday").textContent === "Fri" && cards[0].textContent.includes("Yesterday"), "labels yesterday");
    assert(cards[5].querySelector("time").dateTime === "2078-01-05", "last day is four days ahead");
    assert(cards[1].getAttribute("aria-current") === "date" && cards[1].textContent.includes("Today"), "marks today");
    assert(calendar.querySelector(".pneuma-week-current-date").textContent === "Saturday, January 1, 2078", "current date in toolbar");
    assert(calendar.querySelectorAll("[data-calendar-edit-weather]").length === 1, "one weather editor button in the calendar");
    assert(calendar.querySelector("[data-calendar-manage]").nextElementSibling.matches("[data-calendar-edit-weather]"), "Edit Weather is beside Edit Date");
    assert(
      cards.every((card) => {
        const labels = [...card.querySelectorAll(".pneuma-week-weather-label")].map((cell) => cell.textContent.trim());
        const periods = [...card.querySelectorAll(".pneuma-week-weather-period")];
        return card.querySelector(".pneuma-week-day-heading + hr") &&
          labels.join() === "Day,Night" &&
          periods.map((period) => period.dataset.weatherPeriod).join() === "day,night" &&
          periods.every((period) => !period.hasAttribute("data-weather-pending") && !period.querySelector("button") && getComputedStyle(period).borderTopWidth === "0px");
      }),
      "every card shows Day and Night beneath a divider without period boxes",
    );
    assert(game.tables.length === 10 && game.folders.length === 1, "ten starter world tables created once despite date changes");
    assert(weather.savedForecasts()["2078-01-01"].day.temperature === 41, "day uses the rolled winter high");
    assert(weather.savedForecasts()["2078-01-01"].night.temperature === 29, "night uses the rolled winter low");
    const dayArt = calendar.querySelector('[data-weather-period="day"] .pneuma-week-weather-art');
    const nightArt = calendar.querySelector('[data-weather-period="night"] .pneuma-week-weather-art');
    assert(dayArt?.getAttribute("src").endsWith("/clear-day.png"), "clear day uses sun artwork");
    assert(nightArt?.getAttribute("src") === dayArt?.getAttribute("src"), "a held night condition keeps its RollTable art");
    calendar.querySelector("[data-calendar-manage]").click();
  });
  await page.waitForFunction(() => window.lastRenderedApp === "pneuma-crewtools-calendar-form");
  await page.evaluate(() => api.advanceCampaignDays(2));
  await page.waitForFunction(() =>
    document.querySelector("#pneuma-crewtools-calendar-week [aria-current=date] time")?.dateTime === "2078-01-03",
  );
  await check("GM edits more than one date in the weather editor", async () => {
    await weather.ensureForecasts([]);
    const date = "2078-01-03";
    const nextDate = "2078-01-04";
    const dayBefore = JSON.stringify(weather.savedForecasts()[date].day);
    document.querySelector("[data-calendar-edit-weather]").click();
    await new Promise(resolve => setTimeout(resolve, 0));
    const dialog = document.getElementById("weather-edit-dialog");
    assert(dialog.querySelectorAll(".pneuma-weather-day").length === 6, "one editor contains every displayed date");
    dialog.querySelector("[data-holiday-add]").click();
    dialog.querySelector('[name="text"]').value = "Festival";
    dialog.querySelector('[name="icon"]').value = "fa-gift";
    const select = dialog.querySelector(`[name="weather-${date}-night-condition"]`);
    assert(![...select.options].some((option) => /blackout/i.test(option.textContent)), "blackout is absent from the starter weather");
    select.value = [...select.options].find((option) => option.textContent === "Acid Rain").value;
    dialog.querySelector(`[name="weather-${date}-night-temperature"]`).value = "48";
    dialog.querySelector(`[name="weather-${nextDate}-day-temperature"]`).value = "62";
    dialog.querySelector("[data-holiday-add]").click();
    dialog.querySelector('[data-holiday-row]:last-child [name="text"]').value = "Duplicate";
    dialog.requestSubmit();
    await pendingSave;
    assert(!holidays.length && messages.at(-1).text.includes("already scheduled") && dialog.isConnected, "holiday validation leaves editor open");
    assert(weather.savedForecasts()[date].night.temperature !== 48, "invalid holiday prevents weather changes");
    dialog.querySelector("[data-holiday-row]:last-child [data-holiday-remove]").click();
    dialog.requestSubmit();
    await pendingSave;
    assert(holidays.length === 1 && holidays[0].text === "Festival" && holidays[0].icon === "fa-gift", "combined save includes holiday");
    await weather.ensureForecasts([]);
    const saved = weather.savedForecasts()[date];
    assert(JSON.stringify(saved.day) === dayBefore, "editing night leaves daytime alone");
    assert(saved.night.special && saved.night.temperature === 48, "rare weather and temperature are saved");
    assert(weather.savedForecasts()[nextDate].day.temperature === 62, "a second date saves in the same edit");
    const rareTable = game.tables.find((table) => table.getFlag("pneuma-crewtools", "calendarWeatherTable") === "rare");
    const squall = rareTable.results.find((result) => result.name === "Acid Rain");
    squall.img = "worlds/test/weather/caustic.png";
    assert(saved.night.image.endsWith("/extreme-rain.png"), "editing a result image leaves the saved forecast intact");
    document.querySelector("[data-calendar-edit-weather]").click();
    await new Promise(resolve => setTimeout(resolve, 0));
    const reopened = document.getElementById("weather-edit-dialog");
    assert(reopened.querySelector('[name="text"]').value === "Festival", "saved holidays reload");
    reopened.querySelector("[data-holiday-add] i").click();
    const added = reopened.querySelector("[data-holiday-row]:last-child");
    assert(reopened.querySelectorAll("[data-holiday-row]").length === 2, "Add Holiday appends one row beside the saved holiday");
    assert(added.querySelector('[name="date"]').value === date && document.activeElement === added.querySelector('[name="date"]'), "new holiday starts on the campaign date with focus");
    assert(!added.querySelector('[name="text"]').value && reopened.querySelector('[name="text"]').value === "Festival", "saved holiday is preserved");
    added.querySelector("[data-holiday-remove]").click();
    reopened.querySelector("[data-holiday-remove]").click();
    const currentCondition = reopened.querySelector(`[name="weather-${date}-night-condition"]`);
    currentCondition.value = [...currentCondition.options].find((option) => option.textContent === "Acid Rain").value;
    reopened.requestSubmit();
    await pendingSave;
    assert(!holidays.length, "combined save removes holiday");
    await weather.ensureForecasts([]);
    assert(weather.savedForecasts()[date].night.image === squall.img, "saving a period again picks up the replacement image");
    const starter = game.tables.find((table) => table.getFlag("pneuma-crewtools", "calendarWeatherTable") === "winter");
    const settings = new WeatherSettings();
    await settings.render({ force: true });
    const custom = { ...starter, id: "custom-winter", name: "Custom winter", results: [{ ...starter.results[0], name: "Snow flurries", img: "worlds/test/weather/snow.png" }] };
    const temperatures = game.tables.find((table) => table.getFlag("pneuma-crewtools", "calendarWeatherTable") === "winter-temperature");
    const customTemperatures = { ...temperatures, id: "custom-winter-temperature", name: "Custom winter temperature", results: [{ ...temperatures.results[0], description: "<p>High: 71 °F</p><p>Low: 55 °F</p>" }] };
    game.tables.push(custom, customTemperatures);
    await settings.render();
    settings.element.querySelector('[name="winter"]').value = custom.id;
    settings.element.querySelector('[name="winter-temperature"]').value = customTemperatures.id;
    settings.element.requestSubmit();
    await pendingSave;
    await weather.ensureForecasts(["2078-01-20"]);
    assert(weather.savedForecasts()["2078-01-20"].day.name === "Snow flurries", "a selected world table applies to new dates");
    assert(weather.savedForecasts()["2078-01-20"].day.image === "worlds/test/weather/snow.png", "forecast snapshots the custom result image");
    assert(weather.savedForecasts()["2078-01-20"].day.temperature === 71, "custom temperature table supplies the daytime high");
    assert(weather.savedForecasts()["2078-01-20"].night.temperature === 55, "custom temperature table supplies the nighttime low");
    assert(weather.savedForecasts()[date].night.name === "Acid Rain", "table changes preserve saved dates");
  });
  await week.locator('[aria-current="date"] [data-weather-period="night"][data-weather-special]').waitFor();
  await check("the GM edits holiday rows and saves them to the world setting", async () => {
    const settings = new HolidaySettings();
    await settings.render({ force: true });
    const form = settings.element;
    const save = form.querySelector('button[type="submit"]');
    const fill = () => {
      form.querySelector("[data-holiday-add]").click();
      const row = form.querySelector("[data-holiday-row]:last-child");
      row.querySelector('[name="date"]').value = "2078-01-03";
      row.querySelector('[name="icon"]').value = "fa-star";
      row.querySelector('[name="text"]').value = 'Founders Day <b>2078</b> & “Night City”';
      return row;
    };
    fill();
    const duplicate = fill();
    save.click();
    await pendingSave;
    assert(holidays.length === 0 && messages.at(-1).text.includes("already scheduled"), "rejects duplicate dates");
    duplicate.querySelector("[data-holiday-remove]").click();
    assert(form.querySelectorAll("[data-holiday-row]").length === 1, "removes only the selected row");
    save.click();
    await pendingSave;
    assert(!settings.rendered && holidays.length === 1, "saved the holiday and closed settings");
  });
  await week.locator("[aria-current=date] .pneuma-week-holiday .fa-star").waitFor({ state: "attached" });
  await check("a saved holiday refreshes the open calendar and displays literal text", () => {
    const label = document.querySelector("#pneuma-crewtools-calendar-week .pneuma-week-holiday span");
    assert(label.textContent === 'Founders Day <b>2078</b> & “Night City”', "the label is the saved text");
    assert(!label.querySelector("b"), "holiday text does not become markup");
  });
  await page.evaluate(async () => {
    await reset({ time: Date.UTC(2078, 0, 3) / 1000, holidays, forecasts: weather.savedForecasts(), player: true });
  });
  await page.locator(".pneuma-calendar-date").press("Enter");
  await week.locator("[aria-current=date]").waitFor();
  await check("player can open the calendar with the keyboard without changing time", () => {
    const calendar = document.querySelector("#pneuma-crewtools-calendar-week");
    assert(!calendar.querySelector("[data-calendar-manage]"), "no date controls for players");
    assert(!calendar.querySelector("[data-calendar-edit-weather]"), "no weather edit controls for players");
    const special = calendar.querySelector('[aria-current="date"] [data-weather-special]');
    assert(special.textContent.includes("48°F") && special.textContent.includes("Acid Rain"), "players see the saved weather");
    assert(special.querySelector(".pneuma-week-weather-condition").title.includes("downpour"), "special weather has hover text");
    assert(special.querySelector(".pneuma-week-weather-art")?.getAttribute("src") === "worlds/test/weather/caustic.png", "player sees the saved replacement image");
    assert(game.tables.length === 0, "opening the player calendar creates no tables");
    assert(calendar.querySelector("[aria-current=date] .pneuma-week-holiday .fa-star"), "players see the shared holiday");
    assert(calls.advance === 0 && calls.set === 0, "opening the calendar does not change the clock");
  });
  await page.evaluate(() => game.settings.set("pneuma-crewtools", "calendarWeatherTemperatureUnit", "C"));
  await week.locator('[aria-current="date"] [data-weather-special]').getByText("9°C", { exact: true }).waitFor();
  await check("Celsius refreshes the open calendar without rewriting the forecast", () => {
    assert(weather.savedForecasts()["2078-01-03"].night.temperature === 48, "the shared forecast is still in Fahrenheit");
  });
  await page.addStyleTag({
    content: fs.readFileSync(
      new URL("../src/styles/pneuma-crewtools.css", import.meta.url),
      "utf8",
    ),
  });
  await page.addStyleTag({ content: `
    html[data-pvt-base="pneuma-light"] .application > .window-content {
      background: #d3d3d3 !important;
      color: #171717 !important;
    }
  ` });
  await check("the campaign calendar retains its Hub surface and text under light window theming", () => {
    const calendar = document.querySelector("#pneuma-crewtools-calendar-week");
    const content = calendar.querySelector(".window-content");
    const base = document.documentElement.dataset.pvtBase;
    document.documentElement.dataset.pvtBase = "pneuma-light";
    try {
      assert(getComputedStyle(content).backgroundColor === "rgba(0, 0, 0, 0)", "the wrapper leaves the Hub frame visible");
      assert(getComputedStyle(content.querySelector(".pneuma-week-current-date")).color === "rgb(184, 239, 235)", "the heading retains its Hub text color");
    } finally {
      if (base === undefined) delete document.documentElement.dataset.pvtBase;
      else document.documentElement.dataset.pvtBase = base;
    }
  });
  await check("calendar cards fit across a wide window and wrap in a narrow one", () => {
    const calendar = document.querySelector("#pneuma-crewtools-calendar-week");
    const cards = [...calendar.querySelectorAll(".pneuma-week-day")];
    assert(calendar.getBoundingClientRect().width <= 750, "forecast opens at the compact width");
    assert(cards.every((card) => card.offsetTop === cards[0].offsetTop), "six cards fit across");
    assert(getComputedStyle(cards[1]).borderTopColor !== getComputedStyle(cards[0]).borderTopColor, "today uses the accent border");
    const period = cards[0].querySelector('[data-weather-period="day"]');
    const temperature = period.querySelector(".pneuma-week-weather-temperature").getBoundingClientRect();
    const label = period.querySelector(".pneuma-week-weather-label").getBoundingClientRect();
    assert(Math.abs(label.top + label.height / 2 - temperature.top - temperature.height / 2) < 2, "label and temperature share a row");
    assert(temperature.left >= label.right, "label and temperature do not overlap");
    const condition = period.querySelector(".pneuma-week-weather-condition");
    const savedText = condition.textContent;
    condition.textContent = "Ground-level chemical fog";
    assert(condition.scrollWidth <= condition.clientWidth && getComputedStyle(condition).whiteSpace === "normal", "long weather names can wrap");
    condition.textContent = savedText;
    calendar.style.width = "360px";
    assert(cards[5].offsetTop > cards[0].offsetTop, "cards wrap at narrow widths");
    assert(calendar.scrollWidth === calendar.clientWidth, "narrow cards fit without horizontal overflow");
  });
  await check("a popup theme can style cards, weather periods and accents independently of the HUD", () => {
    const calendar = document.querySelector(".pneuma-campaign-calendar");
    const hud = document.getElementById("pneuma-crewtools-calendar");
    const hudBorder = getComputedStyle(hud).borderLeftColor;
    calendar.style.setProperty("--pneuma-calendar-card-background", "#123456");
    calendar.style.setProperty("--pneuma-calendar-accent", "#2468ac");
    calendar.style.setProperty("--pneuma-calendar-weather-icon-size", "40px");
    const card = calendar.querySelector('.pneuma-week-day[data-calendar-date="2078-01-02"]');
    const today = calendar.querySelector('[aria-current="date"]');
    const night = card.querySelector('[data-weather-period="night"]');
    const nightArt = night.querySelector(".pneuma-week-weather-art");
    assert(getComputedStyle(card).backgroundColor === "rgb(18, 52, 86)", "theme overrides the card surface");
    assert(getComputedStyle(today).borderColor === "rgb(36, 104, 172)", "theme overrides today's accent");
    assert(getComputedStyle(nightArt).width === "40px", "theme controls weather illustration size");
    assert(getComputedStyle(hud).borderLeftColor === hudBorder, "popup overrides are scoped");
  });
  await week.getByRole("button", { name: "Close calendar" }).click();
  await week.waitFor({ state: "hidden" });
  await check("players can close the calendar and return focus to the HUD date", () => {
    assert(document.activeElement.classList.contains("pneuma-calendar-date"), "close restores HUD focus");
  });
  await page.evaluate(() => {
    const host = document.createElement("div");
    host.id = "calendar-test-interface";
    host.style.cssText = "position: fixed; inset: 0; display: flex; justify-content: flex-end; pointer-events: none";
    const sidebar = document.createElement("aside");
    sidebar.id = "calendar-test-right-sidebar";
    sidebar.style.cssText = "flex: 0 0 300px; pointer-events: auto";
    host.append(sidebar);
    document.body.append(host);
  });
  const sidebar = page.locator("#calendar-test-right-sidebar");
  const sidebarBefore = await sidebar.boundingBox();
  await page.locator(".pneuma-calendar-date").click();
  await week.waitFor();
  await check("opening the calendar keeps the right sidebar docked", () => {
    const popup = document.getElementById("pneuma-crewtools-calendar-week");
    assert(getComputedStyle(popup).position === "fixed", "calendar floats outside the interface layout");
    const header = popup.querySelector(".window-header");
    assert(header && getComputedStyle(header).display === "none", "native frame uses the compact calendar toolbar");
  });
  const sidebarAfter = await sidebar.boundingBox();
  if (!sidebarBefore || JSON.stringify(sidebarBefore) !== JSON.stringify(sidebarAfter))
    throw new Error("Opening the calendar moved the right sidebar.");
  await week.getByRole("button", { name: "Close calendar" }).click();
  await week.waitFor({ state: "hidden" });
  await page.evaluate(() => reset({ time: Date.UTC(2078, 0, 1) / 1000 }));
  await page.evaluate(() => {
    assert(
      getComputedStyle(document.getElementById("pneuma-crewtools-calendar"))
        .pointerEvents === "none",
      "badge ignores pointer input",
    );
  });
  await page.evaluate(() => {
    const badge = document
      .getElementById("pneuma-crewtools-calendar")
      .getBoundingClientRect();
    const controls = document
      .getElementById("scene-controls")
      .getBoundingClientRect();
    const nav = document
      .getElementById("scene-navigation")
      .getBoundingClientRect();
    const origin = document.getElementById("ui-left").getBoundingClientRect();
    assert(
      badge.x === origin.x &&
        badge.y === origin.y &&
        badge.width === 108 &&
        badge.height >= 62 &&
        controls.top === badge.bottom + 16 &&
        nav.left === badge.right + 16,
      "scene tools and navigation clear the clock using Foundry's column gap",
    );
  });
  await page.evaluate(() => {
    const configs = new Map();
    const values = new Map();
    const previousSettings = game.settings;
    game.settings = {
      register(namespace, key, config) {
        configs.set(key, config);
        values.set(key, config.default);
      },
      get(namespace, key) {
        return configs.has(key) ? values.get(key) : previousSettings.get(namespace, key);
      },
      async set(namespace, key, value) {
        if (!configs.has(key)) return previousSettings.set(namespace, key, value);
        values.set(key, value);
        configs.get(key).onChange(value);
      },
    };
    appearance.registerUiAppearance();
    appearance.applyUiAppearance();
    const badge = document.getElementById("pneuma-crewtools-calendar");
    assert(
      getComputedStyle(badge, "::before").content === "none",
      "no CITY DATE label",
    );
    assert(
      configs.get("calendarFontColor").scope === "user",
      "color is a user preference",
    );
    assert(
      getComputedStyle(badge).color === "rgb(184, 239, 235)",
      "default calendar color",
    );
    const form = document.createElement("form");
    form.innerHTML =
      '<input type="color" name="pneuma-crewtools.calendarFontColor" value="#b8efeb">';
    fire("renderSettingsConfig", {}, form);
    const picker = form.querySelector("input");
    assert(configs.get("calendarFontColor").type instanceof foundry.data.fields.ColorField, "settings register a native color field");
    picker.value = "#ff8844";
    game.settings.set(
      "pneuma-crewtools",
      "calendarFontColor",
      new FormData(form).get(picker.name),
    );
    assert(
      getComputedStyle(badge).color === "rgb(255, 136, 68)",
      "saved color updates without reload",
    );
    game.settings.set("pneuma-crewtools", "calendarFontColor", "invalid");
    assert(
      getComputedStyle(badge).color === "rgb(184, 239, 235)",
      "invalid stored color falls back to the default",
    );
  });
  console.log(
    "PASS appearance picker, live updates, defaults, and removed label",
  );

  const hudSource = ts.transpileModule(
    fs.readFileSync(new URL("../src/crew-hud.ts", import.meta.url), "utf8"),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    },
  ).outputText;
  await page.evaluate(async (source) => {
    game.actors = ["a", "b"].map((id) => ({
      id,
      type: "character",
      testUserPermission: (user) => id === user.id,
    }));
    game.actors.get = (id) => game.actors.find((actor) => actor.id === id);
    window.hudData = {
      payouts: 1,
      days: { a: 0, b: 3 },
      broken: false,
      hubOpened: 0,
      downtimeOpened: 0,
      balanceReads: 0,
    };
    const dependencies = {
      "./shortcut-display": {
        registerShortcutDisplay() {},
        showHudShortcuts: () => true,
      },
      "./window-controls": { openGMDashboard: () => hudData.hubOpened++ },
      "./player-settings": { addPlayerSettingsGear() {} },
      "./constants": { MODULE_ID: "pneuma-crewtools" },
      "./ui-refresh": window.crewRefresh,
      "./rent": { rentNeedsAttention: () => false },
      "./actor-policy": { excludedActorIds: () => new Set() },
      "./payout-inbox": {
        waitingPayoutCount: () => hudData.payouts,
        openPlayerHub: () => hudData.hubOpened++,
      },
      "./downtime-store": {
        getIndex: () => {
          hudData.balanceReads++;
          if (hudData.broken) throw Error("Invalid ledger");
          return { accounts: [{ actorId: "a" }, { actorId: "b" }] };
        },
      },
      "./downtime": { openDowntime: () => hudData.downtimeOpened++ },
      "./downtime-records": {
        storedDowntimeBalance: (id) => hudData.days[id] ?? 0,
      },
    };
    const exports = {};
    new Function("exports", "require", source)(
      exports,
      (id) => dependencies[id],
    );
    exports.registerCrewHud();
    await game.settings.set("pneuma-crewtools", "replaceMapControl", false);
    exports.readyCrewHud();
    window.hud = exports;
  }, hudSource);
  await check("HUD refreshes only for Crew Tools Journal changes", async () => {
    const before = hudData.balanceReads;
    for (const changes of [
      { "system.derivedStats.hp.value": 20 },
      { "system.wealth.value": 500 },
      { ownership: { b: 3 } },
      { type: "container" },
    ])
      fire("updateActor", game.actors[0], changes);
    for (const event of [
      "updateSetting",
      "updateUser",
      "deleteActor",
      "userConnected",
    ])
      fire(event, {});
    const ordinary = { getFlag: () => undefined };
    const journalEvents = [
      "createJournalEntry",
      "updateJournalEntry",
      "deleteJournalEntry",
    ];
    const pageEvents = [
      "createJournalEntryPage",
      "updateJournalEntryPage",
      "deleteJournalEntryPage",
    ];
    for (const event of [...journalEvents, ...pageEvents])
      fire(event, ordinary);
    await new Promise((resolve) => setTimeout(resolve, 100));
    assert(
      hudData.balanceReads === before,
      "unrelated changes cause no HUD balance reads",
    );
    for (const event of [...journalEvents, ...pageEvents]) {
      const count = hudData.balanceReads;
      const marker = journalEvents.includes(event) ? "recordKind" : "kind";
      fire(event, {
        getFlag: (ns, key) =>
          ns === "pneuma-crewtools" && key === marker ? "character" : undefined,
      });
      await new Promise((resolve) => setTimeout(resolve, 100));
      assert(
        hudData.balanceReads === count + 1,
        "module Journal event refreshes status",
      );
    }
  });
  await check(
    "HUD live status, ownership, unavailable state, and stable focus",
    async () => {
      const root = document.getElementById("pneuma-crewtools-calendar");
      const row = root.querySelector(".pneuma-crew-hud");
      const hub = row.querySelector('[data-hud-action="hub"]');

      assert(
        row.children.length === 1 &&
          row.querySelectorAll("button").length === 1,
        "one hub button",
      );
      assert(hub.classList.contains("has-attention"), "waiting indicators");
      assert(hub.title.includes("3 unspent crew"), "GM crew total");
      hub.focus();
      const time = game.time.worldTime;
      fire("updateWorldTime");
      assert(
        document.activeElement === hub &&
          root.firstElementChild.className === "pneuma-calendar-date",
        "clock update preserves focus and date placement",
      );
      hub.click();
      assert(
        hudData.hubOpened === 1 && game.time.worldTime === time,
        "correct shortcuts without clock changes",
      );
      hudData.payouts = 0;
      hudData.days.b = 0;
      fire("updateUser");
      fire("updateJournalEntryPage", {
        getFlag: (_ns, key) => (key === "kind" ? "actorLedger" : undefined),
      });
      await new Promise((resolve) => setTimeout(resolve, 100));
      assert(
        !hub.classList.contains("has-attention"),
        "indicators clear after acknowledgment and spending",
      );
      game.user = game.users[1];
      hudData.days.a = 9;
      fire("updateJournalEntryPage", {
        getFlag: (_ns, key) => (key === "kind" ? "actorLedger" : undefined),
      });
      await new Promise((resolve) => setTimeout(resolve, 100));
      assert(
        hub.title.includes("0 unspent downtime"),
        "player does not see another account's balance",
      );
      hudData.broken = true;
      fire("updateJournalEntryPage", {
        getFlag: (_ns, key) => (key === "kind" ? "actorLedger" : undefined),
      });
      await new Promise((resolve) => setTimeout(resolve, 100));
      assert(
        hub.title.includes("unavailable") &&
          !hub.classList.contains("has-attention"),
        "bad ledger is not shown as zero",
      );
      hudData.broken = false;
      hudData.payouts = 1;
      hudData.days.b = 3;
      fire("updateJournalEntryPage", {
        getFlag: (_ns, key) => (key === "kind" ? "actorLedger" : undefined),
      });
      await new Promise((resolve) => setTimeout(resolve, 100));
      const weekdayLine = root
        .querySelector(".pneuma-calendar-weekday")
        .getBoundingClientRect();
      const dayLine = root
        .querySelector(".pneuma-calendar-month-day")
        .getBoundingClientRect();
      const yearLine = root
        .querySelector(".pneuma-calendar-year")
        .getBoundingClientRect();
      const icon = hub.getBoundingClientRect();
      assert(
        dayLine.top >= weekdayLine.bottom &&
          yearLine.top >= dayLine.bottom &&
          icon.left >= dayLine.right &&
          icon.height === 32,
        "date stacked to the left of the native-sized hub button",
      );
      const rect = root.getBoundingClientRect();
      const controls = document
        .getElementById("scene-controls")
        .getBoundingClientRect();
      const origin = document.getElementById("ui-left").getBoundingClientRect();
      assert(
        rect.width === 108 &&
          rect.height >= 62 &&
          rect.x === origin.x &&
          rect.y === origin.y &&
          controls.top === rect.bottom + 16,
        "compact dock and spacing",
      );
      assert(
        getComputedStyle(hub).pointerEvents === "auto",
        "buttons accept mouse input",
      );
      assert(
        getComputedStyle(hub).color === "rgb(255, 195, 106)",
        "amber attention color",
      );
    },
  );
  await page.locator('[data-hud-action="hub"]').click();
  await page.evaluate(() => {
    assert(
      hudData.hubOpened === 2,
      "real pointer clicks reach buttons through passive frame",
    );
  });
  console.log("PASS HUD pointer interaction");

  await page.evaluate(async () => {
    game.time.worldTime = Date.parse("2026-09-30T00:00:00Z") / 1000;
    fire("updateWorldTime");
    const root = document.getElementById("pneuma-crewtools-calendar");
    const weekday = root.querySelector(".pneuma-calendar-weekday");
    const monthDay = root.querySelector(".pneuma-calendar-month-day");
    const year = root.querySelector(".pneuma-calendar-year");
    assert(
      weekday.textContent === "Wednesday" &&
        monthDay.textContent === "Sep 30" &&
        year.textContent === "2026",
      "full weekday and abbreviated month",
    );
    assert(
      parseFloat(getComputedStyle(weekday).fontSize) <
        parseFloat(getComputedStyle(monthDay).fontSize) &&
        parseFloat(getComputedStyle(year).fontSize) <
          parseFloat(getComputedStyle(monthDay).fontSize),
      "weekday and year are smaller",
    );
    assert(root.scrollWidth <= root.clientWidth, "date stays inside HUD");
  });
  if (process.env.CALENDAR_SCREENSHOT)
    await page
      .locator("#pneuma-crewtools-calendar")
      .screenshot({ path: process.env.CALENDAR_SCREENSHOT });
  await page.addStyleTag({ content: `
    .application .window-content button { background: #ccc; color: #222; }
    .application .window-content button[aria-pressed="true"] { background: #594d42; color: white; }
  ` });
  await check("Edit Campaign Date uses the Window theme throughout", async () => {
    await reset({ time: Date.UTC(2045, 4, 10) / 1000, holidays: [{ date: "2045-05-15", text: "Night Market", icon: "fa-star" }] });
    document.documentElement.dataset.pvtBase = "pneuma-light";
    const form = new api.CampaignCalendarForm();
    await form.render({ force: true });
    const field = selector => form.element.querySelector(selector);
    const style = selector => getComputedStyle(field(selector));
    const ink = style(".window-content").color;
    assert(style(".calendar-month-grid").backgroundColor === "rgba(0, 0, 0, 0)", "window surface shows through the grid");
    assert(style(".calendar-month-grid span").color === ink, "weekdays use window text");
    for (const legend of form.element.querySelectorAll("legend")) {
      assert(getComputedStyle(legend).color === ink, "section headings use window text");
    }
    const day = style('[data-day="1"]');
    const arrow = style("[data-month-step]");
    assert(day.backgroundColor === arrow.backgroundColor && day.color === arrow.color, "days match navigation buttons");
    field(".has-holiday").click();
    const selected = style(".has-holiday");
    assert(selected.backgroundColor === "rgb(89, 77, 66)", "selected day uses window button highlight");
    assert(getComputedStyle(field(".has-holiday"), "::after").backgroundColor === selected.color, "holiday marker follows button text");
    const current = style('[aria-current="date"]');
    assert(current.outlineStyle === "solid" && current.outlineColor === current.color, "campaign date stays marked");
  });
  console.log(
    "Calendar browser integration checks passed (mock Foundry services, real DOM).",
  );
} finally {
  await browser.close();
}
