import { rememberSchedule, takeScheduleReturn } from './schedule-return';

const date = '2027-04-04';
const service = '542ba646-b1f8-40be-964c-6cd0937e0352~' + date;
const path = '/?date=' + date + '&occurrence=' + service + '#schedule';

afterEach(() => sessionStorage.clear());

it('restores the affected service once after signing in', () => {
  rememberSchedule(new URL(path, window.location.origin));
  expect(takeScheduleReturn()).toBe(path);
  expect(takeScheduleReturn()).toBe('/');
});

it('does not store cross-origin, unrelated, or malformed destinations', () => {
  for (const url of ['https://other.example' + path, '/account' + path.slice(1), '/?date=2027-04-31&occurrence=' + service + '#schedule',
    '/?date=' + date + '&occurrence=//other.example#schedule']) {
    rememberSchedule(new URL(url, window.location.origin));
    expect(takeScheduleReturn()).toBe('/');
  }
});
