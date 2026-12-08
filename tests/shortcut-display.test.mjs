import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";
function fixture() {
  let mode = "both",
    early = false,
    config,
    initialized = 0,
    removed = 0,
    pending = false;
  const hooks = new Map(),
    cache = new Map();
  const game = {
    user: { isGM: false },
    settings: {
      get() {
        if (early) throw Error("unregistered");
        return mode;
      },
      register(_ns, _key, value) {
        config = value;
      },
    },
  };
  const deps = {
    constants: { MODULE_ID: "pneuma-crewtools" },
    "gm-dashboard": { openDashboard() {} },
    "payout-window": { PayoutWindow: class {} },
    "payout-inbox": {
      hasInboxItemsForCurrentUser: () => pending,
      openPlayerHub() {},
      waitingPayoutCount: () => {
        throw Error("hidden HUD read status");
      },
    },
    rent: { rentNeedsAttention: () => false },
    "ui-refresh": { coalesceRefresh: (fn) => fn, isCrewPage: () => true },
    "actor-policy": {},
    "downtime-store": {},
    "downtime-records": {},
    "player-settings": { addPlayerSettingsGear() {} },
  };
  function load(name) {
    if (deps[name]) return deps[name];
    if (cache.has(name)) return cache.get(name);
    const exports = {};
    cache.set(name, exports);
    vm.runInNewContext(
      ts.transpileModule(fs.readFileSync(`src/${name}.ts`, "utf8"), {
        compilerOptions: {
          module: ts.ModuleKind.CommonJS,
          target: ts.ScriptTarget.ES2022,
        },
      }).outputText,
      {
        exports,
        require: (key) => load(key.slice(2)),
        game,
        Hooks: { on: (name, fn) => hooks.set(name, fn) },
        ui: {
          controls: {
            controls: {
              tokens: {
                tools: { "pneuma-crewtools-inbox": { visible: true } },
              },
            },
            render() {
              initialized++;
            },
          },
        },
        ResizeObserver: class {
          observe() {}
        },
        document: {
          body: { style: { setProperty() {}, getPropertyValue() { return ""; } } },
          getElementById: (id) =>
            id === "controls"
              ? null
              : {
                  getBoundingClientRect: () => ({
                    left: 0,
                    right: 124,
                    bottom: 70,
                  }),
                  querySelector: () => ({
                    remove() {
                      removed++;
                    },
                  }),
                },
        },
      },
    );
    return exports;
  }
  return {
    game,
    hooks,
    load,
    setMode: (value) => {
      mode = value;
    },
    early: (value) => {
      early = value;
    },
    setPending: (value) => { pending = value; },
    config: () => config,
    initialized: () => initialized,
    removed: () => removed,
  };
}
test("Shortcut preference is user-scoped, defaults safely before init, and refreshes both surfaces", () => {
  const f = fixture(),
    api = f.load("shortcut-display");
  f.early(true);
  assert.equal(api.shortcutDisplay(), "both");
  f.early(false);
  let refreshes = 0;
  api.registerShortcutDisplay(() => refreshes++);
  assert.equal(f.config().scope, "user");
  assert.equal(f.config().default, "both");
  for (const [mode, hud, token] of [
    ["both", true, true],
    ["hud", true, false],
    ["token", false, true],
  ]) {
    f.setMode(mode);
    f.config().onChange();
    assert.equal(api.showHudShortcuts(), hud);
    assert.equal(api.showTokenShortcuts(), token);
  }
  assert.equal(refreshes, 3);
  assert.equal(f.initialized(), 3);
});
test("Token shortcut switching preserves native tools and GM permissions without duplicate entries", () => {
  const f = fixture();
  f.load("window-controls").registerPayoutWindowControl();
  const native = { name: "select" };
  const tools = { select: native };
  const controls = { tokens: { name: "tokens", tools } };
  const rebuild = f.hooks.get("getSceneControlButtons");
  rebuild(controls);
  assert.equal(Object.keys(tools).length, 2);
  const order = tools["pneuma-crewtools-inbox"].order;
  assert.match(tools["pneuma-crewtools-inbox"].icon, /pneuma-crewtools-player-hub-icon/);
  assert.doesNotMatch(tools["pneuma-crewtools-inbox"].icon, /pneuma-crewtools-inbox-pending/);
  f.setPending(true);
  rebuild(controls);
  assert.match(tools["pneuma-crewtools-inbox"].icon, /pneuma-crewtools-inbox-pending/);
  assert.equal(Object.keys(tools).length, 2);
  assert.equal(tools["pneuma-crewtools-inbox"].order, order);
  f.setMode("hud");
  rebuild(controls);
  assert.equal(tools.select, native);
  assert.equal(tools["pneuma-crewtools-inbox"].visible, false);
  f.setMode("token");
  f.game.user.isGM = true;
  rebuild(controls);
  assert.equal(Object.keys(tools).length, 3);
  assert.match(tools["pneuma-crewtools"].icon, /pneuma-crewtools-gm-dashboard-icon/);
  assert.equal(tools["pneuma-crewtools-inbox"].visible, true);
  f.game.user.isGM = false;
  rebuild(controls);
  assert.equal(Object.keys(tools).length, 2);
});
test("Token-only mode removes HUD shortcuts without reading status or removing the calendar", () => {
  const f = fixture();
  f.setMode("token");
  f.load("crew-hud").readyCrewHud();
  assert.equal(f.removed(), 1);
});
