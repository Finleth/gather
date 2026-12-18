import { initialServices, initialSlots } from '../_services/fixtures';
import { buildSchedule } from './generateSchedule';
import { monthDate } from './schedule';

// Generate from templates only. The preview's saved events contain volunteer IDs.
export function sampleEvents(today: string) {
  const rangeEnd = monthDate(today, 2, 0);
  return buildSchedule({
    start: new Date(today), end: new Date(rangeEnd), rangeStart: today, rangeEnd,
    events: [], services: initialServices, teamSlots: initialSlots, teamPeople: [],
  }).candidates;
}
