/** Foundry world time is elapsed seconds since 1970-01-01 00:00 UTC in Crew Tools. */
export const DAY_SECONDS = 86400;

export function parseDate(value: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value))
    throw new Error("Enter a date as YYYY-MM-DD.");
  const date = new Date(`${value}T00:00:00.000Z`);
  if (
    !Number.isFinite(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value
  )
    throw new Error("Enter a valid calendar date.");
  if (date.getUTCFullYear() < 1)
    throw new Error("The year must be between 0001 and 9999.");
  return date;
}

export function shiftDate(value: string, days: number): string {
  if (!Number.isSafeInteger(days))
    throw new Error("Enter a whole number of days.");
  const date = parseDate(value);
  date.setUTCDate(date.getUTCDate() + days);
  const result = date.toISOString().slice(0, 10);
  parseDate(result);
  return result;
}

export function worldDate(time: number): string {
  const value = new Date(time * 1000).toISOString().slice(0, 10);
  parseDate(value);
  return value;
}

export function getCampaignDate(): string {
  return worldDate(game.time.worldTime);
}
