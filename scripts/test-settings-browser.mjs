import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";
const { chromium } = await import(
  process.env.PNEUMA_PLAYWRIGHT_MODULE ?? "playwright"
);

const code = ts.transpileModule(
  fs.readFileSync("src/settings-layout.ts", "utf8"),
  {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  },
).outputText;
const browser = await chromium.launch({ channel: "msedge", headless: true });
try {
  const page = await browser.newPage();
  await page.addStyleTag({ path: "src/styles/pneuma-crewtools.css" });
  const result = await page.evaluate(async (code) => {
    const exports = {};
    const moduleId = "pneuma-crewtools";
    window.game = { user: { isGM: false } };
    new Function("exports", "require", code)(exports, () => ({
      MODULE_ID: moduleId,
      DISCORD_MARKDOWN_ENABLED_SETTING: "discordMarkdownEnabled",
    }));
    document.body.innerHTML = `
      <form><section id="crew" data-category="${moduleId}">
        <div class="form-group" id="armor"><label>Armor repair</label><button data-action="openSubmenu" data-key="${moduleId}.armorRepair"></button></div>
        <div class="form-group" id="calendar"><label>Calendar font</label><input name="${moduleId}.calendarFontColor"></div>
        <div class="form-group" id="hud"><label>Hide HUD</label><input name="${moduleId}.hideCrewHud"></div>
        <div class="form-group" id="discord"><label>Discord</label><input name="${moduleId}.discordMarkdownEnabled"></div>
      </section><section id="other"><div class="form-group"><input name="other.setting"></div></section></form>`;
    const control = document.querySelector("#calendar input");
    const parent = control.closest(".form-group").parentElement;
    control.value = "unsaved";
    let changes = 0;
    control.addEventListener("change", () => changes++);
    exports.decorateModuleSettings(document.querySelector("form"));
    exports.decorateModuleSettings(document.querySelector("form"));
    control.dispatchEvent(new Event("change"));
    const visibleGroups = () =>
      Array.from(
        parent.querySelectorAll(".pneuma-settings-heading:not([hidden])"),
        ({ textContent }) => textContent,
      );
    const groups = visibleGroups();
    document.querySelector("#hud").hidden = true;
    document.querySelector("#armor").style.display = "none";
    document.querySelector("#discord").hidden = false;
    await Promise.resolve();
    const filteredGroups = visibleGroups();
    document.querySelector("#hud").hidden = false;
    document.querySelector("#armor").style.display = "";
    await Promise.resolve();
    return {
      original: control === document.querySelector("#calendar input"),
      category: control.closest(".form-group").parentElement === parent,
      rows: Array.from(
        parent.querySelectorAll(":scope > .form-group"),
        (row) => row.id,
      ),
      groups,
      filteredGroups,
      restoredGroups: visibleGroups(),
      value: control.value,
      changes,
      warnings: document.querySelectorAll("#crew .pneuma-homebrew-disclaimer")
        .length,
      badges: document.querySelectorAll("#crew [aria-label='Homebrew rules']")
        .length,
      discordHidden:
        getComputedStyle(document.querySelector("#discord")).display === "none",
      unrelated: document
        .querySelector("#other")
        .querySelectorAll(".form-group").length,
    };
  }, code);
  assert.deepEqual(result, {
    original: true,
    category: true,
    rows: ["hud", "calendar", "armor", "discord"],
    groups: ["HUD", "Crafting"],
    filteredGroups: ["HUD"],
    restoredGroups: ["HUD", "Crafting"],
    value: "unsaved",
    changes: 1,
    warnings: 1,
    badges: 1,
    discordHidden: true,
    unrelated: 1,
  });
  console.log(
    "PASS settings headings, search visibility, original category parents, draft values, and event listeners.",
  );
} finally {
  await browser.close();
}
