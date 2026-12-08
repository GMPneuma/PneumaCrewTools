import { ICON_CREDITS_MENU, MODULE_ID } from "./constants";
import { CrewToolsForm } from "./foundry-form";

// Use the native settings application so everyone can read the bundled credits.
class IconCredits extends CrewToolsForm {
  static override DEFAULT_OPTIONS: CrewApplicationOptions = {
    id: MODULE_ID + "-icon-credits",
    position: { width: 600, height: "auto" },
    window: { title: "Icon credits", resizable: true },
  };

  static override PARTS = {
    content: { template: "modules/" + MODULE_ID + "/templates/icon-credits.hbs", scrollable: [""] },
  };

  // Credits contain no editable settings or persistent state.
  protected override async _updateObject(): Promise<void> {}
}

export function registerIconCredits(): void {
  game.settings.registerMenu(MODULE_ID, ICON_CREDITS_MENU, {
    name: "Icon credits",
    label: "Icon credits",
    hint: "Original icon artists, source links, and licenses.",
    icon: "fas fa-palette",
    type: IconCredits,
    restricted: false,
  });
}
