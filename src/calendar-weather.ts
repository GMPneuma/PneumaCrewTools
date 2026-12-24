import { isPrimaryGM } from "./action-coordinator";
import { parseDate } from "./calendar-date";
import {
  COLD_EXTREME,
  LEGACY_RARE_WEATHER,
  LEGACY_WEATHER_CONDITIONS,
  RARE_WEATHER_RENAMES,
  WARM_EXTREME,
  WEATHER_SEASONS,
  WEATHER_TABLES,
  temperatureInUnit,
  type TemperatureUnit,
  type WeatherTableKey,
} from "./calendar-weather-data";
import { weatherIconImage } from "./calendar-weather-icons";
import { MODULE_ID } from "./constants";
import { rollTableReadOnly, tableResultText } from "./table-roll";

export type WeatherPeriod = "day" | "night";

interface WeatherCondition {
  name: string;
  icon: string;
  image?: string;
  note: string;
  special: boolean;
}

interface Forecast extends WeatherCondition {
  temperature: number;
}

type ForecastDay = Partial<Record<WeatherPeriod, Forecast>>;
type Forecasts = Record<string, ForecastDay>;
type WeatherTableChoices = Partial<Record<WeatherTableKey, string>>;

const FORECAST_SETTING = "calendarForecast";
const TABLE_SETTING = "calendarWeatherTables";
const TEMPERATURE_SETTING = "calendarWeatherTemperatureUnit";
const FOLDER_NAME = "CrewTools Weather";
const TABLE_FLAG = "calendarWeatherTable";
const RARE_RESULT = "roll rare weather";
const NIGHT_ACTIONS = new Set(["hold", "ease", "reroll"]);
const DEFAULT_ICON = "fa-cloud";
const DEFAULT_RESULT_IMAGES = new Set([
  "icons/svg/d20-black.svg",
  "icons/svg/d20-grey.svg",
]);
const DRIZZLE: WeatherCondition = {
  name: "Passing drizzle",
  icon: "fa-cloud-rain",
  note: "",
  special: false,
};
const COASTAL_FOG: WeatherCondition = {
  name: "Coastal fog",
  icon: "fa-smog",
  note: "",
  special: false,
};
let queue: Promise<unknown> = Promise.resolve();
let starterTablesChecked = false;
const temperatureTablesChecked = new WeakSet<FoundryRollTable>();

function serialize<T>(operation: () => Promise<T>): Promise<T> {
  const task = queue.then(operation);
  queue = task.catch(() => undefined);
  return task;
}

export function registerWeather(
  onForecastChange: () => void,
  onTableChange: () => void,
): void {
  game.settings.register(MODULE_ID, FORECAST_SETTING, {
    name: "Calendar Forecast",
    scope: "world",
    config: false,
    type: Object,
    default: {},
    onChange: onForecastChange,
  });
  game.settings.register(MODULE_ID, TABLE_SETTING, {
    name: "Calendar Weather Tables",
    scope: "world",
    config: false,
    type: Object,
    default: {},
    onChange: onTableChange,
  });
  game.settings.register(MODULE_ID, TEMPERATURE_SETTING, {
    name: "Weather Temperature Unit",
    hint: "Choose the temperature unit for your campaign calendar and weather editor.",
    scope: "user",
    config: true,
    type: String,
    default: "F",
    choices: { F: "Fahrenheit (°F)", C: "Celsius (°C)" },
    onChange: onForecastChange,
  });
}

export function weatherTemperatureUnit(): TemperatureUnit {
  return game.settings.get(MODULE_ID, TEMPERATURE_SETTING) === "C" ? "C" : "F";
}

export function savedForecasts(): Forecasts {
  return (
    (game.settings.get(MODULE_ID, FORECAST_SETTING) as Forecasts | undefined) ??
    {}
  );
}

export function weatherTableChoices(): WeatherTableChoices {
  return (
    (game.settings.get(MODULE_ID, TABLE_SETTING) as
      WeatherTableChoices | undefined) ?? {}
  );
}

export async function saveWeatherTableChoices(
  choices: WeatherTableChoices,
): Promise<void> {
  if (!isPrimaryGM())
    throw new Error("Foundry's designated GM manages campaign weather.");
  await game.settings.set(MODULE_ID, TABLE_SETTING, choices);
}

