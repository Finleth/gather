import { generateDrafts } from './generate-drafts';
import type { GenerationInput, ScheduleOccurrence, SchedulePerson, ScheduleSegment, ScheduleTemplate } from './types';

const sunday = '2027-01-03';

function segment(id: string, overrides: Partial<ScheduleSegment> = {}): ScheduleSegment {
  return {
    id, templateSegmentId: id, teamId: 'music', name: id, startOffsetMinutes: 0, endOffsetMinutes: 30,
    staffing: { mode: 'count', count: 1 }, canceled: false, assignments: [], withdrawnUserIds: [], ...overrides,
  };
}

function template(id: string, segments: ScheduleSegment[], overrides: Partial<ScheduleTemplate> = {}): ScheduleTemplate {
  return {
    id, name: id, time: '09:00', repeatMode: 'weekday', day: 0, dayOfMonth: null, weeksOfMonth: [1, 2, 3, 4, 5],
    segments: segments.map(item => ({
      id: item.id, name: item.name, teamId: item.teamId, weeksOfMonth: [1, 2, 3, 4, 5],
      startOffsetMinutes: item.startOffsetMinutes, endOffsetMinutes: item.endOffsetMinutes, staffing: item.staffing,
    })),
    ...overrides,
  };
}

function occurrence(id: string, segments: ScheduleSegment[], overrides: Partial<ScheduleOccurrence> = {}): ScheduleOccurrence {
  return {
    id, templateId: null, originalDate: null, date: sunday, time: '09:00', timezone: 'America/Los_Angeles',
    name: id, status: 'draft', segments, ...overrides,
  };
}

function person(id: string, preferences: Record<string, number>, overrides: Partial<SchedulePerson> = {}): SchedulePerson {
  return { id, active: true, teamIds: ['music'], preferences, unavailableDates: [], sabbaticals: [], ...overrides };
}

function input(overrides: Partial<GenerationInput> = {}): GenerationInput {
  return {
    from: sunday, to: sunday, timezone: 'America/Los_Angeles', mode: 'fill',
    occurrences: [], templates: [], people: [], ...overrides,
  };
}

function roster(occurrence: ScheduleOccurrence) {
  return Object.fromEntries(occurrence.segments.map(item => [item.name, item.assignments.map(assignment => assignment.userId)]));
}

