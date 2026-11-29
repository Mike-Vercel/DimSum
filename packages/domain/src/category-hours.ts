/**
 * Categories served only at some hours (e.g. "solo a cena"): a daily window "HH:mm"–"HH:mm" in the
 * restaurant's time zone. No window = all day; a window may cross midnight (22:00–02:00).
 */

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

export function isTimeOfDay(value: string): boolean {
  return HHMM.test(value);
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h! * 60 + m!;
}

/** Minutes since local midnight of `at` in `timeZone`. */
export function minutesOfDay(at: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone }).formatToParts(at);
  const h = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  const m = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  return h * 60 + m;
}

export function isWithinDailyWindow(
  from: string | null | undefined,
  until: string | null | undefined,
  at: Date,
  timeZone: string,
): boolean {
  if (!from || !until || !isTimeOfDay(from) || !isTimeOfDay(until)) return true;
  const start = toMinutes(from);
  const end = toMinutes(until);
  if (start === end) return true;
  const now = minutesOfDay(at, timeZone);
  return start < end ? now >= start && now < end : now >= start || now < end;
}

/** "dalle 18:30 alle 23:00" (null when the category is available all day). */
export function dailyWindowLabel(from: string | null | undefined, until: string | null | undefined): string | null {
  if (!from || !until || !isTimeOfDay(from) || !isTimeOfDay(until) || from === until) return null;
  return `dalle ${from} alle ${until}`;
}
