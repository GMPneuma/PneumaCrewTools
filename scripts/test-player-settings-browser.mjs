import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";
const { chromium } = await import(
  process.env.PNEUMA_PLAYWRIGHT_MODULE ?? "playwright"
);

const sources = Object.fromEntries(
  ["constants", "foundry-form", "player-settings"].map((name) => [
    name,
    ts.transpileModule(fs.readFileSync(`src/${name}.ts`, "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText,
  ]),
);
const template = fs.readFileSync(
  "static/templates/player-settings.hbs",
  "utf8",
);
const browser = await chromium.launch({ channel: "msedge", headless: true });
try {
  const page = await browser.newPage();
  await page.setContent(
    '<div id="pneuma-crewtools-calendar"><span>February 6, 2078</span></div>',
  );
  await page.addStyleTag({ path: "src/styles/pneuma-crewtools.css" });
  // Exercise the native layout contract with a direct-child selector.
  await page.addStyleTag({
    content: `
      .standard-form > .form-group {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 0.5rem;
      }
      .standard-form > .form-group > label { flex: 1; }
      .standard-form > .form-group > .form-fields {
        flex: 1;
        display: flex;
        justify-content: flex-end;
      }
      .standard-form > .form-group > .hint { flex: 1 0 100%; }
    `,
  });
  await page.addScriptTag({
    path: "node_modules/handlebars/dist/handlebars.min.js",
  });
  await page.evaluate(
    ({ sources, template }) => {
      const id = "pneuma-combattools";
      const key = id + ".hud";
      const instances = new Map();
      const modules = {};
      const updates = [];
      window.updates = updates;
      class ApplicationV2 {
        constructor(options) {
          this.options = options;
        }
        async _prepareContext() {
          return {};
        }
        _attachPartListeners() {}
        async render() {
          const context = await this._prepareContext({});
          const form = document.createElement("form");
          form.id = this.options.id;
          form.className = "application pneuma-crewtools";
          form.innerHTML = Handlebars.compile(template)(context);
          this.element = form;
          instances.set(form.id, this);
          this._attachPartListeners("content", form.firstElementChild, {});
          form.addEventListener("submit", (event) => {
            event.preventDefault();
            const handler =
              modules["foundry-form"].CrewToolsForm.DEFAULT_OPTIONS.form
                .handler;
            void handler.call(this, event, form, {
              object: Object.fromEntries(new FormData(form)),
            });
          });
          document.body.append(form);
          return this;
        }
      }
      class StringField {
        toFormGroup({ label, hint }, { name, value }) {
          const row = document.createElement("div");
          row.className = "form-group";
          const labelElement = document.createElement("label");
          labelElement.textContent = label;
          labelElement.htmlFor = name;
          const fields = document.createElement("div");
          fields.className = "form-fields";
          const input = document.createElement("input");
          input.id = name;
          input.name = name;
          input.value = value;
          fields.append(input);
          row.append(labelElement, fields);
          if (hint) {
            const hintElement = document.createElement("p");
            hintElement.className = "hint";
            hintElement.textContent = hint;
            row.append(hintElement);
          }
          return row;
        }
      }
      class BooleanField extends StringField {
        toFormGroup(group, input) {
          const row = super.toFormGroup(group, input);
          const checkbox = row.querySelector("input");
          checkbox.type = "checkbox";
          checkbox.checked = input.value;
          return row;
        }
      }
      class ContextMenu {
        constructor(root, selector, entries, options) {
          this.options = options;
          root.addEventListener(options.eventName, (event) => {
            if (!event.target.closest(selector)) return;
            this.menu = document.createElement("nav");
            this.menu.id = "context-menu";
            for (const entry of entries) {
              if (entry.condition && !entry.condition()) continue;
              const button = document.createElement("button");
              button.textContent = entry.name;
              button.onclick = () => {
                entry.callback();
                this.close();
              };
              this.menu.append(button);
            }
            document.body.append(this.menu);
            options.onOpen();
          });
        }
        close() {
          this.menu?.remove();
          this.options.onClose();
        }
      }
      window.foundry = {
        applications: {
          instances,
          api: { ApplicationV2, HandlebarsApplicationMixin: (base) => base },
          ux: { ContextMenu },
        },
        data: { fields: { StringField, BooleanField } },
      };
      window.game = {
        user: { isGM: false, getFlag: (scope, key) => scope === id && key === "playerTutorialComplete" && window.completed },
        i18n: { localize: (label) => label },
        modules: new Map([
          [id, { id, title: "Pneuma's Combat Tools", active: true }],
          ["pneuma-visualtools", {id:"pneuma-visualtools", title:"Visual Tools", active:true}],
        ]),
        settings: {
          settings: new Map([
            [
              key,
              {
                namespace: id,
                scope: "user",
                config: true,
                type: String,
                name: "HUD style",
              },
            ],
            [
              id + ".hide",
              {
                namespace: id,
                scope: "user",
                config: true,
                type: Boolean,
                name: "Hide HUD",
                hint: "Hide the HUD on this device.",
              },
            ],
            [
              id + ".private",
              {
                namespace: id,
                scope: "world",
                config: true,
                type: String,
                name: "GM setting",
              },
            ],
          ]),
          menus: new Map([[id + ".playerTutorial", {
            namespace: id, name: "Player Tutorial", label: "Learn Combat", restricted: false,
            type: class { render() { document.body.dataset.tutorialOpened = "true"; } }
          }], ["pneuma-visualtools.quickStyles", {
            namespace: "pneuma-visualtools", name: "Quick Styles", restricted: false,
            type: class { render() { document.body.dataset.stylesOpened = "true"; } }
          }]]),
          get: (_module, key) => (key === "hide" ? false : "default"),
          set: async (...args) => updates.push(args),
        },
      };
      for (const [name, code] of Object.entries(sources)) {
        const exports = {};
        new Function("exports", "require", code)(
          exports,
          (request) => modules[request.slice(2)],
        );
        modules[name] = exports;
      }
      const root = document.getElementById("pneuma-crewtools-calendar");
      modules["player-settings"].addPlayerSettingsGear(root);
      modules["player-settings"].addPlayerSettingsGear(root);
    },
    { sources, template },
  );

  const gear = page.getByRole("button", { name: "User Settings" });
  assert.equal(await gear.count(), 1);
  const shortcut = page.locator("#context-menu").getByRole("button", {name:"Learn Combat"});
  await page.evaluate(() => { game.user.isGM = true; });
  await gear.click();
  assert.equal(await shortcut.count(), 0);
  await gear.press("Escape");
  await page.evaluate(() => { game.user.isGM = false; });
  await gear.click();
  assert.equal(await page.locator("#context-menu button").first().textContent(), "Learn Combat");
  await shortcut.click();
  assert.equal(await page.locator("body").getAttribute("data-tutorial-opened"), "true");
  await gear.click();
  assert.equal(await shortcut.count(), 1);
  await gear.press("Escape");
  await page.evaluate(() => { window.completed = true; });
  await gear.click();
  assert.equal(await shortcut.count(), 0);
  assert.equal(await gear.getAttribute("aria-expanded"), "true");
  await gear.press("Escape");
  assert.equal(await gear.getAttribute("aria-expanded"), "false");
  await gear.click();
  await page.getByRole("button", {name:"Quick Styles", exact:true}).click();
  assert.equal(await page.locator("body").getAttribute("data-styles-opened"), "true");
  await gear.click();
  await page.getByRole("button", { name: "Combat Tools" }).click();
  const hideHud = page.getByRole("checkbox", { name: "Hide HUD" });
  const layout = await hideHud.evaluate((input) => {
    const row = input.closest(".form-group");
    const label = row.querySelector("label").getBoundingClientRect();
    const field = input.getBoundingClientRect();
    return {
      sameRow: label.top < field.bottom && field.top < label.bottom,
      fieldOnRight: field.left >= label.right,
      standardFormParent: row.parentElement.classList.contains("standard-form"),
      hint: row.querySelector(".hint").textContent,
    };
  });
  assert.deepEqual(layout, {
    sameRow: true,
    fieldOnRight: true,
    standardFormParent: true,
    hint: "Hide the HUD on this device.",
  });
  await page.getByLabel("HUD style").fill("compact");
  assert.equal(await page.getByLabel("GM setting").count(), 0);
  assert.equal(await page.locator("form form").count(), 0);
  await page.getByRole("button", { name: "Save Changes" }).click();
  assert.deepEqual(await page.evaluate(() => updates), [
    ["pneuma-combattools", "hud", "compact"],
  ]);
  console.log(
    "PASS Player Settings gear, AppV2 form binding, and player-only save.",
  );
} finally {
  await browser.close();
}
