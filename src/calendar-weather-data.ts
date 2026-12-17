export type TemperatureUnit = "F" | "C";

export function temperatureInUnit(fahrenheit: number, unit: TemperatureUnit): number {
  return unit === "C" ? Math.round((fahrenheit - 32) * 5 / 9) : fahrenheit;
}

export function temperatureInFahrenheit(value: number, unit: TemperatureUnit): number {
  return unit === "C" ? Math.round(value * 9 / 5 + 32) : value;
}

export const WEATHER_SEASONS = [
  {
    key: "winter",
    name: "December–February",
    temperatures: [
      [41, 29, 10],
      [46, 34, 30],
      [56, 44, 50],
      [66, 54, 60],
    ],
    previousConditionEnds: [25, 42, 58, 69, 76, 92, 98, 100],
  },
  {
    key: "spring",
    name: "March–May",
    temperatures: [
      [48, 32, 10],
      [58, 42, 40],
      [68, 52, 50],
      [78, 62, 60],
    ],
    previousConditionEnds: [39, 58, 71, 80, 88, 95, 98, 100],
  },
  {
    key: "summer",
    name: "June–August",
    temperatures: [
      [70, 50, 10],
      [80, 60, 30],
      [90, 70, 50],
      [100, 80, 60],
    ],
    previousConditionEnds: [55, 72, 81, 89, 96, 98, 99, 100],
  },
  {
    key: "fall",
    name: "September–November",
    temperatures: [
      [48, 32, 10],
      [68, 52, 40],
      [78, 62, 50],
      [88, 72, 60],
    ],
    previousConditionEnds: [47, 64, 75, 83, 92, 97, 98, 100],
  },
] as const;

export const LEGACY_WEATHER_CONDITIONS = [
  ["Clear skies", "fa-sun"],
  ["High clouds", "fa-cloud-sun"],
  ["Low cloud cover", "fa-cloud"],
  ["Coastal fog", "fa-smog"],
  ["Industrial haze", "fa-smog"],
  ["Passing showers", "fa-cloud-rain"],
  ["Sustained rain", "fa-cloud-showers-heavy"],
  ["Roll rare weather", ""],
] as const;

type ConditionRange = readonly [name: string, icon: string, end: number];
const RARE_ROLL = ["Roll rare weather", "", 60] as const;
const SEASON_CONDITIONS: Record<
  (typeof WEATHER_SEASONS)[number]["key"],
  readonly ConditionRange[]
> = {
  winter: [
    ["Clear and crisp", "fa-sun", 5],
    ["Clear skies", "fa-sun", 10],
    ["Light sleet", "fa-cloud-rain", 15],
    ["Light wintry rain", "fa-cloud-rain", 20],
    ["Overcast skies", "fa-cloud", 30],
    ["Low overcast", "fa-cloud", 40],
    ["Heavy wintry mix", "fa-cloud-showers-heavy", 50],
    RARE_ROLL,
  ],
  spring: [
    ["Clear skies", "fa-sun", 10],
    ["Passing showers", "fa-cloud-rain", 20],
    ["Steady light rain", "fa-cloud-rain", 30],
    ["Overcast skies", "fa-cloud", 35],
    ["Low overcast", "fa-cloud", 40],
    ["Persistent downpour", "fa-cloud-showers-heavy", 45],
    ["Strong downpour", "fa-cloud-showers-heavy", 50],
    RARE_ROLL,
  ],
  summer: [
    ["Gentle rainfall", "fa-cloud-rain", 5],
    ["Passing showers", "fa-cloud-rain", 10],
    ["Clear skies", "fa-sun", 20],
    ["Clear with a breeze", "fa-sun", 30],
    ["Overcast skies", "fa-cloud", 40],
    ["Low overcast", "fa-cloud", 45],
    ["Bright overcast", "fa-cloud", 50],
    RARE_ROLL,
  ],
  fall: [
    ["Light sleet", "fa-cloud-rain", 5],
    ["Light wintry rain", "fa-cloud-rain", 10],
    ["Clear skies", "fa-sun", 20],
    ["Clear with a breeze", "fa-sun", 30],
    ["Overcast skies", "fa-cloud", 40],
    ["Low overcast", "fa-cloud", 45],
    ["Bright overcast", "fa-cloud", 50],
    RARE_ROLL,
  ],
};

const NIGHT_CHANGE = [
  ["Hold", "", "Keep the daytime conditions."],
  ["Ease", "", "Rain tapers to drizzle. Dry conditions shift to coastal fog."],
  ["Reroll", "", "Roll again on the seasonal conditions table."],
] as const;

