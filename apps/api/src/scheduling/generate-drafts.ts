import { SegmentRotation, ordinalWeekday, scheduleRangeError, serviceOccursOn, unavailableDate, type AssignmentLink } from '@gather/shared';
import { dateKey, day, minute, ScheduleClock, wallTime } from './schedule-time';
import type {
  GenerationInput, ScheduleAssignment, ScheduleInterval, ScheduleOccurrence, SchedulePerson, ScheduleSegment, ScheduleTemplate,
} from './types';

type TimeConflict = {
  occurrenceId: string;
  segmentId: string | null;
  date: string;
  time: string;
  timezone: string;
  reason: 'ambiguous' | 'nonexistent';
};
type GenerationPlan = {
  created: ScheduleOccurrence[];
  updated: ScheduleOccurrence[];
  skipped: { occurrenceId: string; reason: 'published' | 'canceled' | 'moved' }[];
  shortages: { occurrenceId: string; segmentId: string; remaining: number }[];
  conflicts: TimeConflict[];
};
type CandidateSegment = {
  occurrence: ScheduleOccurrence;
  segment: ScheduleSegment;
  interval: ScheduleInterval;
  firstDay: string;
  lastDay: string;
  days: string[];
  assignments: ScheduleAssignment[];
};
type Booking = ScheduleInterval & { firstDay: string; commitment: string };
type Volunteer = SchedulePerson & {
  unavailable: Set<string>;
  bookingsByDate: Map<string, Booking[]>;
  teamHistory: Map<string, Booking[]>;
};

function compare(a: string, b: string) {
  return a < b ? -1 : Number(a > b);
}

function validateRange(from: string, to: string) {
  if (!unavailableDate.safeParse(from).success || !unavailableDate.safeParse(to).success) {
    throw new RangeError('Choose an inclusive scheduling range with valid dates.');
  }
  const error = scheduleRangeError({ from, to });
  if (error) throw new RangeError(error);
}

function originalKey(templateId: string, date: string) {
  return templateId + '/' + date;
}

export function projectOccurrence(template: ScheduleTemplate, date: Date, timezone: string): ScheduleOccurrence {
  const dateString = dateKey(date.getTime());
  const id = originalKey(template.id, dateString);
  const segments = template.segments
    .filter(segment => template.repeatMode === 'monthly-date' || segment.weeksOfMonth.includes(ordinalWeekday(date)))
    .sort((a, b) => a.startOffsetMinutes - b.startOffsetMinutes || compare(a.id, b.id))
    .map((segment): ScheduleSegment => ({
      id: id + '/' + segment.id, templateSegmentId: segment.id, teamId: segment.teamId, name: segment.name,
      startOffsetMinutes: segment.startOffsetMinutes, endOffsetMinutes: segment.endOffsetMinutes, staffing: segment.staffing,
      canceled: false, assignments: [], withdrawnUserIds: [],
    }));
  return {
    id, templateId: template.id, originalDate: dateString, date: dateString, name: template.name, time: template.time,
    timezone, status: 'draft', segments,
  };
}

export function projectOccurrences(from: string, to: string, timezone: string,
  templates: readonly ScheduleTemplate[], existing: readonly Pick<ScheduleOccurrence, 'templateId' | 'originalDate'>[]) {
  const originals = new Set(existing.flatMap(item => item.templateId && item.originalDate
    ? [originalKey(item.templateId, item.originalDate)] : []));
  const projected: ScheduleOccurrence[] = [];
  const end = wallTime(to, '00:00');
  for (let instant = wallTime(from, '00:00'); instant <= end; instant += day) {
    const date = new Date(instant);
    for (const template of templates) {
      if (serviceOccursOn(template, date) && !originals.has(originalKey(template.id, dateKey(instant)))) {
        projected.push(projectOccurrence(template, date, timezone));
      }
    }
  }
  return projected;
}

function compareOccurrences(a: ScheduleOccurrence, b: ScheduleOccurrence) {
  return compare(a.date, b.date) || compare(a.time, b.time) || compare(a.id, b.id);
}

function retainedAssignments(segment: ScheduleSegment, mode: GenerationInput['mode']) {
  if (mode === 'reset') return [];
  return segment.assignments.filter(assignment => mode === 'fill' || assignment.source !== 'automatic');
}