describe('draft scheduling', () => {
  describe('linked assignments', () => {
    function music(mode: 'preferred' | 'required' = 'preferred') {
      const service = template('music', [
        segment('hymns', { endOffsetMinutes: 5 }),
        segment('orchestra', { endOffsetMinutes: 5, staffing: { mode: 'all', count: null } }),
        segment('closing', { startOffsetMinutes: 50, endOffsetMinutes: 55 }),
        segment('communion', { startOffsetMinutes: 55, endOffsetMinutes: 60 }),
        segment('postlude', { startOffsetMinutes: 60, endOffsetMinutes: 65 }),
      ]);
      service.segments[0].weeksOfMonth = [1, 3, 4, 5];
      service.segments[1].weeksOfMonth = [2];
      service.segments[3].weeksOfMonth = [1];
      service.segments[2].assignmentLink = { mode, sourceSegmentIds: ['communion', 'hymns'] };
      service.segments[4].assignmentLink = { mode: 'preferred', sourceSegmentIds: ['closing'] };
      return service;
    }

    it('shares four January hymn dates among four musicians despite orchestra and midweek work', () => {
      const members = ['a', 'b', 'c', 'd'];
      const people = members.map(id => person(id, {
        hymns: 100, closing: 100, postlude: 100, ...('cd'.includes(id) && { orchestra: 100 }),
        ...(id === 'b' && { communion: 100 }), ...(id === 'd' && { prayer: 100 }),
        ...(id === 'c' && { evening: 100 }),
      }, { unavailableDates: id === 'a' ? ['2027-01-10'] : id === 'c' ? ['2027-01-31'] : [] }));
      const templates = [music(), template('wed', [segment('prayer')], { day: 3 }),
        template('pm', [segment('evening')], { time: '17:00' })];
      const args = input({ templates, people, to: '2027-01-31' });
      const { created } = generateDrafts(args);
      const mornings = created.filter(item => item.templateId === 'music').map(roster);
      expect(mornings[1].orchestra).toEqual(['c', 'd']);
      expect(mornings.flatMap(item => item.hymns ?? []).sort()).toEqual(members);
      for (const item of mornings.slice(2)) {
        expect(item.closing).toEqual(item.hymns);
        expect(item.postlude).toEqual(item.hymns);
      }
      expect(generateDrafts({ ...args, mode: 'regenerate', occurrences: created }).updated).toEqual([]);
    });

    it.each([
      ['2027-01-03', true, true, 'david'],
      ['2027-01-03', false, true, 'sarah'],
      ['2027-01-03', false, false, 'emily'],
      // Neither source occurs on orchestra Sunday. The second week's tie goes to Emily.
      ['2027-01-10', true, true, 'emily'],
      ['2027-01-17', true, true, 'sarah'],
    ])('links Closing hymn and Postlude on %s with opt-ins for each segment', (date, davidClosing, sarahClosing, expected) => {
      const result = generateDrafts(input({
        from: date, to: date, templates: [music()], people: [
          person('sarah', { hymns: 100, orchestra: 100, postlude: 100, ...(sarahClosing && { closing: 100 }) }),
          person('david', { communion: 100, postlude: 100, ...(davidClosing && { closing: 100 }) }),
          person('emily', { closing: 100, postlude: 100 }),
        ],
      }));
      expect(roster(result.created[0])).toMatchObject({ closing: [expected], postlude: [expected] });
    });

    it('leaves a required link vacant when no source assignee is eligible', () => {
      const result = generateDrafts(input({
        templates: [music('required')], people: [
          person('david', { communion: 100 }),
          person('emily', { closing: 100, postlude: 100 }),
        ],
      }));
      expect(roster(result.created[0])).toMatchObject({ closing: [], postlude: ['emily'] });
      expect(result.shortages).toContainEqual(expect.objectContaining({ segmentId: 'music/2027-01-03/closing', remaining: 1 }));
    });

    it('keeps initial rotation and requires Postlude opt-in from the closing assignee', () => {
      const result = generateDrafts(input({
        templates: [music()], people: [
          person('a', { communion: 150, closing: 100 }),
          person('b', { communion: 100, closing: 100, postlude: 100 }),
        ],
      }));
      expect(roster(result.created[0])).toMatchObject({ communion: ['a'], closing: ['a'], postlude: ['b'] });
    });

    it('tries the next source when the preferred assignee has an overlapping assignment', () => {
      const service = music();
      service.segments[3].startOffsetMinutes = 54;
      const result = generateDrafts(input({
        templates: [service], people: [
          person('david', { communion: 100, closing: 100, postlude: 100 }),
          person('sarah', { hymns: 100, closing: 100, postlude: 100 }),
        ],
      }));
      expect(roster(result.created[0])).toMatchObject({ communion: ['david'], closing: ['sarah'], postlude: ['sarah'] });
    });

    it('counts the linked chain once in a subsequent same-day rotation', () => {
      const service = music();
      const later = { ...service.segments[0], id: 'later', name: 'later', teamId: 'other', startOffsetMinutes: 70, endOffsetMinutes: 75 };
      service.segments.push(later);
      const result = generateDrafts(input({
        templates: [service], people: [
          person('a', { communion: 100, closing: 100, postlude: 100, later: 150 }, { teamIds: ['music', 'other'] }),
          person('b', { hymns: 100, later: 100 }, { teamIds: ['music', 'other'] }),
        ],
      }));
      expect(roster(result.created[0])).toMatchObject({ communion: ['a'], closing: ['a'], postlude: ['a'], later: ['a'] });
    });
  });

  it('intersects ordinal weeks and skips missing fifth weekdays and month days', () => {
    const weekly = template('weekly', [segment('first'), segment('other')], { weeksOfMonth: [1, 5] });
    weekly.segments[0].weeksOfMonth = [1, 2];
    const monthly = template('monthly', [segment('end')], { repeatMode: 'monthly-date', day: null, weeksOfMonth: [], dayOfMonth: 31 });
    const result = generateDrafts(input({ from: '2027-01-01', to: '2027-02-28', templates: [monthly, weekly] }));
    expect(result.created.map(item => [item.date, item.templateId, item.segments.map(segment => segment.name)])).toEqual([
      ['2027-01-03', 'weekly', ['first', 'other']],
      ['2027-01-31', 'monthly', ['end']],
      ['2027-01-31', 'weekly', ['other']],
      ['2027-02-07', 'weekly', ['first', 'other']],
    ]);
  });

  it('uses original keys for moved and canceled services and preserves dated edits and canceled children', () => {
    const setup = segment('setup', { startOffsetMinutes: -60, endOffsetMinutes: -30 });
    const moved = occurrence('moved', [
      { ...setup, name: 'Edited setup', canceled: true },
      segment('one-off', { templateSegmentId: null }),
    ], { templateId: 'midweek', originalDate: '2027-01-06', date: '2027-01-07', time: '20:00', name: 'Renamed' });
    const canceled = occurrence('canceled', [], { templateId: 'midweek', originalDate: '2027-01-13', date: '2027-01-13', status: 'canceled' });
    const midweek = template('midweek', [setup], { day: 3 });
    const plan = generateDrafts(input({
      from: '2027-01-06', to: '2027-01-13', templates: [midweek], occurrences: [moved, canceled],
      people: [person('alex', { setup: 100 })],
    }));
    expect(plan.created).toEqual([]);
    expect(plan.skipped).toContainEqual({ occurrenceId: 'canceled', reason: 'canceled' });
    expect(plan.updated).toEqual([{
      ...moved, segments: [moved.segments[0], { ...moved.segments[1], assignments: [{ userId: 'alex', source: 'automatic' }] }],
    }]);
    expect(moved.segments[1].assignments).toEqual([]);
    expect(generateDrafts(input({
      from: '2027-01-06', to: '2027-01-06', templates: [midweek], occurrences: [moved],
    }))).toMatchObject({ created: [], updated: [], skipped: [{ occurrenceId: 'moved', reason: 'moved' }] });
    expect(generateDrafts(input({
      from: '2027-01-07', to: '2027-01-07', templates: [midweek], occurrences: [moved],
      people: [person('alex', {})],
    })).updated).toEqual(plan.updated);
  });

  it('keeps all assignments in fill, only non-automatic assignments in regenerate, and none in reset', () => {
    const draft = occurrence('draft', [segment('setup', {
      staffing: { mode: 'count', count: 3 },
      assignments: [{ userId: 'manual', source: 'manual' }, { userId: 'volunteer', source: 'volunteer' }, { userId: 'previous', source: 'automatic' }],
      withdrawnUserIds: ['previous'],
    })]);
    const people = ['a', 'b', 'c', 'previous'].map(id => person(id, { setup: 100 }));
    for (const [mode, expected] of [
      ['fill', undefined], ['regenerate', ['a', 'manual', 'volunteer']], ['reset', ['a', 'b', 'c']],
    ] as const) {
      const result = generateDrafts(input({ mode, occurrences: [draft], people }));
      expect(result.updated[0] ? roster(result.updated[0]).setup.sort() : undefined).toEqual(expected);
    }
  });

  it('prioritizes all-available, checks conflicts across teams, and permits back-to-back segments', () => {
    const templates = [
      template('fixed', [
        segment('overlapping', { startOffsetMinutes: -10, endOffsetMinutes: 10, teamId: 'welcome' }),
        segment('next', { startOffsetMinutes: 30, endOffsetMinutes: 45, teamId: 'welcome' }),
      ]),
      template('all', [segment('choir', { staffing: { mode: 'all', count: null } })]),
    ];
    const plan = generateDrafts(input({
      templates, people: [person('a', { choir: 5, overlapping: 150, next: 100 }, { teamIds: ['music', 'welcome'] })],
    }));
    expect(plan.created.map(roster)).toEqual([{ choir: ['a'] }, { overlapping: [], next: ['a'] }]);
    expect(plan.shortages).toEqual([
      { occurrenceId: plan.created[1].id, segmentId: plan.created[1].segments[0].id, remaining: 1 },
    ]);
  });

  it('rotates equal ties by week and keeps identical previews independent of input order', () => {
    const args = input({
      templates: [template('b', [segment('setup')]), template('a', [segment('second'), segment('first')])],
      people: [person('b', { first: 100 }), person('a', { first: 100, second: 100, setup: 100 })],
    });
    const result = generateDrafts(args);
    expect(result.created.map(roster)).toEqual([{ first: ['a'], second: [] }, { setup: [] }]);
    const next = generateDrafts({ ...args, from: '2027-01-10', to: '2027-01-10' });
    expect(roster(next.created[0]).first).toEqual(['b']);
    expect(generateDrafts(input({
      ...args, templates: [...args.templates].reverse().map(item => ({ ...item, segments: [...item.segments].reverse() })),
      people: [...args.people].reverse(),
    }))).toEqual(result);
  });

  describe('rolling segment rotation', () => {
    const templates = [template('sunday', [segment('host')])];
    const people = ['a', 'b'].map(id => person(id, { host: 100 }));
    function previous(date: string, userId: string, role = 'host') {
      return occurrence(date + role, [segment(role, { id: date + role,
        assignments: [{ userId, source: 'manual' }] })], { date, status: 'published' });
    }

    it('uses only the preceding 90 calendar days, and other roles break a segment tie', () => {
      const pick = (date: string) => roster(generateDrafts(input({ templates, people,
        occurrences: [previous(date, 'a'), previous('2026-12-30', 'b', 'midweek')],
      })).created[0]).host;
      expect(pick('2026-10-05')).toEqual(['b']);
      expect(pick('2026-10-04')).toEqual(['a']);
    });

    it('does not accrue missed turns during an absence or force repeats on return', () => {
      const away = ['2026-12-06', '2026-12-13', '2026-12-20', '2026-12-27'];
      const occurrences = [...away.map(date => previous(date, 'a')), previous('2026-12-30', 'b', 'midweek')];
      const plan = generateDrafts(input({ templates, occurrences, to: '2027-01-24',
        people: [people[0], { ...people[1], unavailableDates: away }] }));
      expect(plan.created.flatMap(item => roster(item).host)).toEqual(['b', 'a', 'b', 'a']);
    });

    it('excludes unavailable opportunities even when the previous shift was more than a week ago', () => {
      const away = ['2026-12-06', '2026-12-13', '2026-12-20'];
      const occurrences = [...away.map(date => previous(date, 'a')), previous('2026-12-30', 'b', 'midweek')];
      const plan = generateDrafts(input({ templates, occurrences,
        people: [people[0], { ...people[1], unavailableDates: away }] }));
      expect(roster(plan.created[0]).host).toEqual(['a']);
    });

    it('does not award missed turns before someone opted into a segment', () => {
      const occurrences = [previous('2026-12-06', 'a'), previous('2026-12-13', 'a'), previous('2026-12-30', 'b', 'midweek')];
      const newcomer = { ...people[1], optedInAt: { host: Date.parse('2026-12-15T12:00Z') } };
      const plan = generateDrafts(input({ templates, occurrences, people: [people[0], newcomer] }));
      expect(roster(plan.created[0]).host).toEqual(['a']);
    });

    it('balances relative shares over twelve weeks and keeps weeks apart where possible', () => {
      const weights = { a: 150, b: 100, c: 100, d: 50 };
      const plan = generateDrafts(input({ templates, to: '2027-03-21',
        people: Object.entries(weights).map(([id, host]) => person(id, { host })) }));
      const ids = plan.created.flatMap(item => roster(item).host);
      for (const [id, percent] of Object.entries(weights)) {
        expect(Math.abs(ids.filter(value => value === id).length - 12 * percent / 400)).toBeLessThan(1);
      }
      expect(ids.some((id, i) => ids[i - 1] === id)).toBe(false);
    });

    it('allows repeats when a two-person rotation needs a larger than half share', () => {
      const plan = generateDrafts(input({ templates, to: '2027-03-21',
        people: [person('a', { host: 150 }), person('b', { host: 50 })] }));
      expect(plan.created.filter(item => roster(item).host.includes('b'))).toHaveLength(3);
    });

    it('still schedules a 5% volunteer whose typical interval exceeds the history window', () => {
      const plan = generateDrafts(input({ templates, to: '2027-12-31',
        people: [person('a', { host: 100 }), person('b', { host: 5 })] }));
      const turns = plan.created.filter(item => roster(item).host.includes('b')).length;
      expect(turns).toBeGreaterThanOrEqual(2);
      expect(turns).toBeLessThanOrEqual(3);
    });
  });

  it('checks both covered church dates on an overnight shift, with midnight endings on the preceding date only', () => {
    const date = '2027-01-04';
    const night = occurrence('night', [
      segment('before-midnight', { startOffsetMinutes: -30, endOffsetMinutes: 0 }),
      segment('overnight', { startOffsetMinutes: -30, endOffsetMinutes: 30 }),
    ], { date, time: '00:00' });
    const people = [
      person('a', { 'before-midnight': 100, overnight: 100 }, { unavailableDates: [date] }),
      person('b', { overnight: 100 }, { unavailableDates: [sunday] }),
      person('c', { overnight: 100 }, { sabbaticals: [{ from: sunday, to: sunday }] }),
    ];
    expect(roster(generateDrafts(input({ from: date, to: date, people, occurrences: [night] })).updated[0]))
      .toEqual({ 'before-midnight': ['a'], overnight: [] });
  });

  it('treats published rosters and out-of-range work as commitments, ignoring canceled assignments', () => {
    const existing = [{ userId: 'a', source: 'automatic' } as const];
    const commitments = [
      occurrence('published', [segment('midnight', { endOffsetMinutes: 60, assignments: existing })], { date: '2027-01-04', time: '00:00', status: 'published' }),
      occurrence('canceled', [segment('setup', { assignments: existing })], { status: 'canceled' }),
      occurrence('published-sunday', [segment('canceled-setup', { assignments: existing, canceled: true })], { status: 'published' }),
    ];
    const draft = occurrence('draft', [
      segment('night', { startOffsetMinutes: 0, endOffsetMinutes: 90 }),
      segment('earlier', { startOffsetMinutes: -870, endOffsetMinutes: -840 }),
    ], { time: '23:30' });
    const result = generateDrafts(input({
      mode: 'reset', occurrences: [...commitments, draft], people: [person('a', { night: 100, earlier: 100 })],
    }));
    expect(result.updated).toHaveLength(1);
    expect(roster(result.updated[0])).toEqual({ night: [], earlier: ['a'] });
    expect(result.skipped).toContainEqual({ occurrenceId: 'published-sunday', reason: 'published' });
  });

  it('requires an active membership and segment opt-in, then ranks frequency, rotation history, and same-day work', () => {
    const prior = occurrence('last', [segment('host', { assignments: [{ userId: 'high', source: 'manual' }] })], {
      date: '2027-01-02', status: 'published',
    });
    const draft = occurrence('draft', [
      segment('host'),
      segment('setup', { startOffsetMinutes: 30, endOffsetMinutes: 60, teamId: 'welcome' }),
    ]);
    const people = [
      person('inactive', { host: 150, setup: 150 }, { active: false, teamIds: ['music', 'welcome'] }),
      person('outsider', { host: 150, setup: 150 }, { teamIds: [] }),
      person('no-opt-in', {}, { teamIds: ['music', 'welcome'] }),
      person('a', { host: 100, setup: 150 }, { teamIds: ['music', 'welcome'] }),
      person('b', { host: 100, setup: 75 }, { teamIds: ['music', 'welcome'] }),
      person('high', { host: 150 }),
    ];
    const result = generateDrafts(input({ people, occurrences: [draft, prior] }));
    expect(roster(result.updated[0])).toEqual({ host: ['a'], setup: ['b'] });
    expect(generateDrafts(input({ people: [...people].reverse(), occurrences: [prior, draft] }))).toEqual(result);
    expect(roster(generateDrafts(input({ people, occurrences: [draft] })).updated[0]).host).toEqual(['high']);
  });

  it.each([
    ['2027-03-14', '02:30', 'nonexistent'],
    ['2027-11-07', '01:30', 'ambiguous'],
  ])('reports a %s DST conflict without choosing an instant', (date, time, reason) => {
    const result = generateDrafts(input({ from: date, to: date, templates: [template('weekly', [segment('setup')], { time })] }));
    expect(result.created).toEqual([]);
    expect(result.conflicts).toEqual([{
      occurrenceId: 'weekly/' + date, segmentId: null, reason, date, time, timezone: 'America/Los_Angeles',
    }]);
  });

  it('reports an ambiguous segment even when the service start is clear', () => {
    const date = '2027-04-04';
    const result = generateDrafts(input({
      from: date, to: date, timezone: 'Australia/Lord_Howe',
      templates: [template('weekly', [segment('setup', { startOffsetMinutes: -15, endOffsetMinutes: 0 })], { time: '02:00' })],
    }));
    expect(result.created).toEqual([]);
    expect(result.conflicts).toEqual([{
      occurrenceId: 'weekly/' + date, segmentId: 'weekly/' + date + '/setup',
      reason: 'ambiguous', date, time: '01:45', timezone: 'Australia/Lord_Howe',
    }]);
  });

  it('uses confirmed instants for ambiguous draft times and for published commitments', () => {
    const date = '2027-11-07';
    const start = Date.parse('2027-11-07T09:30:00Z');
    const interval = { start, end: Date.parse('2027-11-07T10:00:00Z') };
    const draft = occurrence('draft', [segment('setup', { interval })], { date, time: '01:30', startAt: start });
    const published = occurrence('published', [segment('music', {
      interval, assignments: [{ userId: 'a', source: 'automatic' }],
    })], { date, time: '01:30', status: 'published' });
    const result = generateDrafts(input({
      from: date, to: date, occurrences: [draft, published],
      people: [person('a', { setup: 100 }), person('b', { setup: 100 })],
    }));
    expect(result.conflicts).toEqual([]);
    expect(roster(result.updated[0])).toEqual({ setup: ['b'] });
  });

  it('rejects invalid, reversed, and overlong ranges and accepts up to twelve calendar months', () => {
    expect(() => generateDrafts(input({ from: '2027-02-29', to: '2027-03-01' }))).toThrow(RangeError);
    expect(() => generateDrafts(input({ to: '2027-01-02' }))).toThrow(RangeError);
    expect(() => generateDrafts(input({ from: '2027-01-01', to: '2028-01-01' }))).toThrow(RangeError);
    expect(generateDrafts(input({ from: '2027-01-01', to: '2027-12-31' })).created).toEqual([]);
  });

  it('produces no additional writes when the same schedule is regenerated', () => {
    const args = input({ templates: [template('weekly', [segment('setup')])], people: [person('a', { setup: 100 })] });
    const initial = generateDrafts(args);
    expect(generateDrafts({ ...args, mode: 'regenerate', occurrences: initial.created }))
      .toMatchObject({ created: [], updated: [], conflicts: [], shortages: [] });
  });
});
