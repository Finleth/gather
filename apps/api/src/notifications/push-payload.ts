export type SchedulePush = {
  kind: 'gather.schedule';
  batchId: string;
  date: string;
  occurrenceId: string;
  title: string;
  body: string;
};

// Web Push guarantees 3,993 bytes of plaintext with the standard encryption.
// Leave room below that limit and count JSON escapes as well as UTF-8 bytes.
const maxPayloadBytes = 3900;
const stringBytes = (value: string) => Buffer.byteLength(JSON.stringify(value), 'utf8') - 2;

function fitText(value: string, budget: number) {
  if (stringBytes(value) <= budget) return value;
  const suffix = '…';
  let remaining = budget - stringBytes(suffix);
  if (remaining < 0) return '';
  let result = '';
  for (const character of value) {
    remaining -= stringBytes(character);
    if (remaining < 0) break;
    result += character;
  }
  return result + suffix;
}

export function serializeSchedulePush(payload: SchedulePush) {
  const serialized = JSON.stringify(payload);
  if (Buffer.byteLength(serialized, 'utf8') <= maxPayloadBytes) return serialized;
  const budget = maxPayloadBytes - Buffer.byteLength(JSON.stringify({ ...payload, title: '', body: '' }), 'utf8');
  const title = fitText(payload.title, Math.floor(budget / 2));
  const body = fitText(payload.body, budget - stringBytes(title));
  return JSON.stringify({ ...payload, title, body });
}