function seasonFor(date: string) {
  return WEATHER_SEASONS[
    Math.floor(((parseDate(date).getUTCMonth() + 1) % 12) / 3)
  ]!;
}

function findTable(
  key: WeatherTableKey,
  choices: WeatherTableChoices,
): FoundryRollTable | undefined {
  const selected = choices[key];
  return Array.from(game.tables).find((table) =>
    selected
      ? table.id === selected
      : table.getFlag(MODULE_ID, TABLE_FLAG) === key,
  );
}

export function starterWeatherTableData(
  spec: (typeof WEATHER_TABLES)[number],
  folder: string,
) {
  return {
    name: `Weather – ${spec.name}`,
    folder,
    formula: spec.formula,
    replacement: true,
    displayRoll: true,
    flags: { [MODULE_ID]: { [TABLE_FLAG]: spec.key } },
    results: spec.rows.map(([name, icon, note], index) => {
      const minimum = (spec.ends[index - 1] ?? 0) + 1;
      const maximum = spec.ends[index]!;
      const img = weatherIconImage(icon, name, "day", spec.key === "rare");
      return {
        type: "text",
        name,
        ...(img ? { img } : {}),
        description: [
          icon && `<p>Icon: ${icon}</p>`,
          ...(note?.split("\n").map((line) => `<p>${line}</p>`) ?? []),
        ]
          .filter(Boolean)
          .join(""),
        range: [minimum, maximum],
        weight: maximum - minimum + 1,
        drawn: false,
      };
    }),
  };
}

function resultArtwork(result: FoundryTableResult): string | undefined {
  const image = result.img?.trim();
  return image && !DEFAULT_RESULT_IMAGES.has(image) ? image : undefined;
}

function legacyStarterResults(
  table: FoundryRollTable,
  key: WeatherTableKey,
): FoundryTableResult[] | undefined {
  const rare = key === "rare";
  const season = WEATHER_SEASONS.find((entry) => entry.key === key);
  const ends = rare ? [5, 9, 13, 16, 19, 20] : season?.previousConditionEnds;
  if (
    !ends ||
    table.formula?.trim() !== (rare ? "1d20" : "1d100") ||
    table.replacement === false
  )
    return;
  const previous: readonly (readonly [string, string, string?])[] = rare
    ? LEGACY_RARE_WEATHER
    : LEGACY_WEATHER_CONDITIONS;
  const results = Array.from(table.results ?? []).sort(
    (a, b) => (a.range?.[0] ?? 0) - (b.range?.[0] ?? 0),
  );
  if (results.length !== previous.length) return;
  const original = previous.every(([name, icon, note], index) => {
    const result = results[index]!;
    const first = (ends[index - 1] ?? 0) + 1;
    const last = ends[index]!;
    if (
      result.type !== "text" ||
      result.name !== name ||
      result.drawn ||
      result.range?.[0] !== first ||
      result.range[1] !== last ||
      result.weight !== last - first + 1
    )
      return false;
    const condition = asCondition(result, rare);
    return (
      condition.note === (note ?? "") &&
      condition.icon === (icon || DEFAULT_ICON) &&
      (rare ||
        !condition.image ||
        condition.image === weatherIconImage(icon, name, "day", false))
    );
  });
  return original ? results : undefined;
}