function overlaps(a: ScheduleInterval, b: ScheduleInterval) {
  return a.start < b.end && b.start < a.end;
}

function coveredDates(firstDay: string, lastDay: string) {
  const dates: string[] = [];
  const end = wallTime(lastDay, '00:00');
  for (let date = wallTime(firstDay, '00:00'); date <= end; date += day) dates.push(dateKey(date));
  return dates;
}

function eligibleDuring(person: Volunteer, candidate: CandidateSegment) {
  const { firstDay, lastDay, interval } = candidate;
  if (person.sabbaticals.some(period => period.from <= lastDay && (period.to === null || period.to >= firstDay))) return false;
  return candidate.days.every(date => !person.unavailable.has(date)
    && !person.bookingsByDate.get(date)?.some(booking => overlaps(booking, interval)));
}

function firstBookingAtOrAfter(bookings: readonly Booking[], start: number) {
  let low = 0;
  let high = bookings.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (bookings[middle].start < start) low = middle + 1;
    else high = middle;
  }
  return low;
}

function workload(person: Volunteer, candidate: CandidateSegment) {
  const history = person.teamHistory.get(candidate.segment.teamId) ?? [];
  const lastTeamDate = history[firstBookingAtOrAfter(history, candidate.interval.start) - 1]?.firstDay;
  const sameDay = new Set(candidate.days.flatMap(date =>
    (person.bookingsByDate.get(date) ?? []).map(booking => booking.commitment))).size;
  return { lastTeamDate, sameDay };
}

function recordTurn(rotation: SegmentRotation, candidate: CandidateSegment, team: readonly Volunteer[]) {
  const { segment, assignments, firstDay, interval } = candidate;
  const id = segment.templateSegmentId;
  if (!id || segment.staffing.mode !== 'count' || !assignments.length) return;
  const assigned = new Set(assignments.map(item => item.userId));
  const eligible = team.flatMap(person => {
    const frequency = person.preferences[id];
    if (frequency === undefined || (person.optedInAt?.[id] ?? 0) > interval.start) return [];
    // An assignee's own booking would otherwise look like a schedule conflict.
    if (!assigned.has(person.id) && (segment.withdrawnUserIds.includes(person.id) || !eligibleDuring(person, candidate))) return [];
    return [{ id: person.id, frequency }];
  });
  rotation.record(id, firstDay, eligible, [...assigned]);
}

function addBooking(person: Volunteer | undefined, candidate: CandidateSegment, assignment: ScheduleAssignment) {
  if (!person) return;
  const { occurrence, interval, segment, firstDay, days } = candidate;
  const root = assignment.commitmentSegmentId ?? segment.templateSegmentId ?? segment.id;
  const booking = { ...interval, firstDay, commitment: occurrence.id + '/' + root };
  const history = person.teamHistory.get(segment.teamId) ?? [];
  history.splice(firstBookingAtOrAfter(history, interval.start), 0, booking);
  person.teamHistory.set(segment.teamId, history);
  for (const date of days) {
    const bookings = person.bookingsByDate.get(date) ?? [];
    bookings.push(booking);
    person.bookingsByDate.set(date, bookings);
  }
}

function fillSegment(
  candidate: CandidateSegment, rotation: SegmentRotation, team: readonly Volunteer[], plan: GenerationPlan,
  link?: AssignmentLink, sources: CandidateSegment[] = [],
) {
  const { segment, assignments } = candidate;
  const target = segment.staffing.count ?? Infinity;
  const vacancy = target - assignments.length;
  if (vacancy <= 0) return;
  const optedIn = team.flatMap(person => {
    const frequency = segment.templateSegmentId === null ? 100 : person.preferences[segment.templateSegmentId];
    return frequency === undefined ? [] : [{ id: person.id, person, frequency }];
  });
  const excluded = new Set([...assignments.map(item => item.userId), ...segment.withdrawnUserIds]);
  let options = optedIn.filter(({ person }) => !excluded.has(person.id) && eligibleDuring(person, candidate));
  const roots = new Map<string, string>();
  if (link) {
    for (const source of sources) {
      for (const assignment of source.assignments) {
        const root = assignment.commitmentSegmentId ?? source.segment.templateSegmentId!;
        roots.set(assignment.userId, root);
      }
      if (options.some(({ person }) => roots.has(person.id))) break;
      roots.clear();
    }
    if (roots.size || link.mode === 'required') options = options.filter(({ person }) => roots.has(person.id));
  }
  const chosen = segment.staffing.mode === 'all' ? options : rotation.rank(
    segment.templateSegmentId ?? segment.id, candidate.firstDay,
    options.map(option => ({ ...option, ...workload(option.person, candidate) })), vacancy,
  ).slice(0, vacancy);
  for (const { person } of chosen) {
    const root = roots.get(person.id);
    const assignment: ScheduleAssignment = { userId: person.id, source: 'automatic', ...(root && { commitmentSegmentId: root }) };
    assignments.push(assignment);
    addBooking(person, candidate, assignment);
  }
  const remaining = target - assignments.length;
  if (segment.staffing.mode === 'count' && remaining > 0) {
    plan.shortages.push({ occurrenceId: candidate.occurrence.id, segmentId: segment.id, remaining });
  }
}

