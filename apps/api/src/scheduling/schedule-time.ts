export const minute = 60_000;
export const day = 1440 * minute;

export function dateKey(utc: number) {
  return new Date(utc).toISOString().split('T')[0];
}

export function wallTime(date: string, time: string) {
  return Date.parse(date + 'T' + time + ':00Z');
}

type WallTime = { date: string; time: string };
type Resolution = { instant: number } | { reason: 'ambiguous' | 'nonexistent'; wall: WallTime };

export class ScheduleClock {
  private readonly formatter: Intl.DateTimeFormat;
  private readonly offsetsByDate = new Map<string, number[]>();

  constructor(timezone: string) {
    this.formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone, calendar: 'iso8601', numberingSystem: 'latn', hourCycle: 'h23',
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
    });
  }

  local(instant: number) {
    const parts = Object.fromEntries(this.formatter.formatToParts(new Date(instant)).map(({ type, value }) => [type, value]));
    return {
      date: parts.year.padStart(4, '0') + '-' + parts.month + '-' + parts.day,
      time: parts.hour + ':' + parts.minute,
      second: parts.second,
    };
  }

  resolve(wall: number): Resolution {
    const iso = new Date(wall).toISOString();
    const local = { date: dateKey(wall), time: iso.slice(11, 16) };
    let offsets = this.offsetsByDate.get(local.date);
    if (!offsets) {
      // Probe both sides of the wall date so a clock change exposes both possible offsets.
      const midnight = wallTime(local.date, '00:00');
      offsets = [...new Set([-36, -24, -12, 0, 12, 24, 36, 48, 60].map(hour => {
        const instant = midnight + hour * 60 * minute;
        const parts = this.local(instant);
        return Date.parse(parts.date + 'T' + parts.time + ':' + parts.second + 'Z') - instant;
      }))];
      this.offsetsByDate.set(local.date, offsets);
    }
    const instants = offsets.map(offset => wall - offset).filter(instant => {
      const parts = this.local(instant);
      return parts.date === local.date && parts.time === local.time && parts.second === '00';
    });
    if (instants.length === 1) return { instant: instants[0] };
    return { reason: instants.length ? 'ambiguous' : 'nonexistent', wall: local };
  }
}
