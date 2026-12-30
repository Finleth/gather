import { unavailableDate, type OccurrenceView } from '@gather/shared';

type Segment = OccurrenceView['segments'][number];
type Person = Segment['people'][number];

export type PrintLabel = { text: string; highlighted?: boolean };
export type PrintService = {
  id: string;
  name: string;
  columns: { id: string; name: string; offset: number }[];
  rows: { id: string; date: string; time: string; cells: PrintLabel[][] }[];
};

export function printRangeError(from: string, to: string) {
  if (!unavailableDate.safeParse(from).success || !unavailableDate.safeParse(to).success) return 'Enter valid dates.';
  if (from > to) return 'Choose an end date on or after the start date.';
  const start = new Date(from);
  const anniversary = new Date(from);
  anniversary.setUTCMonth(start.getUTCMonth() + 4, 0);
  anniversary.setUTCDate(Math.min(start.getUTCDate(), anniversary.getUTCDate()));
  if (new Date(to) >= anniversary) return 'Choose a range of at most three months.';
}

function abbreviateNames(people: Person[]) {
  const firstInitial = (person: Person) => (person.firstName + ' ' + Array.from(person.lastName)[0]).toLocaleLowerCase();
  const groups = new Map<string, Person[]>();
  for (const person of new Map(people.map(person => [person.id, person])).values()) {
    const key = firstInitial(person);
    const group = groups.get(key) ?? [];
    group.push(person);
    groups.set(key, group);
  }
  const labels = new Map<string, string>();
  for (const group of groups.values()) {
    for (const person of group) {
      const letters = Array.from(person.lastName);
      const otherLastNames = group.filter(other => other.id !== person.id).map(other => other.lastName.toLocaleLowerCase());
      let length = 1;
      while (length < letters.length && otherLastNames.some(name => name.startsWith(letters.slice(0, length).join('').toLocaleLowerCase()))) {
        length++;
      }
      const lastName = letters.slice(0, length).join('') + (length < letters.length ? '.' : '');
      labels.set(person.id, person.firstName + ' ' + lastName);
    }
  }
  return labels;
}

function personLabel(text: string, highlighted: boolean): PrintLabel {
  return highlighted ? { text, highlighted } : { text };
}

function assignmentLabels(segment: Segment | undefined, names: Map<string, string>, highlightId?: string): PrintLabel[] {
  if (!segment || segment.canceled) return [{ text: '—' }];
  if (segment.staffing.mode === 'all') {
    if (!segment.people.length) return [{ text: 'Open' }];
    return [personLabel('All', segment.people.some(person => person.id === highlightId))];
  }
  const assigned = segment.people.map(person => personLabel(names.get(person.id)!, person.id === highlightId))
    .sort((a, b) => a.text.localeCompare(b.text));
  const vacancies = segment.staffing.count - assigned.length;
  if (vacancies > 0) assigned.push({ text: vacancies === 1 ? 'Open' : `Open ×${vacancies}` });
  return assigned;
}

export function printableServices(items: OccurrenceView[], highlightId?: string): PrintService[] {
  const published = items.filter(item => item.status === 'published')
    .sort((a, b) => (a.date + a.time + a.id).localeCompare(b.date + b.time + b.id));
  const groups = new Map<string, OccurrenceView[]>();
  for (const item of published) {
    const id = item.id.split('~')[0];
    const group = groups.get(id) ?? [];
    group.push(item);
    groups.set(id, group);
  }
  const names = abbreviateNames(published.flatMap(item => item.segments
    .filter(segment => !segment.canceled && segment.staffing.mode === 'count').flatMap(segment => segment.people)));
  return [...groups].flatMap(([id, occurrences]) => {
    const columns = new Map<string, PrintService['columns'][number]>();
    for (const item of occurrences) {
      for (const segment of item.segments) {
        if (!segment.canceled && !columns.has(segment.id)) {
          columns.set(segment.id, { id: segment.id, name: segment.printName ?? segment.name, offset: segment.startOffsetMinutes });
        }
      }
    }
    const ordered = [...columns.values()].sort((a, b) => a.offset - b.offset || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
    if (!ordered.length) return [];
    const rows = occurrences.map(({ id, date, time, segments }) => {
      const byId = new Map(segments.map(segment => [segment.id, segment]));
      return { id, date, time, cells: ordered.map(column => assignmentLabels(byId.get(column.id), names, highlightId)) };
    });
    return [{ id, name: occurrences[0].name, columns: ordered, rows }];
  });
}
