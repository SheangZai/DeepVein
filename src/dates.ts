/** Messages open at 6 pm on the chosen date, in the writer's own time zone. */
export const OPEN_HOUR = 18;
const FALLBACK_ZONE = 'Asia/Kuala_Lumpur';

function parts(at: number, timeZone: string) {
  const f = new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23',
    year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
  });
  const p = Object.fromEntries(f.formatToParts(at).map((x) => [x.type, Number(x.value)]));
  return { year: p.year, month: p.month, asUtc: Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) };
}

export function validZone(zone: unknown): string {
  try {
    if (typeof zone !== 'string' || !zone) return FALLBACK_ZONE;
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
    return zone;
  } catch {
    return FALLBACK_ZONE;
  }
}

/** The longest wait. To offer longer ones, change this and MAX_MONTHS in public/days.js. */
export const MAX_YEARS = 1;

/** 6 pm on a calendar date (YYYY-MM-DD) in the given zone. */
function openingTime(date: string, timeZone: string): number {
  const wall = Date.parse(`${date}T${String(OPEN_HOUR).padStart(2, '0')}:00:00Z`);
  // The second pass corrects dates next to a daylight saving change.
  let at = wall;
  for (let i = 0; i < 2; i++) at = wall - (parts(at, timeZone).asUtc - at);
  return at;
}

/** In December, New Year's Eve means the end of next year; otherwise the end of this one. */
function newYearsEve(now: number, timeZone: string): string {
  const local = parts(now, timeZone);
  return `${local.month === 12 ? local.year + 1 : local.year}-12-31`;
}

/** Null when the date isn't real, isn't after today, or is past the limit: MAX_YEARS from today,
 *  or New Year's Eve if that's later (in late December it's a few days over a year away). */
export function deliveryFor(now: number, timeZone: string, wanted?: string): { openOn: string; deliverAt: number } | null {
  const eve = newYearsEve(now, timeZone);
  const openOn = wanted || eve;
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(openOn) ? new Date(`${openOn}T00:00:00Z`) : null;
  if (!parsed || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== openOn) return null;
  const today = new Date(parts(now, timeZone).asUtc);
  const first = today.toISOString().slice(0, 10);
  today.setUTCFullYear(today.getUTCFullYear() + MAX_YEARS);
  const limit = today.toISOString().slice(0, 10);
  if (openOn <= first || openOn > (eve > limit ? eve : limit)) return null;
  return { openOn, deliverAt: openingTime(openOn, timeZone) };
}

export const longDate = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/** Opened messages are deleted this many days after their date. */
export const KEEP_DAYS = 90;
export function deletedOn(openOn: string): string {
  return longDate(new Date(Date.parse(openOn) + KEEP_DAYS * 86_400_000).toISOString().slice(0, 10));
}

/** "one year ago", "six months ago". The same wording is in public/days.js. */
export function ago(days: number): string {
  const words = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
  const say = (n: number, unit: string) => `${words[n] ?? n} ${unit}${n === 1 ? '' : 's'} ago`;
  if (days < 14) return say(Math.max(1, days), 'day');
  const months = Math.round(days / 30.44);
  if (months < 2) return say(Math.round(days / 7), 'week');
  return months === 12 || months > 18 ? say(Math.round(months / 12), 'year') : say(months, 'month');
}
