import { isPrimaryGM } from "./action-coordinator";
import { bindHolidayEditor, embeddedHolidayEditor } from "./calendar-holidays";
import { temperatureInFahrenheit, temperatureInUnit, WEATHER_TABLES } from "./calendar-weather-data";
import {
  savedForecasts,
  saveWeatherEdits,
  saveWeatherTableChoices,
  weatherOptions,
  weatherTableChoices,
  weatherTemperatureUnit,
  type WeatherEdit,
} from "./calendar-weather";
import { MODULE_ID } from "./constants";
import { crewDialog } from "./crew-dialog";
import { CrewToolsForm } from "./foundry-form";
import { recordEscape } from "./journal-format";

class CalendarWeatherSettings extends CrewToolsForm {
  static override DEFAULT_OPTIONS: CrewApplicationOptions = {
    id: `${MODULE_ID}-calendar-weather`,
    position: { width: 540, height: "auto" },
    window: { title: "Calendar Weather" },
  };

  static override PARTS = {
    content: {
      template: `modules/${MODULE_ID}/templates/calendar-weather-settings.hbs`,
      scrollable: [".pneuma-window-body"],
    },
  };

  override getData() {
    const choices = weatherTableChoices();
    const tables = Array.from(game.tables).sort((a, b) =>
      a.name.localeCompare(b.name),
    );
    const rows = WEATHER_TABLES.map(({ key, name }) => ({
      key,
      name,
      selected: choices[key],
      missing:
        choices[key] && !tables.some((table) => table.id === choices[key]),
      options: tables.map((table) => ({
        id: table.id,
        name: table.name,
        selected: choices[key] === table.id,
      })),
    }));
    return {
      groups: [
        {
          name: "Conditions",
          rows: rows.filter(({ key }) => !key.endsWith("-temperature")),
        },
        {
          name: "Temperature",
          rows: rows.filter(({ key }) => key.endsWith("-temperature")),
        },
      ],
    };
  }

  protected override async _updateObject(
    _event: Event,
    data: Record<string, unknown>,
  ): Promise<void> {
    try {
      const choices = Object.fromEntries(
        WEATHER_TABLES.map(({ key }) => [key, String(data[key] ?? "")]),
      );
      await saveWeatherTableChoices(choices);
      await this.close();
    } catch (error) {
      ui.notifications.error(
        error instanceof Error
          ? error.message
          : "The weather tables could not be saved.",
      );
    }
  }
}

export function registerCalendarWeatherMenu(): void {
  game.settings.registerMenu(MODULE_ID, "calendarWeatherMenu", {
    name: "Calendar Weather",
    label: "Configure Weather Tables",
    hint: "Use the starter RollTables or choose your own world RollTables for the forecast.",
    icon: "fas fa-cloud-sun",
    type: CalendarWeatherSettings,
    restricted: true,
  });
}

function weatherOptionGroups(
  choices: ReturnType<typeof weatherOptions>,
): string {
  const groups = [
    { label: "Regular Weather", options: [] as string[] },
    { label: "Extreme Weather", options: [] as string[] },
  ];
  choices.forEach((choice, index) => {
    groups[choice.special ? 1 : 0]!.options.push(
      `<option value="${index}">${recordEscape(choice.name)}</option>`,
    );
  });
  return groups
    .filter(({ options }) => options.length)
    .map(
      ({ label, options }) =>
        `<optgroup label="${label}">${options.join("")}</optgroup>`,
    )
    .join("");
}

export async function editCalendarWeather(
  dates: readonly { iso: string; label: string }[],
): Promise<void> {
  if (!isPrimaryGM() || !dates.length) return;
  const unit = weatherTemperatureUnit();
  const unitName = unit === "C" ? "Celsius" : "Fahrenheit";
  const forecasts = savedForecasts();
  const days = dates.map(({ iso, label }) => ({
    label,
    periods: (["day", "night"] as const).map((period) => {
      const current = forecasts[iso]?.[period];
      return {
        date: iso,
        period,
        id: `weather-${iso}-${period}`,
        choices: weatherOptions(iso, period),
        current,
        displayedTemperature: current ? String(temperatureInUnit(current.temperature, unit)) : "",
      };
    }),
  }));
  const rows = days.flatMap(({ periods }) => periods);
  const holidays = await embeddedHolidayEditor();

  await crewDialog(
    {
      title: "Weather & Holidays",
      render: bindHolidayEditor,
      content: `<div class="pneuma-weather-editor">
        <div class="pneuma-weather-heading" aria-hidden="true">
          <strong>Date</strong>
          <strong><i class="fas fa-sun"></i> Day · °${unit}</strong>
          <strong><i class="fas fa-moon"></i> Night · °${unit}</strong>
        </div>
        ${days
          .map(
            ({ label, periods }) => `<div class="pneuma-weather-day" role="group" aria-label="${recordEscape(label)}">
          <strong>${recordEscape(label)}</strong>
          ${periods
            .map(({ id, period, choices, current, displayedTemperature }) => {
              const periodName = period === "day" ? "Day" : "Night";
              const unchanged = current
                ? `Keep ${recordEscape(current.name)}`
                : "Choose weather";
              return `<div class="pneuma-weather-editor-row">
              <span class="pneuma-weather-period">${periodName}</span>
              <select id="${id}-condition" name="${id}-condition" aria-label="${periodName} weather">
                <option value="">${unchanged}</option>${weatherOptionGroups(choices)}
              </select>
              <label class="pneuma-weather-editor-temperature">
                <input name="${id}-temperature" type="number" step="1" value="${displayedTemperature}" aria-label="${periodName} temperature in degrees ${unitName}">
                <span aria-hidden="true">°${unit}</span>
              </label>
            </div>`;
            })
            .join("")}
        </div>`,
          )
          .join("")}
      </div>${holidays.content}`,
      default: "save",
      buttons: {
        cancel: { label: "Cancel" },
        save: {
          label: "Save Changes",
          icon: "fas fa-save",
          async callback(html) {
            const edits: WeatherEdit[] = [];
            for (const { date, period, id, choices, displayedTemperature } of rows) {
              const selection = html.querySelector<HTMLSelectElement>(
                `[name="${id}-condition"]`,
              )?.value;
              const input = html.querySelector<HTMLInputElement>(
                `[name="${id}-temperature"]`,
              );
              if (selection === undefined || !input) continue;
              const condition =
                selection === "" ? undefined : choices[Number(selection)];
              if (selection !== "" && !condition)
                throw new Error(`Choose a weather type for ${date} ${period}.`);
              const changedTemperature = input.value !== displayedTemperature;
              const temperature = Number(input.value);
              if (
                input.validity.badInput ||
                (changedTemperature && (!input.value.trim() || !Number.isSafeInteger(temperature)))
              )
                throw new Error(
                  `Enter a whole-number temperature for ${date} ${period}.`,
                );
              if (condition || changedTemperature) {
                edits.push({
                  date,
                  period,
                  condition,
                  temperature: changedTemperature
                    ? temperatureInFahrenheit(temperature, unit)
                    : undefined,
                });
              }
            }
            const saveHolidays = holidays.prepareSave(html);
            await saveWeatherEdits(edits);
            await saveHolidays?.();
          },
        },
      },
    },
    { width: 780, height: 540, resizable: true, classes: ["pneuma-calendar-editor"] },
  ).render({ force: true });
}
