import { isPushEndpoint } from './push-endpoint';

it.each([
  'https://fcm.googleapis.com/fcm/send/sample',
  'https://web.push.apple.com/Qsample',
  'https://updates.push.services.mozilla.com/wpush/v2/sample',
])('accepts browser push service destinations such as %s', endpoint => {
  expect(isPushEndpoint(endpoint)).toBe(true);
});

it.each([
  'http://fcm.googleapis.com/fcm/send/a',
  'https://localhost/push',
  'https://fcm.googleapis.com.attacker.example/fcm/send/a',
  'https://fcm.googleapis.com:444/fcm/send/a',
  'https://user@fcm.googleapis.com/fcm/send/a',
  'https://fcm.googleapis.com/fcm/send/a#fragment',
  'https://fcm.googleapis.com/other',
])('rejects destinations outside the supported push endpoints', endpoint => {
  expect(isPushEndpoint(endpoint)).toBe(false);
});
