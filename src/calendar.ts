import { refreshHudShortcuts, updateHudPopupLayout } from "./hud-shortcuts";
import { isPrimaryGM as primaryGM } from "./action-coordinator";
import { withResourceLock } from "./resource-lock";
import { CrewToolsForm } from "./foundry-form";
import { MODULE_ID } from "./constants";
import { calendarHolidays, registerCalendarHolidays } from "./calendar-holidays";
import { ensureForecasts, registerWeather, savedForecasts, weatherTemperatureUnit } from "./calendar-weather";
import { temperatureInUnit } from "./calendar-weather-data";
import { weatherIconImage } from "./calendar-weather-icons";
import { editCalendarWeather, registerCalendarWeatherMenu } from "./calendar-weather-settings";
import {
  DAY_SECONDS,
  getCampaignDate,
  parseDate,
  shiftDate,
} from "./calendar-date";
const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
let ready = false;
let calendarWindow: CampaignCalendarForm | undefined;
let weekWindow: CampaignWeekWindow | undefined;
let weatherOpen = false;
let weatherClosing = false;
let weatherOperation: Promise<unknown> = Promise.resolve();
let forecastDate: string | undefined;
let calendarRevision = 0;

function requireGM(): void {
  if (!game.user?.isGM)
    throw new Error("Only a GM can change the campaign date.");
}
function report(error: unknown): void {
  console.error(`${MODULE_ID} | Calendar`, error);
  ui.notifications.error(
    error instanceof Error
      ? error.message
      : "The calendar could not be updated.",
  );
}
export { getCampaignDate } from "./calendar-date";
function readableCampaignDate(): string | undefined {
  try {
    return getCampaignDate();
  } catch {
    return undefined;
  }
}
export async function setCampaignDate(value: string): Promise<void> {
  requireGM();
  await withResourceLock(() => changeDate(value));
}
async function changeDate(value: string, remainder = 0): Promise<void> {
  const target = parseDate(value).getTime() / 1000 + remainder;
  try {
    if (game.time.set) await game.time.set(target);
    else await game.time.advance(target - game.time.worldTime);
  } finally {
    renderCalendar();
  }
}
export async function advanceCampaignDays(days: number): Promise<void> {
  requireGM();
  await withResourceLock(() => advanceCampaignDaysWhileLocked(days));
}

/** Payouts already hold the resource lock while advancing the clock. */
export async function advanceCampaignDaysWhileLocked(days: number): Promise<void> {
  requireGM();
  if (!Number.isSafeInteger(days) || days < 1)
    throw new Error("Enter a positive whole number of days.");
  const remainder =
    ((game.time.worldTime % DAY_SECONDS) + DAY_SECONDS) % DAY_SECONDS;
  await changeDate(shiftDate(getCampaignDate(), days), remainder);
}
export class CampaignCalendarForm extends CrewToolsForm {
  #busy = false;
  async #perform(action: () => Promise<void>): Promise<void> {
    if (this.#busy) return;
    this.#busy = true;
    try {
      await action();
      this.render({ force: true });
    } catch (error) {
      report(error);
    } finally {
      this.#busy = false;
    }
  }
  static override DEFAULT_OPTIONS: CrewApplicationOptions = {
    id: "pneuma-crewtools-calendar-form",
    position: { width: 430, height: "auto" },
    window: { title: "Edit Campaign Date" },
  };

