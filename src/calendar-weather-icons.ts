import type { WeatherPeriod } from "./calendar-weather";
import { MODULE_ID } from "./constants";

// Keep persisted forecasts and native RollTable icon choices compatible.
export function weatherIconImage(
  icon: string,
  condition: string,
  period: WeatherPeriod,
  special: boolean,
): string | undefined {
  const name = condition.toLowerCase();
  let asset: string;
  switch (icon) {
    case "fa-sun":
      asset = `clear-${period}`;
      break;
    case "fa-moon":
      asset = "clear-night";
      break;
    case "fa-cloud-sun":
      asset = `partly-cloudy-${period}`;
      break;
    case "fa-cloud-moon":
      asset = "partly-cloudy-night";
      break;
    case "fa-cloud":
      asset = "overcast";
      break;
    case "fa-smog":
      asset = special ? "smoke" : name.includes("haze") ? "haze" : period === "night" ? "fog-night" : "fog";
      break;
    case "fa-cloud-rain":
      asset = name.includes("drizzle") || (special && name === "blood rain")
        ? (special ? "overcast-drizzle" : "drizzle")
        : "rain";
      break;
    case "fa-cloud-showers-heavy":
      asset = special ? "extreme-rain" : "overcast-rain";
      break;
    case "fa-wind":
      asset = "dust";
      break;
    case "fa-temperature-high":
      asset = "thermometer-warmer";
      break;
    case "fa-bolt":
      asset = "thunderstorms";
      break;
    case "fa-radiation":
      asset = "wind";
      break;
    case "fa-water":
      asset = "water";
      break;
    case "fa-temperature-low":
      asset = "thermometer-colder";
      break;
    case "fa-cloud-bolt":
      asset = "thunderstorms-extreme";
      break;
    default:
      return undefined;
  }
  return `modules/${MODULE_ID}/images/weather/${asset}.png`;
}