async function updateStarterTables(): Promise<void> {
  if (starterTablesChecked) return;
  for (const table of game.tables) {
    if (!isPrimaryGM()) return;
    const key = table.getFlag(MODULE_ID, TABLE_FLAG);
    const spec = WEATHER_TABLES.find((entry) => entry.key === key);
    if (!spec) continue;
    const legacy = legacyStarterResults(table, spec.key);
    if (legacy) {
      // Keep the world table and embedded result IDs so references survive the upgrade.
      const data = starterWeatherTableData(spec, "");
      const results = data.results.map((result, index) => {
        const previous =
          spec.key === "rare"
            ? legacy.find(
                (entry) =>
                  (RARE_WEATHER_RENAMES.get(entry.name ?? "") ?? entry.name) ===
                  result.name,
              )
            : legacy[index];
        if (!previous) return { _id: foundry.utils.randomID(16), ...result };
        const image = spec.key === "rare" ? resultArtwork(previous) : undefined;
        return {
          ...previous.toObject(),
          ...result,
          ...(image ? { img: image } : {}),
        };
      });
      await table.update({ formula: data.formula, results });
      continue;
    }
    const updates: { _id: string; name?: string; img?: string }[] = [];
    for (const result of table.results ?? []) {
      if (result.type !== "text") continue;
      const renamed =
        spec.key === "rare" && RARE_WEATHER_RENAMES.get(result.name ?? "");
      if (renamed) {
        updates.push({ _id: result.id, name: renamed });
        continue;
      }
      if (resultArtwork(result)) continue;
      if (!spec.rows.some(([name, icon]) => icon && name === result.name))
        continue;
      const { name, icon, special } = asCondition(result, spec.key === "rare");
      const img = weatherIconImage(icon, name, "day", special);
      if (img) updates.push({ _id: result.id, img });
    }
    if (updates.length)
      await table.updateEmbeddedDocuments("TableResult", updates);
  }
  starterTablesChecked = true;
}

async function ensureWeatherTables(
  choices: WeatherTableChoices,
): Promise<void> {
  const missing = WEATHER_TABLES.filter(
    ({ key }) => !choices[key] && !findTable(key, choices),
  );
  if (!missing.length || !isPrimaryGM()) return;
  const folder =
    Array.from(game.folders).find(
      (entry) =>
        entry.type === "RollTable" &&
        entry.name === FOLDER_NAME &&
        !entry.folder,
    ) ??
    (await foundry.documents.Folder.implementation.create({
      name: FOLDER_NAME,
      type: "RollTable",
      folder: null,
      sorting: "a",
    }));
  for (const spec of missing) {
    if (!isPrimaryGM()) return;
    await foundry.documents.RollTable.implementation.create(
      starterWeatherTableData(spec, folder.id),
    );
  }
}

