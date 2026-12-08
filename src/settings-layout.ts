import { MODULE_ID, DISCORD_MARKDOWN_ENABLED_SETTING } from "./constants";

const DISCORD_KEYS = [DISCORD_MARKDOWN_ENABLED_SETTING, "discordLinksMenu"];
const HOMEBREW_KEYS = ["loyaltyCheckDie", "armorRepair"];
const SETTINGS_GROUPS = [
  [
    "Payout",
    ["payoutAcknowledgmentsEnabled", "payoutContainerMenu", "factions"],
  ],
  ["Lifestyle", ["rentSettings", "hqImprovements"]],
  ["Calendar", ["calendarHolidaysMenu", "calendarWeatherMenu"]],
  ["Role Tweaks", ["loyaltyCheckDie"]],
  [
    "HUD",
    [
      "hideCrewHud",
      "shortcutDisplay",
      "replaceMapControl",
      "calendarFontColor",
      "hudIconColor",
      "hudAttentionColor",
    ],
  ],
  [
    "Downtime",
    [
      "customDowntimeActivities",
      "privateActivityRolls",
      "multiplyAntibioticBonus",
      "requireFullDowntimeWeek",
    ],
  ],
  [
    "Crafting",
    ["techCraftingMonthDays", "techMultipleWithoutWorkshop", "armorRepair"],
  ],
  ["Advanced", ["payoutDataManager", "iconCredits", ...DISCORD_KEYS]],
] as const;
const visibilityObservers = new WeakMap<HTMLElement, MutationObserver>();

function addSettingsHeadings(
  parent: HTMLElement,
  rows: Map<string, HTMLElement>,
): void {
  visibilityObservers.get(parent)?.disconnect();
  parent
    .querySelectorAll(":scope > .pneuma-settings-heading")
    .forEach((heading) => heading.remove());

  // Keep native rows under their original category parent for search and saving.
  let next: Element | null = rows.values().next().value ?? null;
  function place(element: HTMLElement): void {
    if (next === element) next = next.nextElementSibling;
    else parent.insertBefore(element, next);
  }
  const exclusions = rows.get("actorExclusions");
  if (exclusions) place(exclusions);
  const remaining = new Map(rows);
  remaining.delete("actorExclusions");
  const headings: { element: HTMLElement; rows: HTMLElement[] }[] = [];
  for (const [title, keys] of SETTINGS_GROUPS) {
    const group: HTMLElement[] = [];
    for (const key of keys) {
      const row = remaining.get(key);
      if (row) group.push(row);
      remaining.delete(key);
    }
    if (title === "Advanced") group.push(...remaining.values());
    if (!group.length) continue;
    const element = document.createElement("fieldset");
    element.className = "pneuma-settings-heading";
    const legend = document.createElement("legend");
    legend.textContent = title;
    element.replaceChildren(legend);
    headings.push({ element, rows: group });
    place(element);
    for (const row of group) {
      row.classList.add("crew-boxed-setting");
      place(row);
    }
  }

  // Use the visibility set by Foundry's search without intercepting its input.
  const ownedRows = new Set<Node>(rows.values());
  const refresh = () => {
    for (const { element, rows } of headings) {
      const visible = rows.filter(
        (row) => !row.hidden && getComputedStyle(row).display !== "none",
      );
      element.hidden = !visible.length;
      for (const row of rows) {
        row.classList.toggle("crew-box-end", row === visible.at(-1));
      }
    }
  };
  const sample = parent.querySelector(".pneuma-settings-heading");
  if (sample) {
    const frame = getComputedStyle(sample);
    parent.style.setProperty("--crew-settings-edge", frame.borderInlineStart);
    parent.style.setProperty("--crew-settings-radius", frame.borderTopLeftRadius);
  }
  refresh();
  const observer = new MutationObserver((changes) => {
    if (changes.some(({ target }) => ownedRows.has(target))) refresh();
  });
  observer.observe(parent, {
    subtree: true,
    attributeFilter: ["hidden", "class", "style"],
  });
  visibilityObservers.set(parent, observer);
}

export function decorateModuleSettings(root: HTMLElement): void {
  const prefix = MODULE_ID + ".";
  const controls = root.querySelectorAll<HTMLElement>(
    `[name^="${prefix}"], button[data-key^="${prefix}"], button[data-submenu^="${prefix}"]`,
  );
  const settingsBodies = new Map<HTMLElement, Map<string, HTMLElement>>();
  for (const control of controls) {
    const row = control.closest<HTMLElement>(".form-group");
    if (!row) continue;
    const key = (
      control.getAttribute("name") ??
      control.dataset.key ??
      control.dataset.submenu ??
      ""
    ).slice(prefix.length);
    if (!game.user?.isGM && DISCORD_KEYS.includes(key)) {
      row.dataset.crewSettingsRestricted = "";
      row.hidden = true;
      continue;
    }
    const parent = row.parentElement;
    if (!parent) continue;
    let rows = settingsBodies.get(parent);
    if (!rows) settingsBodies.set(parent, (rows = new Map()));
    rows.set(key, row);
    if (!HOMEBREW_KEYS.includes(key)) continue;
    const label = row.querySelector("label");
    if (!label || label.querySelector(".pneuma-homebrew-rule-icon")) continue;
    const icon = document.createElement("i");
    icon.className = "fas fa-beer-mug-empty pneuma-homebrew-rule-icon";
    icon.setAttribute("role", "img");
    icon.setAttribute("aria-label", "Homebrew rules");
    icon.title = "Homebrew rules";
    label.append(" ", icon);
  }

  for (const [parent, rows] of settingsBodies)
    addSettingsHeadings(parent, rows);
  const settingsBody = settingsBodies.keys().next().value;
  if (
    !settingsBody ||
    settingsBody.querySelector(".pneuma-homebrew-disclaimer")
  )
    return;
  const disclaimer = document.createElement("p");
  disclaimer.className = "pneuma-homebrew-disclaimer";
  disclaimer.append(
    "Pneuma's Crew Tools is unofficial content provided under the ",
  );
  const policy = document.createElement("a");
  policy.href = "https://rtalsoriangames.com/homebrew-content-policy/";
  policy.target = "_blank";
  policy.rel = "noopener noreferrer";
  policy.textContent = "Homebrew Content Policy of R. Talsorian Games";
  disclaimer.append(
    policy,
    " and is not approved or endorsed by RTG. This content references materials that are the property of R. Talsorian Games and its licensees.",
  );
  settingsBody.append(disclaimer);
}

export function registerSettingsLayout(): void {
  Hooks.on("renderSettingsConfig", (_app, root) =>
    decorateModuleSettings(root),
  );
}
