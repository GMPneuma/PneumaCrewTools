import { ICON_CREDITS_MENU, MODULE_ID } from "./constants";
import { CrewToolsForm } from "./foundry-form";

const USER_SETTINGS_LABEL = "User Settings";

const moduleIds = [
  "pneuma-combattools",
  MODULE_ID,
  "pneuma-scenetools",
  "pneuma-visualtools",
];

const gmOnlySettings = new Set([
  "pneuma-scenetools.soundboardEnabled",
  "pneuma-scenetools.scenePreviewsEnabled",
  "pneuma-scenetools.patrolNarrow",
  "pneuma-scenetools.patrolPosition",
  "pneuma-scenetools.modularPicker",
  MODULE_ID + ".discordMarkdownEnabled",
]);

const visualGroups = [
  ["Appearance", "visualSkinningEnabled", "quickStyles", "windowTheme", "paletteTheme", "canvasTheme", "sidebarTheme", "classicCanvasAccent"],
  ["Chat and dice", "chatCards", "chatSkin", "chatDiceMenu", "chatDiceSet"],
  ["Effects and sound", "screenEffects", "tokenEffects", "weaponAnimations", "weaponIntensity", "weaponSounds", "weaponVolume"],
  ["Bottom dock", "bottomDock", "dockOptions", "dockMacroSize", "dockFullWidth", "dockHideEmptyRows", "dockMacrosCollapsed"],
  ["Interface", "expandSidebarOnLoad", "fixEscapeKey"],
  ["Saved state", "customTheme", "personalThemes", "dockLockedRows", "dockMigrated"],
] as const;

function groupVisualRows(root: HTMLElement): void {
  const body = root.querySelector(".pneuma-window-body");
  if (!body) return;
  const rows = new Map<string, HTMLElement>();
  for (const row of body.querySelectorAll<HTMLElement>(":scope > .form-group")) {
    const name = row.dataset.settingName ?? row.querySelector<HTMLElement>("[data-settings-menu]")?.dataset.settingsMenu;
    if (name) rows.set(name, row);
  }
  for (const [title, ...keys] of visualGroups) {
    const members = keys.flatMap(key => rows.get("pneuma-visualtools." + key) ?? []);
    if (!members.length) continue;
    const collapsed = title === "Saved state";
    const section = document.createElement(collapsed ? "details" : "fieldset");
    section.className = "crew-user-settings-section";
    const heading = document.createElement(collapsed ? "summary" : "legend");
    heading.textContent = title;
    section.append(heading, ...members);
    body.append(section);
  }
}

function playerSettings(moduleId: string) {
  return [...game.settings.settings.entries()].filter(
    ([key, entry]) => entry.namespace === moduleId && entry.scope === "user" &&
      (game.user?.isGM || !gmOnlySettings.has(key)),
  );
}

function playerMenus(moduleId: string) {
  return [...game.settings.menus.entries()].filter(
    ([key, entry]) =>
      entry.namespace === moduleId &&
      !entry.restricted &&
      key !== MODULE_ID + "." + ICON_CREDITS_MENU,
  );
}

function settingField(
  setting: FoundrySettingConfig,
): FoundrySettingField | undefined {
  const { type, choices, range } = setting;
  const { BooleanField, NumberField, StringField } = foundry.data.fields;
  if (typeof type === "object") {
    if ("hasFormSupport" in type.constructor && type.constructor.hasFormSupport) return type;
    return;
  }
  if (type === Boolean) return new BooleanField();
  if (type === Number) return new NumberField({ choices, ...range });
  if (type === String) return new StringField({ choices });
}

class PlayerModuleSettings extends CrewToolsForm {
  static override DEFAULT_OPTIONS: CrewApplicationOptions = {
    position: { width: 560, height: 600 },
    window: { resizable: true },
    form: { closeOnSubmit: true },
  };

  static override PARTS = {
    content: {
      template: `modules/${MODULE_ID}/templates/player-settings.hbs`,
      scrollable: [".pneuma-window-body"],
    },
  };

  constructor(
    private readonly moduleId: string,
    title: string,
  ) {
    super({
      id: `pneuma-player-settings-${moduleId}`,
      window: { title: `User Settings — ${title}` },
    });
  }

  protected override async _prepareContext(options: object): Promise<object> {
    return {
      ...(await super._prepareContext(options)),
      menus: playerMenus(this.moduleId).map(([key, menu]) => ({
        key,
        label: game.i18n.localize(menu.label),
        hint: menu.hint ? game.i18n.localize(menu.hint) : "",
        icon: menu.icon,
      })),
    };
  }

  override activateListeners(html: HTMLElement): void {
    const root = html;
    const fieldAnchor = root.querySelector("[data-player-settings-fields]");
    if (!fieldAnchor) return;

    for (const [name, setting] of playerSettings(this.moduleId)) {
      const key = name.slice(this.moduleId.length + 1);
      const labelText = setting.name ? game.i18n.localize(setting.name) : key.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, c => c.toUpperCase());
      const field = settingField(setting);
      if (!field) {
        const row = document.createElement("div");
        row.className = "form-group";
        row.dataset.settingName = name;
        const label = document.createElement("span");
        label.textContent = labelText;
        const details = document.createElement("details");
        const summary = document.createElement("summary");
        summary.textContent = "View saved value";
        const output = document.createElement("output");
        output.textContent = JSON.stringify(game.settings.get(this.moduleId, key));
        details.append(summary, output);
        row.append(label, details);
        fieldAnchor.before(row);
        continue;
      }
      const row = field.toFormGroup(
          {
            label: labelText,
            hint: setting.hint ? game.i18n.localize(setting.hint) : "",
          },
          { name, value: game.settings.get(this.moduleId, key) },
        );
      if (this.moduleId === "pneuma-visualtools") row.dataset.settingName = name;
      fieldAnchor.before(row);
    }
    fieldAnchor.remove();
    if (this.moduleId === "pneuma-visualtools") groupVisualRows(root);