async function updateTemperatureTables(choices: WeatherTableChoices): Promise<void> {
  const keys = WEATHER_TABLES.filter(({ key }) => key.endsWith("-temperature")).map(({ key }) => key);
  const configured = new Set(keys.map((key) => choices[key]).filter(Boolean));
  for (const table of game.tables) {
    if (!isPrimaryGM()) return;
    if (temperatureTablesChecked.has(table) ||
        (!configured.has(table.id) && !keys.some((key) => table.getFlag(MODULE_ID, TABLE_FLAG) === key))) continue;
    const updates = [];
    for (const result of table.results ?? []) {
      if (result.type !== "text" || !result.id || !result.description) continue;
      const description = result.description.replace(
        /(^|>)([ \t]*(?:High|Low)[ \t]*:[ \t]*)([+-]?\d+)(?:[ \t]*(?:°|&deg;|&#176;)?[ \t]*F)?(?=[ \t]*(?:<|$))/gim,
        (_line, prefix, label, value) => `${prefix}${label}${value} °F (${temperatureInUnit(Number(value), "C")} °C)`,
      );
      if (description !== result.description) updates.push({ _id: result.id, description });
    }
    if (updates.length) await table.updateEmbeddedDocuments("TableResult", updates);
    temperatureTablesChecked.add(table);
  }
}

function asCondition(
  result: FoundryTableResult,
  special: boolean,
): WeatherCondition {
  const name = result.name?.trim() ?? "";
  const lines = tableResultText(result)
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines[0] === name) lines.shift();
  const icon =
    lines
      .find((line) => /^Icon:\s*fa-[a-z0-9-]+$/i.test(line))
      ?.replace(/^Icon:\s*/i, "")
      .toLowerCase() ?? DEFAULT_ICON;
  const note = lines.filter((line) => !/^Icon:/i.test(line)).join(" ");
  return { name, icon, image: resultArtwork(result), note, special };
}

async function rollWeatherResult(
  key: WeatherTableKey,
  choices: WeatherTableChoices,
) {
  const table = findTable(key, choices);
  if (!table)
    throw new Error(
      `The ${key} weather table is missing. Check Calendar Weather settings.`,
    );
  if (!table.formula?.trim())
    throw new Error(`Set a roll formula on “${table.name}”.`);
  const { results } = await rollTableReadOnly(table);
  const result = results[0];
  if (!result || result.type !== "text" || !result.name?.trim())
    throw new Error(
      `“${table.name}” needs named text results for its roll ranges.`,
    );
  return { result, table };
}

async function rollCondition(
  key: WeatherTableKey,
  choices: WeatherTableChoices,
): Promise<WeatherCondition> {
  const { result } = await rollWeatherResult(key, choices);
  return asCondition(result, key === "rare");
}

async function rollTemperatureBand(
  key: WeatherTableKey,
  choices: WeatherTableChoices,
) {
  const { result, table } = await rollWeatherResult(key, choices);
  const values = tableResultText(result).split("\n").map((line) =>
    line.match(/^\s*(High|Low)\s*:\s*([+-]?\d+)(?:\s*°?\s*F(?:\s*\(\s*[+-]?\d+\s*°?\s*C\s*\))?)?\s*$/i),
  );
  const high = Number(
    values.find((value) => value?.[1]?.toLowerCase() === "high")?.[2],
  );
  const low = Number(
    values.find((value) => value?.[1]?.toLowerCase() === "low")?.[2],
  );
  if (!Number.isSafeInteger(high) || !Number.isSafeInteger(low) || high < low)
    throw new Error(
      `“${table.name}” result “${result.name}” needs separate High and Low lines in whole degrees Fahrenheit, with High at or above Low.`,
    );
  return { high, low };
}

async function rollRare(
  choices: WeatherTableChoices,
  cold: boolean,
): Promise<WeatherCondition> {
  const { result, table } = await rollWeatherResult("rare", choices);
  if (
    table.getFlag(MODULE_ID, TABLE_FLAG) === "rare" &&
    (result.name === COLD_EXTREME || result.name === WARM_EXTREME)
  ) {
    // These two rows share one event. Use the matching variant from the same table.
    const desired = cold ? COLD_EXTREME : WARM_EXTREME;
    const variant = Array.from(table.results ?? []).find(
      (row) => row.type === "text" && row.name === desired,
    );
    if (variant) return asCondition(variant, true);
  }
  return asCondition(result, true);
}

async function rollSeasonal(
  key: WeatherTableKey,
  choices: WeatherTableChoices,
  cold: boolean,
): Promise<WeatherCondition> {
  const result = await rollCondition(key, choices);
  return result.name.toLowerCase() === RARE_RESULT
    ? rollRare(choices, cold)
    : result;
}

function easedWeather(day: WeatherCondition): WeatherCondition {
  // Preserve the existing Ease result for the renamed Dust squall.
  return (day.special && day.name === RARE_WEATHER_RENAMES.get("Dust squall")) ||
    /rain|shower|squall|drizzle|sleet|wintry mix|downpour/i.test(day.name)
    ? DRIZZLE
    : COASTAL_FOG;
}

async function rollNight(
  key: WeatherTableKey,
  choices: WeatherTableChoices,
  day: WeatherCondition,
  cold: boolean,
): Promise<WeatherCondition> {
  const change = await rollCondition("night", choices);
  switch (change.name.toLowerCase()) {
    case "hold":
      return day.special ? rollSeasonal(key, choices, cold) : day;
    case "ease":
      return easedWeather(day);
    case "reroll":
      return rollSeasonal(key, choices, cold);
    case RARE_RESULT:
      return rollRare(choices, cold);
    default:
      return change;
  }
}

function rollTemperature(formula: string): Promise<number> {
  return new foundry.dice.Roll(formula)
    .evaluate({ allowInteractive: false })
    .then((roll) => roll.total);
}

async function forecastFor(
  date: string,
  choices: WeatherTableChoices,
  existing: ForecastDay,
): Promise<ForecastDay> {
  const { key } = seasonFor(date);
  const { high, low } = await rollTemperatureBand(
    `${key}-temperature`,
    choices,
  );
  const offset = await rollTemperature("2d8 - 9");
  const cold = (high + low) / 2 + offset <= 60;
  const day = existing.day ?? {
    ...(await rollSeasonal(key, choices, cold)),
    temperature: high + offset + (await rollTemperature("1d6 - 1d6")),
  };
  let night = existing.night;
  if (!night) {
    const temperature = low + offset + (await rollTemperature("1d6 - 1d6"));
    night = {
      ...(await rollNight(key, choices, day, cold)),
      temperature: existing.day
        ? temperature
        : Math.min(temperature, day.temperature),
    };
  }
  return { day, night };
}

export function ensureForecasts(dates: readonly string[]): Promise<void> {
  return serialize(async () => {
    if (!isPrimaryGM()) return;
    await updateStarterTables().catch((error) =>
      console.warn(MODULE_ID + " | Updating starter weather tables", error),
    );
    if (!isPrimaryGM()) return;
    const choices = weatherTableChoices();
    await ensureWeatherTables(choices);
    await updateTemperatureTables(choices).catch((error) =>
      console.warn(MODULE_ID + " | Updating weather temperature labels", error),
    );
    if (!isPrimaryGM()) return;
    const saved = savedForecasts();
    const updated = { ...saved };
    let renamed = false;
    for (const [date, day] of Object.entries(saved)) {
      for (const period of ["day", "night"] as const) {
        const forecast = day[period];
        const name = forecast?.special && RARE_WEATHER_RENAMES.get(forecast.name);
        if (forecast && name) {
          updated[date] = { ...updated[date], [period]: { ...forecast, name } };
          renamed = true;
        }
      }
    }
    const missing = dates.filter(
      (date) => !saved[date]?.day || !saved[date]?.night,
    );
    if (!missing.length && !renamed) return;
    for (const date of missing)
      updated[date] = await forecastFor(date, choices, updated[date] ?? {});
    if (isPrimaryGM())
      await game.settings.set(MODULE_ID, FORECAST_SETTING, updated);
  });
}

export function weatherOptions(
  date: string,
  period: WeatherPeriod,
): WeatherCondition[] {
  const choices = weatherTableChoices();
  const season = seasonFor(date);
  const keys: WeatherTableKey[] =
    period === "night" ? [season.key, "night", "rare"] : [season.key, "rare"];
  const options = new Map<string, WeatherCondition>();
  for (const key of keys) {
    for (const result of findTable(key, choices)?.results ?? []) {
      if (result.type !== "text") continue;
      const condition = asCondition(result, key === "rare");
      const name = condition.name.toLowerCase();
      if (
        name &&
        name !== RARE_RESULT &&
        !(key === "night" && NIGHT_ACTIONS.has(name))
      )
        options.set(condition.name, condition);
    }
  }
  if (period === "night")
    for (const condition of [DRIZZLE, COASTAL_FOG])
      if (!options.has(condition.name)) options.set(condition.name, condition);
  const current = savedForecasts()[date]?.[period];
  if (current) {
    const configured = options.get(current.name);
    options.set(
      current.name,
      configured
        ? { ...current, image: configured.image, special: current.special || configured.special }
        : current,
    );
  }
  return Array.from(options.values());
}

export interface WeatherEdit {
  date: string;
  period: WeatherPeriod;
  condition?: WeatherCondition;
  temperature?: number;
}

export function saveWeatherEdits(edits: readonly WeatherEdit[]): Promise<void> {
  return serialize(async () => {
    if (!isPrimaryGM())
      throw new Error("Foundry's designated GM manages campaign weather.");
    if (!edits.length) return;
    const updated = { ...savedForecasts() };
    for (const edit of edits) {
      const { date, period } = edit;
      parseDate(date);
      const day = updated[date];
      const condition = edit.condition ?? day?.[period];
      const temperature = edit.temperature ?? day?.[period]?.temperature;
      const label = `${date} ${period}`;
      if (!condition) throw new Error(`Choose a weather type for ${label}.`);
      if (temperature === undefined || !Number.isSafeInteger(temperature))
        throw new Error(`Enter a whole-number temperature for ${label}.`);
      updated[date] = { ...day, [period]: { ...condition, temperature } };
    }
    await game.settings.set(MODULE_ID, FORECAST_SETTING, updated);
  });
}
