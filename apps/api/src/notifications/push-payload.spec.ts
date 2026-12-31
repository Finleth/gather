import { serializeSchedulePush } from './push-payload';

const destination = { kind: 'gather.schedule' as const, batchId: '857f5b12-1a09-412a-a55f-dde2f111a614',
  date: '2027-03-14', occurrenceId: '24d1acc0-4e01-418f-934b-9ce314e5780b~2027-03-14' };

it('preserves the original title, body, and destination when they fit', () => {
  const data = { ...destination, title: 'Schedule published', body: 'Choir service 🎶 · Mar 14 at 9:00 AM' };
  expect(JSON.parse(serializeSchedulePush(data))).toEqual(data);
});

it('shortens oversized copy on character boundaries without changing the destination', () => {
  const data = { ...destination, title: '🎵'.repeat(1200), body: '"🎉"\n'.repeat(1700) };
  const serialized = serializeSchedulePush(data);
  expect(Buffer.byteLength(serialized, 'utf8')).toBeLessThanOrEqual(3900);
  const payload = JSON.parse(serialized);
  expect(payload).toMatchObject(destination);
  expect(payload.title).toMatch(/^(?:🎵)+…$/u);
  expect(payload.body.endsWith('…')).toBe(true);
  expect(payload.body).not.toMatch(/[\uD800-\uDFFF]/u);
});