  static override PARTS = {
    content: { template: `modules/${MODULE_ID}/templates/calendar.hbs` },
  };
  override getData(): object {
    const current = readableCampaignDate();
    const selected = parseDate(current || "2045-01-01");
    const canEdit = game.user?.isGM === true;
    return {
      currentDate: current ? currentDateFormat.format(selected) : "Unavailable",
      year: selected.getUTCFullYear(),
      day: selected.getUTCDate(),
      months: [
        "January",
        "February",
        "March",
        "April",
        "May",
        "June",
        "July",
        "August",
        "September",
        "October",
        "November",
        "December",
      ].map((name, index) => ({
        value: index + 1,
        name,
        selected: index === selected.getUTCMonth(),
      })),
      initialized: Boolean(current),
      canEdit,
      readOnly: !canEdit,
    };
  }
  override activateListeners(html: HTMLElement): void {
    super.activateListeners(html);
    bindMonthPicker(html);
    const days = html.querySelector<HTMLInputElement>('[name="days"]');
    const advance = html.querySelector<HTMLButtonElement>("[data-calendar-advance]");
    if (days && advance) {
      advance.addEventListener("click", () => {
        void this.#perform(() => advanceCampaignDays(days.valueAsNumber));
      });
      days.addEventListener("keydown", event => {
        if (event.key !== "Enter") return;
        event.preventDefault();
        advance.click();
      });
    }
  }
  protected override async _updateObject(
    _event: Event,
    data: Record<string, unknown>,
  ): Promise<void> {
    await this.#perform(async () => {
      const year = Number(data.year);
      const month = Number(data.month);
      const day = Number(data.day);
      if (
        !Number.isInteger(year) ||
        year < 1 ||
        year > 9999 ||
        !Number.isInteger(month) ||
        month < 1 ||
        month > 12 ||
        !Number.isInteger(day) ||
        day < 1 ||
        day > 31
      )
        throw new Error("Enter a valid year, month, and day.");
      await setCampaignDate(
        `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
      );
    });
  }
}
export function openCampaignCalendar(): void {
  if (!game.user?.isGM) return;
  try {
    calendarWindow ??= new CampaignCalendarForm();
    calendarWindow.render({ force: true });
  } catch (error) {
    report(error);
  }
}
const weekDayFormat = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  timeZone: "UTC",
});
const cardDateFormat = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});
const currentDateFormat = new Intl.DateTimeFormat("en-US", {
  dateStyle: "full",
  timeZone: "UTC",
});

function bindMonthPicker(root: HTMLElement): void {
  const grid = root.querySelector<HTMLElement>("[data-month-grid]")!;
  const month = root.querySelector<HTMLSelectElement>('[name="month"]')!;
  const year = root.querySelector<HTMLInputElement>('[name="year"]')!;
  const day = root.querySelector<HTMLInputElement>('[name="day"]')!;
  const selected = root.querySelector<HTMLElement>("[data-selected-date]")!;
  const previous = root.querySelector<HTMLButtonElement>('[data-month-step="-1"]')!;
  const next = root.querySelector<HTMLButtonElement>('[data-month-step="1"]')!;
  const current = readableCampaignDate();
  const holidays = new Map(calendarHolidays().map(h => [h.date, h]));
  const arrows = new Map([["ArrowLeft", -1], ["ArrowRight", 1], ["ArrowUp", -7], ["ArrowDown", 7]]);

  function selectDay(button: HTMLButtonElement, focus: boolean): void {
    const old = grid.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
    if (old) {
      old.tabIndex = -1;
      old.setAttribute("aria-pressed", "false");
    }
    day.value = button.dataset.day!;
    button.tabIndex = 0;
    button.setAttribute("aria-pressed", "true");
    selected.textContent = button.dataset.label!;
    if (focus) button.focus();
  }

  function draw(step = 0, focusDay = false): void {
    if (!year.validity.valid) return;
    const date = new Date(0);
    date.setUTCFullYear(year.valueAsNumber, Number(month.value) - 1 + step, 1);
    if (!canForecast(date)) return;
    year.value = String(date.getUTCFullYear());
    month.value = String(date.getUTCMonth() + 1);
    const key = dateKey(date);
    if (key === grid.dataset.month) {
      selectDay(grid.querySelector<HTMLButtonElement>(`[data-day="${day.value}"]`)!, focusDay);
      return;
    }
    grid.dataset.month = key;
    previous.disabled = year.value === "1" && month.value === "1";
    next.disabled = year.value === "9999" && month.value === "12";
    const first = date.getUTCDay();
    date.setUTCMonth(date.getUTCMonth() + 1, 0);
    const count = date.getUTCDate();
    day.value = String(Math.min(Number(day.value), count));
    const cells = document.createDocumentFragment();
    for (const label of ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"]) {
      const heading = document.createElement("span");
      heading.textContent = label;
      cells.append(heading);
    }
    for (let n = 1; n <= count; n++) {
      date.setUTCDate(n);
      const iso = dateKey(date);
      const holiday = holidays.get(iso);
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.day = String(n);
      button.textContent = String(n);
      button.tabIndex = -1;
      button.setAttribute("aria-pressed", "false");
      if (n === 1) button.style.gridColumnStart = String(first + 1);
      if (iso === current) button.setAttribute("aria-current", "date");
      if (holiday) button.classList.add("has-holiday");
      const label = currentDateFormat.format(date);
      button.dataset.label = label;
      button.title = holiday ? `${label} — ${holiday.text}` : label;
      button.setAttribute("aria-label", button.title);
      cells.append(button);
    }
    grid.replaceChildren(cells);
    selectDay(grid.querySelector<HTMLButtonElement>(`[data-day="${day.value}"]`)!, focusDay);
  }

  previous.addEventListener("click", () => draw(-1));
  next.addEventListener("click", () => draw(1));
  month.addEventListener("change", () => draw());
  year.addEventListener("input", () => {
    if (year.value.length === 4) draw();
  });
  year.addEventListener("change", () => draw());
  grid.addEventListener("click", (event) => {
    if (!(event.target instanceof HTMLButtonElement)) return;
    selectDay(event.target, true);
  });
  grid.addEventListener("keydown", (event) => {
    const delta = arrows.get(event.key);
    if (!delta || !year.validity.valid) return;
    event.preventDefault();
    const date = new Date(0);
    date.setUTCFullYear(year.valueAsNumber, Number(month.value) - 1, Number(day.value) + delta);
    if (!canForecast(date)) return;
    year.value = String(date.getUTCFullYear());
    month.value = String(date.getUTCMonth() + 1);
    day.value = String(date.getUTCDate());
    draw(0, true);
  });
  draw();
}

function calendarDates(today: Date): Date[] {
  return Array.from({ length: 6 }, (_, index) => {
    const date = new Date(today);
    date.setUTCDate(today.getUTCDate() + index - 1);
    return date;
  });
}

function dateKey(date: Date): string {
  return date.toISOString().split("T")[0]!;
}

function canForecast(date: Date): boolean {
  const year = date.getUTCFullYear();
  return year >= 1 && year <= 9999;
}

function requestForecast(retry = false): void {
  if (!ready || !game.user?.isGM || !primaryGM()) return;
  const current = readableCampaignDate();
  if (!current || (!retry && current === forecastDate)) return;
  forecastDate = current;
  const dates = calendarDates(parseDate(current)).filter(canForecast).map(dateKey);
  void ensureForecasts(dates).catch(report);
}

function refreshOpenCalendar(): void {
  ++calendarRevision;
  weekWindow?.refreshIfStale();
}

class CampaignWeekWindow extends HandlebarsApplicationMixin(ApplicationV2) {
  static override DEFAULT_OPTIONS: CrewApplicationOptions = {
    id: "pneuma-crewtools-calendar-week",
    classes: ["pneuma-campaign-calendar"],
    position: { width: 744, height: "auto" },
    window: { title: "Campaign Calendar" },
  };

  static override PARTS = {
    content: { template: `modules/${MODULE_ID}/templates/calendar-week.hbs` },
  };

  #displayedDate?: string;
  #displayedRevision = 0;

  protected override async _prepareContext(options: object): Promise<object> {
    const context = await super._prepareContext(options);
    const current = readableCampaignDate();
    this.#displayedDate = current;
    this.#displayedRevision = calendarRevision;
    const canManage = primaryGM();
    const canEditDate = game.user?.isGM === true;
    if (!current) return { ...context, canManage, canEditDate };

    const today = parseDate(current);
    const holidays = new Map(calendarHolidays().map((holiday) => [holiday.date, holiday]));
    const forecasts = savedForecasts();
    const unit = weatherTemperatureUnit();
    const unitName = unit === "C" ? "Celsius" : "Fahrenheit";
    return {
      ...context,
      canManage,
      canEditDate,
      current,
      currentDate: currentDateFormat.format(today),
      days: calendarDates(today).map((date, index) => {
        const iso = dateKey(date);
        const forecast = forecasts[iso];
        return {
          iso,
          weekday: weekDayFormat.format(date),
          dateLabel: cardDateFormat.format(date),
          relativeLabel: index === 0 ? "Yesterday" : index === 1 ? "Today" : "",
          isToday: index === 1,
          holiday: holidays.get(iso),
          periods: (["day", "night"] as const).map((period) => {
            const weather = forecast?.[period];
            const night = period === "night";
            const icon = weather?.icon ?? (night ? "fa-moon" : "fa-sun");
            const condition = weather?.name ?? "Awaiting forecast";
            const temperature = weather && temperatureInUnit(weather.temperature, unit);
            return {
              period,
              label: night ? "Night" : "Day",
              icon: night && icon === "fa-sun" ? "fa-moon"
                : night && icon === "fa-cloud-sun" ? "fa-cloud-moon" : icon,
              iconImage: weather?.image ?? (weather && weatherIconImage(icon, condition, period, weather.special)),
              condition,
              tooltip: weather?.note ? `${condition} — ${weather.note}` : condition,
              temperature: weather ? `${temperature}°${unit}` : "—",
              temperatureLabel: weather ? `${temperature} degrees ${unitName}` : "Temperature unavailable",
              special: weather?.special === true,
              pending: !weather,
            };
          }),
        };
      }),
    };
  }

  refreshIfStale(): void {
    if (
      this.rendered &&
      (this.#displayedRevision !== calendarRevision ||
        readableCampaignDate() !== this.#displayedDate)
    )
      void this.render({ focus: false }).then((window) => window.refreshIfStale()).catch(report);
  }

  protected override _attachPartListeners(
    partId: string,
    html: HTMLElement,
    options: CrewRenderOptions,
  ): void {
    super._attachPartListeners(partId, html, options);
    html
      .querySelector("[data-calendar-manage]")
      ?.addEventListener("click", openCampaignCalendar);
    html.querySelector("[data-calendar-close]")?.addEventListener("click", () => {
      closeCampaignWeek();
      document.querySelector<HTMLElement>("#pneuma-crewtools-calendar .pneuma-calendar-date")?.focus();
    });
    html.querySelector("[data-calendar-edit-weather]")?.addEventListener("click", () => {
      if (!this.#displayedDate) return;
      const dates = calendarDates(parseDate(this.#displayedDate))
        .filter(canForecast)
        .map((date) => ({ iso: dateKey(date), label: `${weekDayFormat.format(date)}, ${cardDateFormat.format(date)}` }));
      void editCalendarWeather(dates).catch(report);
    });
  }
}

function setWeatherOpen(open: boolean): void {
  weatherOpen = open;
  document.body.toggleAttribute("data-pneuma-weather-open", open);
  if (!open) document.body.removeAttribute("data-pneuma-weather-ready");
  document.querySelector(".pneuma-calendar-date")?.setAttribute("aria-expanded", String(open));
}

function closeCampaignWeek(): void {
  if (!weatherOpen) return;
  setWeatherOpen(false);
  weatherOperation = weatherOperation.then(async () => {
    if (weatherOpen || !weekWindow?.rendered) return;
    weatherClosing = true;
    try {
      await weekWindow.close();
    } finally {
      weatherClosing = false;
    }
  }).catch(report);
}

function openCampaignWeek(): void {
  if (weatherOpen) {
    closeCampaignWeek();
    return;
  }
  updateHudPopupLayout();
  document.dispatchEvent(new Event("pneumaCrewWeatherOpened"));
  setWeatherOpen(true);
  requestForecast(true);
  if (!weekWindow) {
    weekWindow = new CampaignWeekWindow();
    weekWindow.addEventListener("close", () => {
      if (!weatherClosing) setWeatherOpen(false);
    });
  }
  weatherOperation = weatherOperation.then(async () => {
    if (!weatherOpen) return;
    const weather = await weekWindow!.render({ force: true });
    if (!weatherOpen) return;
    document.body.setAttribute("data-pneuma-weather-ready", "");
    weather.refreshIfStale();
  }).catch(error => { setWeatherOpen(false); report(error); });
}

// Retain the native node, including handlers and attributes, for exact restoration.
let displacedLogo: HTMLElement | null = null;
export const HIDE_HUD_SETTING = "hideCrewHud";
function hudHidden(): boolean {
  try {
    return game.settings.get(MODULE_ID, HIDE_HUD_SETTING) === true;
  } catch {
    return false;
  }
}
function renderCalendar(): void {
  if (!ready) return;
  requestForecast();
  weekWindow?.refreshIfStale();
  let root = document.getElementById("pneuma-crewtools-calendar");
  if (hudHidden()) {
    closeCampaignWeek();
    if (root) {
      if (displacedLogo && !document.getElementById("logo"))
        root.replaceWith(displacedLogo);
      else root.remove();
    }
    displacedLogo = null;
    refreshHudShortcuts();
    return;
  }
  if (!root) {
    root = document.createElement("div");
    root.id = "pneuma-crewtools-calendar";
    root.className = "pneuma-calendar";
    root.setAttribute("aria-label", "Crew Tools HUD");
    const controlsColumn = document.getElementById("ui-left-column-1");
    const logo = document.getElementById("logo");
    if (controlsColumn) {
      root.classList.add("pneuma-calendar--docked");
      controlsColumn.prepend(root);
    } else if (logo) {
      root.classList.add("pneuma-calendar--logo-slot");
      displacedLogo = logo;
      logo.replaceWith(root);
    } else {
      document.body.append(root);
    }
  }
  refreshHudShortcuts();
  let weekday = "",
    monthDay = "Calendar",
    year = "unavailable";
  try {
    const current = getCampaignDate();
    if (
      root.dataset.date === current &&
      root.querySelector(".pneuma-calendar-date")
    )
      return;
    root.dataset.date = current;
    const date = parseDate(current);
    weekday = date.toLocaleDateString("en-US", {
      weekday: "long",
      timeZone: "UTC",
    });
    monthDay = date.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    });
    year = String(date.getUTCFullYear()).padStart(4, "0");
  } catch {
    /* Keep the HUD usable when the date cannot be read. */
    delete root.dataset.date;
  }
  let label = root.querySelector<HTMLSpanElement>(".pneuma-calendar-date");
  if (!label) {
    label = document.createElement("span");
    label.className = "pneuma-calendar-date";
    label.setAttribute("role", "button");
    label.setAttribute("aria-controls", "pneuma-crewtools-calendar-week");
    label.setAttribute("aria-expanded", String(weatherOpen));
    label.tabIndex = 0;
    label.title = "Open campaign calendar";
    label.addEventListener("click", openCampaignWeek);
    label.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      openCampaignWeek();
    });
    const weekdayLine = document.createElement("span"),
      dayLine = document.createElement("span"),
      yearLine = document.createElement("span");
    weekdayLine.className = "pneuma-calendar-weekday";
    dayLine.className = "pneuma-calendar-month-day";
    yearLine.className = "pneuma-calendar-year";
    label.append(weekdayLine, dayLine, yearLine);
    root.prepend(label);
  }
  const weekdayLine = label.querySelector<HTMLSpanElement>(
    ".pneuma-calendar-weekday",
  )!;
  weekdayLine.textContent = weekday;
  weekdayLine.hidden = !weekday;
  label.querySelector(".pneuma-calendar-month-day")!.textContent = monthDay;
  label.querySelector(".pneuma-calendar-year")!.textContent = year;
  label.setAttribute(
    "aria-label",
    [weekday, monthDay, year].filter(Boolean).join(", "),
  );
}
export function registerCampaignCalendar(
  refreshHud: () => void = () => {},
): void {
  registerCalendarHolidays(refreshOpenCalendar);
  registerWeather(refreshOpenCalendar, () => requestForecast(true));
  registerCalendarWeatherMenu();
  document.addEventListener("pneumaCrewMapOpened", closeCampaignWeek);
  document.addEventListener("pneumaCrewBiomonitorOpened", closeCampaignWeek);
  document.addEventListener("pneumaCrewNetrunnerOpened", closeCampaignWeek);
  // User preference applies immediately and never changes the campaign clock.
  game.settings.register(MODULE_ID, HIDE_HUD_SETTING, {
    name: "Hide Crew Tools HUD",
    hint: "Hide the entire calendar and Hub HUD for your user and restore the original Foundry logo. Token Controls shortcuts remain available according to your shortcut setting.",
    scope: "user",
    config: true,
    type: Boolean,
    default: false,
    onChange: () => {
      renderCalendar();
      refreshHud();
    },
  });
  Hooks.on("updateWorldTime", () => renderCalendar());
  Hooks.on("userConnected", (user) => {
    if (!user.isGM) return;
    requestForecast(true);
    refreshOpenCalendar();
  });
}
export function readyCampaignCalendar(): void {
  ready = true;
  renderCalendar();
}
