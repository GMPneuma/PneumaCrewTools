import { getCampaignDate, parseDate } from "./calendar-date";
import { MODULE_ID } from "./constants";
import { CrewToolsForm } from "./foundry-form";

const SETTING = "calendarHolidays";
const ICON_PATTERN = /^fa-[a-z0-9-]+$/;
const SUGGESTED_ICONS = [
  "fa-star",
  "fa-gift",
  "fa-cake-candles",
  "fa-champagne-glasses",
  "fa-flag",
  "fa-landmark",
  "fa-snowflake",
  "fa-skull",
];

interface CalendarHoliday {
  date: string;
  icon: string;
  text: string;
}

export function calendarHolidays(): CalendarHoliday[] {
  const holidays = game.settings.get(MODULE_ID, SETTING);
  if (!Array.isArray(holidays)) return [];
  return holidays.filter(
    (entry): entry is CalendarHoliday =>
      typeof entry?.date === "string" &&
      typeof entry.icon === "string" &&
      ICON_PATTERN.test(entry.icon) &&
      typeof entry.text === "string" &&
      Boolean(entry.text.trim()),
  );
}

const holidayTemplate = `modules/${MODULE_ID}/templates/calendar-holidays.hbs`;

class CalendarHolidaySettings extends CrewToolsForm {
  static override DEFAULT_OPTIONS: CrewApplicationOptions = {
    id: `${MODULE_ID}-calendar-holidays`,
    position: { width: 720, height: "auto" },
    window: { title: "Calendar Holidays" },
  };

  static override PARTS = {
    content: {
      template: holidayTemplate,
      scrollable: [".pneuma-window-body"],
    },
  };

  override getData(): object {
    return holidayData(calendarHolidays());
  }

  override activateListeners(html: HTMLElement): void {
    bindHolidayEditor(html);
  }

  protected override async _updateObject(): Promise<void> {
    try {
      await saveHolidays(readHolidays(this.element));
      await this.close();
    } catch (error) {
      ui.notifications.error(
        error instanceof Error ? error.message : "Holidays could not be saved.",
      );
    }
  }
}

function holidayData(entries: CalendarHoliday[]) {
  const icons = Object.fromEntries(
    SUGGESTED_ICONS.map((icon) => [icon, icon.slice(3).replaceAll("-", " ")]),
  );
  icons.custom = "Custom icon...";
  return {
    icons,
    holidays: entries.map((holiday) => ({
      ...holiday,
      custom: !SUGGESTED_ICONS.includes(holiday.icon),
      choice: SUGGESTED_ICONS.includes(holiday.icon) ? holiday.icon : "custom",
    })),
  };
}

function bindHolidayEditor(html: HTMLElement): void {
  const rows = html.querySelector<HTMLElement>("[data-holiday-rows]")!;
  const template = html.querySelector<HTMLTemplateElement>(
    "[data-holiday-template]",
  )!;
  const add = html.querySelector<HTMLButtonElement>("[data-holiday-add]")!;
  add.addEventListener("click", () => {
    const row = template.content.cloneNode(true) as DocumentFragment;
    const date = row.querySelector<HTMLInputElement>('[name="date"]');
    if (date) date.value = getCampaignDate();
    rows.append(row);
    date?.focus();
  });
  const updateIcon = (event: Event) => {
    const field = event.target;
    if (
      !(
        field instanceof HTMLInputElement || field instanceof HTMLSelectElement
      ) ||
      !["icon", "customIcon"].includes(field.name)
    )
      return;
    const row = field.closest("[data-holiday-row]")!;
    const choice = row.querySelector<HTMLSelectElement>('[name="icon"]')!.value;
    const custom = row.querySelector<HTMLInputElement>('[name="customIcon"]')!;
    custom.hidden = custom.disabled = choice !== "custom";
    const icon = choice === "custom" ? custom.value.trim() : choice;
    row.querySelector<HTMLElement>("[data-icon-preview]")!.className =
      ICON_PATTERN.test(icon) ? "fas " + icon : "";
    if (field.name === "icon" && !custom.hidden) custom.focus();
  };
  rows.addEventListener("change", updateIcon);
  rows.addEventListener("input", (event) => {
    if (event.target instanceof HTMLInputElement) updateIcon(event);
  });
  rows.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) return;
    const row = event.target
      .closest("[data-holiday-remove]")
      ?.closest("[data-holiday-row]");
    if (!row) return;
    const next = row.nextElementSibling ?? row.previousElementSibling;
    row.remove();
    (next?.querySelector<HTMLInputElement>('[name="date"]') ?? add).focus();
  });
}

function readHolidays(html: HTMLElement): CalendarHoliday[] {
  if (!game.user?.isGM) throw new Error("Only a GM can schedule holidays.");
  const dates = new Set<string>();
  const holidays = Array.from(
    html.querySelectorAll("[data-holiday-row]"),
    (row): CalendarHoliday => {
      const value = (name: string) =>
        row.querySelector<HTMLInputElement>(`[name="${name}"]`)!.value.trim();
      const date = value("date");
      const icon =
        value("icon") === "custom" ? value("customIcon") : value("icon");
      const text = value("text");
      parseDate(date);
      if (dates.has(date))
        throw new Error(`A holiday is already scheduled for ${date}.`);
      if (!ICON_PATTERN.test(icon))
        throw new Error("Enter a Font Awesome icon such as fa-star.");
      if (!text)
        throw new Error("Enter a name or description for each holiday.");
      dates.add(date);
      return { date, icon, text };
    },
  );
  return holidays.sort((a, b) => a.date.localeCompare(b.date));
}

async function saveHolidays(entries: CalendarHoliday[]) {
  await game.settings.set(MODULE_ID, SETTING, entries);
}

export async function embeddedHolidayEditor() {
  const original = calendarHolidays();
  const content = await foundry.applications.handlebars.renderTemplate(
    holidayTemplate,
    {
      ...holidayData(original),
      embedded: true,
    },
  );
  return {
    mount(html: HTMLElement) {
      // Keep the inert row template out of DialogV2's content processing.
      const weather = html.querySelector(".pneuma-weather-editor")!;
      weather.insertAdjacentHTML("afterend", content);
      bindHolidayEditor(html);
    },
    prepareSave(html: HTMLElement) {
      if (!html.querySelector("[data-holiday-rows]"))
        throw new Error("Reopen Weather & Holidays before saving.");
      const updated = readHolidays(html);
      const baseline = JSON.stringify(original);
      if (JSON.stringify(updated) === baseline) return;
      if (JSON.stringify(calendarHolidays()) !== baseline)
        throw new Error(
          "Holidays changed while this window was open. Reopen it before editing holidays.",
        );
      return () => saveHolidays(updated);
    },
  };
}

export function registerCalendarHolidays(onChange: () => void): void {
  game.settings.register(MODULE_ID, SETTING, {
    name: "Calendar Holidays",
    scope: "world",
    config: false,
    type: Array,
    default: [],
    onChange,
  });
  game.settings.registerMenu(MODULE_ID, "calendarHolidaysMenu", {
    name: "Calendar Holidays",
    label: "Schedule Holidays",
    hint: "Add a holiday icon and description to a specific campaign date.",
    icon: "fas fa-calendar-days",
    type: CalendarHolidaySettings,
    restricted: true,
  });
}
