/** Messages open at 6 pm on New Year's Eve, in the writer's own time zone. */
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

/** In December a message goes to the end of next year; otherwise to the end of this one. */
export function deliveryFor(now: number, timeZone: string): { year: number; deliverAt: number } {
  const local = parts(now, timeZone);
  const year = local.month === 12 ? local.year + 1 : local.year;
  const wall = Date.UTC(year, 11, 31, OPEN_HOUR);
  const offset = parts(wall, timeZone).asUtc - wall;
  return { year, deliverAt: wall - offset };
}
