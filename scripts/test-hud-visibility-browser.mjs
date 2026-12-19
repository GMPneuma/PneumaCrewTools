import fs from "node:fs";
import assert from "node:assert/strict";
import ts from "typescript";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const source = ts.transpileModule(fs.readFileSync("src/calendar.ts", "utf8"), {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
  },
}).outputText;
const browser = await chromium.launch({ channel: "msedge", headless: true });
try {
  const mapPage = await browser.newPage();
  await mapPage.setContent(
    `<style>
      @layer layouts {
        #ui-left { display: flex; gap: 16px; padding: 16px; transform-origin: top left; }
      }
      #ui-left-column-1 { display: flex; flex-direction: column; flex: none; width: 72px; gap: 16px; }
      #ui-left-column-2 { flex: 0 0 200px; }
      #ui-left-column-2, #scene-navigation { opacity: 0.45; transition: opacity 1s; }
      #ui-left-column-2:hover, #scene-navigation:hover { opacity: 1; }
      #scene-navigation { display: flex; flex-direction: column; gap: 8px; }
      #scene-navigation-active { flex: none; margin: 0; padding: 0; }
      #scene-navigation .scene { flex: none; height: 32px; }
      #scene-navigation-inactive { flex: 1; height: 0; flex-wrap: wrap; margin: 0; display: flex; gap: 8px; flex-direction: column; padding: 0; list-style: none; visibility: hidden; }
      #scene-navigation.expanded #scene-navigation-inactive { visibility: visible; }
      #scene-navigation-inactive .scene { position: relative; }
      #context-menu { position: absolute; z-index: 1; top: 100%; }
    </style>
    <div id="ui-left">
      <div id="ui-left-column-1">
        <div id="pneuma-crewtools-calendar" class="pneuma-calendar--docked"></div>
        <button id="logo">Foundry</button>
        <div id="scene-controls">
          <button>Layer</button><button>Tool</button>
        </div>
      </div>
      <div id="ui-left-column-2">
        <nav id="scene-navigation">
          <button id="scene-navigation-expand">Toggle</button>
          <menu id="scene-navigation-active"><li class="scene">Active scene</li></menu>
          <ol id="scene-navigation-inactive" class="scene-navigation-menu">
            <li class="scene active"><a class="scene-name">Scene</a></li>
            <li class="scene view"><a class="scene-name">Second</a></li>
          </ol>
        </nav>
      </div>
    </div>`,
  );
  await mapPage.addStyleTag({ path: "dist/styles/pneuma-crewtools.css" });
  const crewSource = ts.transpileModule(
    fs.readFileSync("src/crew-hud.ts", "utf8"),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    },
  ).outputText;
  const shortcutsSource = ts.transpileModule(fs.readFileSync("src/hud-shortcuts.ts", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  await mapPage.evaluate(({ crewSource, shortcutsSource }) => {
    const api = {};
    const shortcuts = {};
    const layoutHooks = {};
    const hooks = { on(event, callback) { layoutHooks[event] = callback; } };
    window.redrawSceneNavigation = () => layoutHooks.renderSceneNavigation();
    new Function("exports", "Hooks", shortcutsSource)(shortcuts, hooks);
    shortcuts.registerHudPopupLayout();
    const deps = {
      "./hud-shortcuts": shortcuts,
      "./shortcut-display": {
        showHudShortcuts: () => true,
        registerShortcutDisplay() {},
      },
      "./ui-refresh": { coalesceRefresh: (fn) => fn },
      "./player-settings": { addPlayerSettingsGear() {} },
      "./rent": { rentNeedsAttention: () => false },
      "./payout-inbox": { waitingPayoutCount: () => 0 },
    };
    new Function("exports", "require", "game", "ui", "Hooks", crewSource)(
      api,
      (name) => deps[name] ?? {},
      {
        user: {},
        settings: {
          register(_module, key, config) {
            this[key] = config.default;
            window.setMapSetting = (key, value) => {
              this[key] = value;
              api.refreshCrewHud();
            };
          },
          get(_module, key) {
            return this[key];
          },
        },
      },
      {
        nav: {
          get expanded() {
            return document.querySelector("#scene-navigation").classList.contains("expanded");
          },
          toggleExpanded(expanded) {
            document.querySelector("#scene-navigation").classList.toggle("expanded", expanded);
          },
        },
      },
      { on() {} },
    );
    document.querySelector("#scene-navigation-expand").addEventListener("click", () => {
      document.querySelector("#scene-navigation").classList.toggle("expanded");
    });
    api.registerCrewHud();
    api.readyCrewHud();
  }, { crewSource, shortcutsSource });
  const maps = mapPage.getByRole("button", { name: "Scene navigation" });
  const nav = mapPage.locator("#scene-navigation");
  const list = mapPage.locator("#scene-navigation-inactive");
  const expand = mapPage.locator("#scene-navigation-expand");
  const hud = mapPage.locator("#pneuma-crewtools-calendar");
  const dock = mapPage.locator("#ui-left");
  const controls = mapPage.locator("#scene-controls");
  const logo = mapPage.locator("#logo");
  assert.equal(await nav.isVisible(), false);
  assert.equal(await expand.isVisible(), false);
  assert.equal(await logo.isVisible(), false);
  assert.equal(await dock.evaluate(el => getComputedStyle(el).padding), "16px");
  const hub = await mapPage.locator('[data-hud-action="hub"]').boundingBox();
  const map = await maps.boundingBox();
  assert.ok(map.y >= hub.y + hub.height && map.x === hub.x);

  async function checkPopupPlacement() {
    const hudBounds = await hud.boundingBox();
    const popup = await nav.boundingBox();
    const controlsRight = await controls.locator("button").evaluateAll(buttons =>
      Math.max(...buttons.map(button => button.getBoundingClientRect().right)));
    assert.ok(Math.abs(popup.x - Math.max(hudBounds.x, controlsRight + 8)) < 1);
    assert.ok(Math.abs(popup.y - (hudBounds.y + hudBounds.height + 8)) < 1);
  }

  await maps.evaluate(el => el.click());
  assert.ok(await list.isVisible());
  assert.equal(await maps.getAttribute("aria-expanded"), "true");
  assert.equal(await expand.isVisible(), false);
  assert.equal(await list.evaluate(el => getComputedStyle(el).flexDirection), "column");
  assert.equal(await nav.evaluate(el => getComputedStyle(el).opacity), "0.45");
  const entries = await nav.locator(".scene").evaluateAll(nodes => nodes.map(node => {
    const {left, top} = node.getBoundingClientRect();
    return {left, top};
  }));
  assert.equal(entries.length, 3);
  assert.ok(entries.every((entry, i) => !i || (entry.left === entries[0].left && entry.top > entries[i - 1].top)),
    "active and inactive scenes stack vertically while viewport space is available");
  await checkPopupPlacement();

  await mapPage.evaluate(() => {
    const original = document.querySelector("#scene-navigation");
    const replacement = original.cloneNode(true);
    replacement.removeAttribute("style");
    replacement.querySelector(".scene-name").textContent = "New Scene";
    replacement.querySelector(".scene-navigation-menu").style.flexDirection = "row";
    original.replaceWith(replacement);
    window.redrawSceneNavigation();
    return new Promise(resolve => requestAnimationFrame(() => resolve()));
  });
  assert.ok(await list.isVisible());
  assert.equal(await expand.isVisible(), false);
  assert.equal(await list.evaluate(el => getComputedStyle(el).flexDirection), "row", "the redrawn native menu controls its own orientation");
  await checkPopupPlacement();

  await mapPage.evaluate(() => document.dispatchEvent(new Event("pneumaCrewNetrunnerOpened")));
  assert.equal(await maps.getAttribute("aria-expanded"), "false");
  assert.equal(await nav.isVisible(), false);
  await maps.evaluate(el => el.click());
  await maps.press("Escape");
  assert.equal(await nav.isVisible(), false);
  await mapPage.evaluate(() => window.setMapSetting("replaceMapControl", false));
  assert.equal(await maps.count(), 0);
  assert.ok(await expand.isVisible(), "Foundry's control returns when the replacement is off");
  assert.equal(await nav.evaluate(el => getComputedStyle(el).position), "static");
  await hud.evaluate(el => el.remove());
  assert.ok(await logo.isVisible());
  await mapPage.close();
  for (const initiallyHidden of [false, true]) {
    const page = await browser.newPage();
    await page.setContent(
      '<div id="ui-top"><a id="logo" data-original="yes">Foundry</a><span id="native-neighbor">Native controls</span></div>',
    );
    const result = await page.evaluate(
      ({ source, initiallyHidden }) => {
        let hidden = initiallyHidden,
          setting,
          clicks = 0,
          refreshes = 0;
        const original = document.getElementById("logo");
        original.addEventListener("click", () => clicks++);
        const hooks = {};
        const game = {
          time: { worldTime: 0 },
          settings: {
            get: () => hidden,
            register: (ns, key, value) => (setting = value),
          },
        };
        const deps = {
          "./hud-shortcuts": { refreshHudShortcuts() {} },
          "./constants": { MODULE_ID: "pneuma-crewtools" },
          "./action-coordinator": { isPrimaryGM: () => false },
          "./foundry-form": { CrewToolsForm: class {} },
          "./calendar-holidays": { registerCalendarHolidays() {} },
          "./calendar-weather": { registerWeather() {} },
          "./calendar-weather-settings": { registerCalendarWeatherMenu() {} },
          "./calendar-date": {
            getCampaignDate: () => "2045-01-01",
            parseDate: (v) => new Date(v + "T00:00:00Z"),
          },
        };
        const exports = {};
        new Function("exports", "require", "game", "Hooks", "foundry", source)(
          exports,
          (p) => deps[p],
          game,
          { on: (key, fn) => (hooks[key] = fn) },
          { applications: { api: { ApplicationV2: class {}, HandlebarsApplicationMixin: (base) => base } } },
        );
        exports.registerCampaignCalendar(() => refreshes++);
        exports.readyCampaignCalendar();
        if (
          !!document.getElementById("pneuma-crewtools-calendar") ===
          initiallyHidden
        )
          throw Error("Wrong initial visibility");
        for (let i = 0; i < 3; i++) {
          hidden = true;
          setting.onChange();
          hooks.updateWorldTime();
          if (
            document.getElementById("pneuma-crewtools-calendar") ||
            document.getElementById("logo") !== original
          )
            throw Error("Native logo not restored");
          original.click();
          if (original.nextElementSibling.id !== "native-neighbor")
            throw Error("Native placement changed");
          hidden = false;
          setting.onChange();
          if (
            document.querySelectorAll("#pneuma-crewtools-calendar").length !==
              1 ||
            document.getElementById("logo")
          )
            throw Error("HUD not restored cleanly");
        }
        return {
          scope: setting.scope,
          defaultValue: setting.default,
          clicks,
          refreshes,
        };
      },
      { source, initiallyHidden },
    );
    assert.deepEqual(result, {
      scope: "user",
      defaultValue: false,
      clicks: 3,
      refreshes: 6,
    });
    await page.close();
  }
  console.log(
    "HUD visibility: user setting, initial hidden state, repeated toggles, original logo identity/handlers/position and hidden clock refreshes pass.",
  );
} finally {
  await browser.close();
}