function rosterChanged(previous: readonly ScheduleAssignment[], next: readonly ScheduleAssignment[]) {
  if (previous.length !== next.length) return true;
  const byUser = new Map(previous.map(assignment => [assignment.userId, assignment]));
  return next.some(assignment => {
    const old = byUser.get(assignment.userId);
    return assignment.source !== old?.source || assignment.commitmentSegmentId !== old?.commitmentSegmentId;
  });
}

function assignmentOrder(candidates: CandidateSegment[], templates: Map<string, ScheduleTemplate>) {
  const links = new Map([...templates.values()].flatMap(template => template.segments
    .flatMap(segment => segment.assignmentLink ? [[segment.id, segment.assignmentLink] as const] : [])));
  const key = (candidate: CandidateSegment, segmentId: string) => candidate.occurrence.id + '/' + segmentId;
  const single = new Map(candidates.flatMap(candidate => candidate.segment.templateSegmentId && candidate.segment.staffing.count === 1
    ? [[key(candidate, candidate.segment.templateSegmentId), candidate] as const] : []));
  const index = new Map(candidates.map((candidate, position) => [candidate, position]));
  const ordered = new Map<CandidateSegment, { position: number; link?: AssignmentLink; sources: CandidateSegment[] }>();
  function schedule(candidate: CandidateSegment): number {
    const existing = ordered.get(candidate);
    if (existing) return existing.position;
    const { segment, assignments } = candidate;
    const link = segment.templateSegmentId && segment.staffing.count === 1 && assignments.length === 0
      ? links.get(segment.templateSegmentId) : undefined;
    const sources = (link?.sourceSegmentIds ?? []).flatMap(id => {
      const source = single.get(key(candidate, id));
      return source ? [source] : [];
    });
    // Delay a target until its sources are ready. Independent segments keep their usual order.
    const position = Math.max(index.get(candidate)!, ...sources.map(schedule));
    ordered.set(candidate, { position, link, sources });
    return position;
  }
  candidates.forEach(schedule);
  return [...ordered].sort(([, a], [, b]) => a.position - b.position);
}

