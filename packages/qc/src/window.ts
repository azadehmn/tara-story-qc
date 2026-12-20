const ALLOWED_WEEKDAYS = new Set(["Sat", "Sun", "Mon", "Tue", "Wed"]);

export interface TehranParts {
  weekday: string;
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  calendarDate: string;
  monthKey: string;
}

function part(
  parts: Intl.DateTimeFormatPart[],
  type: Intl.DateTimeFormatPartTypes,
): string {
  const value = parts.find((item) => item.type === type)?.value;
  if (!value) {
    throw new Error(`missing datetime part ${type}`);
  }
  return value;
}

export function tehranParts(at: Date): TehranParts {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Tehran",
    weekday: "short",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const parts = formatter.formatToParts(at);
  const year = Number(part(parts, "year"));
  const month = Number(part(parts, "month"));
  const day = Number(part(parts, "day"));
  const hour = Number(part(parts, "hour"));
  const minute = Number(part(parts, "minute"));
  const weekday = part(parts, "weekday");
  const calendarDate = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return {
    weekday,
    year,
    month,
    day,
    hour,
    minute,
    calendarDate,
    monthKey: `${year}-${String(month).padStart(2, "0")}`,
  };
}

/** Saturday–Wednesday, 09:00 inclusive through 12:59 Asia/Tehran. */
export function inIntakeWindow(at: Date): boolean {
  const parts = tehranParts(at);
  if (!ALLOWED_WEEKDAYS.has(parts.weekday)) {
    return false;
  }
  return parts.hour >= 9 && parts.hour < 13;
}