export const LEGACY_RARE_WEATHER = [
  [
    "Rust-colored drizzle",
    "fa-cloud-rain",
    "Fine reddish droplets leave a gritty residue on exposed surfaces.",
  ],
  [
    "Caustic squall",
    "fa-cloud-showers-heavy",
    "A sharp-smelling downpour drives pedestrians under cover.",
  ],
  ["Windblown ash", "fa-wind", "Gusts carry gray flakes through the streets."],
  [
    "Ground-level chemical fog",
    "fa-smog",
    "A thin layer of sharp-smelling mist gathers near pavement.",
  ],
  [
    "Heat burst",
    "fa-temperature-high",
    "A short surge of hot air makes enclosed streets feel stifling.",
  ],
  [
    "Dry lightning",
    "fa-bolt",
    "Scattered flashes light up the sky without rain.",
  ],
] as const;

export const COLD_EXTREME = "Cold Snap";
export const WARM_EXTREME = "Heat Wave";

export const RARE_WEATHER_RENAMES: ReadonlyMap<string, string> = new Map([
  ["Irradiated gale", "Radioactive Windstorm"],
  ["Windblown ash", "Ash Storm"],
  ["Street flooding", "Flooding"],
  ["Rust-colored drizzle", "Blood Rain"],
  ["Caustic squall", "Acid Rain"],
  ["Severe thunder cell", "Deadly Thunderstorm"],
  ["Ground-level chemical fog", "Inversion Smog"],
  ["Deep freeze", COLD_EXTREME],
  ["Heat burst", WARM_EXTREME],
  ["Dust squall", "Dust Storm"],
]);

const RARE_WEATHER = [
  [
    "Irradiated gale",
    "fa-radiation",
    "Gusts carry contaminated dust into exposed streets.",
    10,
  ],
  [...LEGACY_RARE_WEATHER[2], 20],
  [
    "Street flooding",
    "fa-water",
    "Water collects on streets and spills into low entrances.",
    30,
  ],
  [...LEGACY_RARE_WEATHER[0], 40],
  [...LEGACY_RARE_WEATHER[1], 50],
  [...LEGACY_RARE_WEATHER[5], 55],
  [
    "Severe thunder cell",
    "fa-cloud-bolt",
    "Hard rain and nearby lightning roll through the city.",
    60,
  ],
  [...LEGACY_RARE_WEATHER[3], 70],
  [
    "Deep freeze",
    "fa-temperature-low",
    "A sharp freeze leaves exposed surfaces slick with ice.",
    75,
  ],
  [...LEGACY_RARE_WEATHER[4], 80],
  [
    "Dust squall",
    "fa-wind",
    "A wall of grit briefly cuts visibility across open ground.",
    90,
  ],
] as const;

type WeatherTableRow = readonly [name: string, icon: string, note?: string];

const TEMPERATURE_BANDS = [
  "Cold edge",
  "Lower band",
  "Milder band",
  "Warm edge",
] as const;

export const WEATHER_TABLES = [
  ...WEATHER_SEASONS.map(({ key, name }) => ({
    key,
    name,
    ends: SEASON_CONDITIONS[key].map(([, , end]) => end),
    formula: "1d60",
    rows: SEASON_CONDITIONS[key].map(([label, icon]): WeatherTableRow => [
      label,
      icon,
    ]),
  })),
  ...WEATHER_SEASONS.map(({ key, name, temperatures }) => ({
    key: `${key}-temperature` as const,
    name: `${name} Temperature`,
    ends: temperatures.map(([, , end]) => end),
    formula: "1d60",
    rows: temperatures.map(([high, low], index): WeatherTableRow => [
      TEMPERATURE_BANDS[index]!,
      "",
      `High: ${high} °F (${temperatureInUnit(high, "C")} °C)\nLow: ${low} °F (${temperatureInUnit(low, "C")} °C)`,
    ]),
  })),
  {
    key: "night",
    name: "Night Change",
    ends: [13, 18, 20],
    formula: "1d20",
    rows: NIGHT_CHANGE,
  },
  {
    key: "rare",
    name: "Rare Weather",
    ends: RARE_WEATHER.map(([, , , end]) => end),
    formula: "1d90",
    rows: RARE_WEATHER.map(([name, icon, note]): WeatherTableRow => [
      RARE_WEATHER_RENAMES.get(name) ?? name,
      icon,
      note,
    ]),
  },
] as const;

export type WeatherTableKey = (typeof WEATHER_TABLES)[number]["key"];