export function generateDrafts(input: GenerationInput): GenerationPlan {
  const { from, to, mode, timezone, people, occurrences, templates } = input;
  validateRange(from, to);
  const plan: GenerationPlan = { created: [], updated: [], skipped: [], shortages: [], conflicts: [] };
  const inRange = (date: string) => date >= from && date <= to;
  const draftById = new Map<string, ScheduleOccurrence>();
  for (const occurrence of occurrences) {
    const { originalDate, id, date, status } = occurrence;
    if (!inRange(date) && !(originalDate && inRange(originalDate))) continue;
    if (status !== 'draft') plan.skipped.push({ occurrenceId: id, reason: status });
    else if (inRange(date)) draftById.set(id, occurrence);
    else plan.skipped.push({ occurrenceId: id, reason: 'moved' });
  }
  plan.skipped.sort((a, b) => compare(a.occurrenceId, b.occurrenceId));

  const newDrafts = projectOccurrences(from, to, timezone, templates, occurrences);

  const churchClock = new ScheduleClock(timezone);
  const clocks = new Map([[timezone, churchClock]]);
  const volunteers = new Map<string, Volunteer>();
  const teams = new Map<string, Volunteer[]>();
  for (const person of people.filter(item => item.active).sort((a, b) => compare(a.id, b.id))) {
    const volunteer: Volunteer = {
      ...person, unavailable: new Set(person.unavailableDates), bookingsByDate: new Map(), teamHistory: new Map(),
    };
    volunteers.set(person.id, volunteer);
    for (const teamId of person.teamIds) {
      const members = teams.get(teamId) ?? [];
      members.push(volunteer);
      teams.set(teamId, members);
    }
  }

  const createdIds = new Set(newDrafts.map(item => item.id));
  const candidates: CandidateSegment[] = [];
  const retained: CandidateSegment[] = [];
  for (const occurrence of [...occurrences, ...newDrafts].sort(compareOccurrences)) {
    if (occurrence.status === 'canceled') continue;
    const editable = draftById.has(occurrence.id) || createdIds.has(occurrence.id);
    const startWall = wallTime(occurrence.date, occurrence.time);
    const clock = clocks.get(occurrence.timezone) ?? new ScheduleClock(occurrence.timezone);
    clocks.set(occurrence.timezone, clock);
    function resolve(value: number, segmentId: string | null) {
      const result = clock.resolve(value);
      if ('instant' in result) return result.instant;
      const { wall, reason } = result;
      const conflict = { ...wall, reason, occurrenceId: occurrence.id, segmentId, timezone: occurrence.timezone };
      if (!plan.conflicts.some(item => item.occurrenceId === occurrence.id && item.segmentId === segmentId
        && item.date === wall.date && item.time === wall.time)) plan.conflicts.push(conflict);
    }
    if (editable && (occurrence.startAt ?? resolve(startWall, null)) === undefined) continue;
    for (const segment of occurrence.segments) {
      if (segment.canceled || (!editable && !segment.assignments.length)) continue;
      const start = segment.interval?.start ?? resolve(startWall + segment.startOffsetMinutes * minute, segment.id);
      const end = segment.interval?.end ?? resolve(startWall + segment.endOffsetMinutes * minute, segment.id);
      if (start === undefined || end === undefined) continue;
      if (end <= start) throw new RangeError('A segment must end after it starts.');
      const assignments = editable ? retainedAssignments(segment, mode) : [...segment.assignments];
      const firstDay = churchClock.local(start).date;
      const lastDay = churchClock.local(end - 1).date;
      const candidate = {
        occurrence, segment, assignments, interval: { start, end }, firstDay, lastDay, days: coveredDates(firstDay, lastDay),
      };
      for (const assignment of assignments) addBooking(volunteers.get(assignment.userId), candidate, assignment);
      if (editable) candidates.push(candidate);
      else retained.push(candidate);
    }
  }
  if (plan.conflicts.length) return plan;

  const rotation = new SegmentRotation();
  for (const candidate of retained) recordTurn(rotation, candidate, teams.get(candidate.segment.teamId) ?? []);
  const templateById = new Map(templates.map(template => [template.id, template]));
  const changed = new Map<string, Map<string, ScheduleAssignment[]>>();
  candidates.sort((a, b) => Number(b.segment.staffing.mode === 'all') - Number(a.segment.staffing.mode === 'all')
    || a.interval.start - b.interval.start || compare(a.occurrence.id, b.occurrence.id) || compare(a.segment.id, b.segment.id));
  for (const [candidate, { link, sources }] of assignmentOrder(candidates, templateById)) {
    const { occurrence, segment, assignments } = candidate;
    const team = teams.get(segment.teamId) ?? [];
    fillSegment(candidate, rotation, team, plan, link, sources);
    recordTurn(rotation, candidate, team);
    if (!rosterChanged(segment.assignments, assignments)) continue;
    const segments = changed.get(occurrence.id) ?? new Map();
    segments.set(segment.id, assignments);
    changed.set(occurrence.id, segments);
  }

  function applyRoster(occurrence: ScheduleOccurrence): ScheduleOccurrence {
    const changes = changed.get(occurrence.id);
    if (!changes) return occurrence;
    return { ...occurrence, segments: occurrence.segments.map(segment => {
      const assignments = changes.get(segment.id);
      return assignments ? { ...segment, assignments } : segment;
    }) };
  }
  plan.created = newDrafts.sort(compareOccurrences).map(applyRoster);
  plan.updated = [...draftById.values()].filter(item => changed.has(item.id)).sort(compareOccurrences).map(applyRoster);
  return plan;
}