    root
      .querySelectorAll<HTMLButtonElement>("[data-settings-menu]")
      .forEach((button) => {
        button.addEventListener("click", () => {
          const menu = playerMenus(this.moduleId).find(
            ([key]) => key === button.dataset.settingsMenu,
          )?.[1];
          if (menu) void new menu.type().render({ force: true });
        });
      });
  }

  protected override async _updateObject(
    _event: Event,
    data: Record<string, unknown>,
  ): Promise<void> {
    for (const [name] of playerSettings(this.moduleId)) {
      if (!Object.hasOwn(data, name)) continue;
      const key = name.slice(this.moduleId.length + 1);
      if (data[name] !== game.settings.get(this.moduleId, key))
        await game.settings.set(this.moduleId, key, data[name]);
    }
  }
}

export function createPlayerModuleSettings(moduleId: string) {
  const id = `pneuma-player-settings-${moduleId}`;
  const current = foundry.applications.instances.get(id);
  if (current instanceof PlayerModuleSettings) return current;
  return new PlayerModuleSettings(
    moduleId,
    game.modules.get(moduleId)?.title ?? moduleId,
  );
}

export function playerSettingsModules() {
  return [...game.modules.values()]
    .filter((module) => module.active && moduleIds.includes(module.id))
    .map((module) => ({
      id: module.id,
      title: module.title.replace(/^Pneuma(?:'s)?\s*/i, ""),
      available:
        playerSettings(module.id).length > 0 || playerMenus(module.id).length > 0,
    }))
    .sort((a, b) => a.title.localeCompare(b.title));
}

export function addPlayerSettingsGear(root: HTMLElement): void {
  if (root.querySelector(".pneuma-player-settings-launcher")) return;
  const launcher = document.createElement("div");
  launcher.className = "pneuma-player-settings-launcher";
  const gear = document.createElement("button");
  gear.type = "button";
  gear.setAttribute("aria-label", USER_SETTINGS_LABEL);
  gear.setAttribute("aria-expanded", "false");
  gear.innerHTML = '<i class="fas fa-gear" aria-hidden="true"></i>';
  const anchor = document.createElement("div");
  anchor.className = "pneuma-player-settings-anchor";
  anchor.append(gear);
  launcher.append(anchor);
  root.prepend(launcher);

  class PlayerSettingsContextMenu extends foundry.applications.ux.ContextMenu {
    protected override _setFixedPosition(
      menu: HTMLElement,
      target: HTMLElement,
      options?: { event?: Event },
    ): void {
      if (!menu.querySelector(".pneuma-player-settings-menu-heading")) {
        const heading = document.createElement("h2");
        heading.className = "pneuma-player-settings-menu-heading";
        heading.textContent = USER_SETTINGS_LABEL;
        menu.prepend(heading);
      }
      super._setFixedPosition(menu, target, options);
    }
  }

  const entries: ConstructorParameters<typeof PlayerSettingsContextMenu>[2] = playerSettingsModules().map((module) => ({
      name: module.title + (module.available ? "" : " — No player settings"),
      icon: module.available
        ? '<i class="fas fa-sliders"></i>'
        : '<i class="fas fa-ban"></i>',
      callback: () => {
        if (module.available)
          void createPlayerModuleSettings(module.id).render({ force: true });
      },
    }));
  const combat = "pneuma-combattools";
  const tutorial = game.settings.menus.get(combat + ".playerTutorial");
  if (tutorial && !tutorial.restricted && game.modules.get(combat)?.active) {
    entries.unshift({
      name: game.i18n.localize(tutorial.label),
      icon: '<i class="fas fa-graduation-cap"></i>',
      condition: () => !!game.user && !game.user.isGM &&
        game.user.getFlag(combat, "playerTutorialComplete") !== true,
      callback: () => {
        const app = foundry.applications.instances.get("pneuma-player-tutorial") ?? new tutorial.type();
        void app.render({ force: true });
      },
    });
  }
  const styles = game.settings.menus.get("pneuma-visualtools.quickStyles");
  if (styles && !styles.restricted && game.modules.get("pneuma-visualtools")?.active) {
    entries.push({
      name: game.i18n.localize(styles.name),
      icon: '<i class="fa-solid fa-palette"></i>',
      callback: () => {
        const app = foundry.applications.instances.get("pvt-quick-styles") ?? new styles.type();
        void app.render({ force: true });
      },
    });
  }
  const menu = new PlayerSettingsContextMenu(
    launcher,
    ".pneuma-player-settings-anchor button",
    entries,
    {
      eventName: "click",
      fixed: true,
      jQuery: false,
      onOpen: () => gear.setAttribute("aria-expanded", "true"),
      onClose: () => gear.setAttribute("aria-expanded", "false"),
    },
  );
  launcher.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    void menu.close();
    gear.focus();
  });
}
