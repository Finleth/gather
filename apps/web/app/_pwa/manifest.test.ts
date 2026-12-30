/** @jest-environment node */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import sharp from 'sharp';
import manifest from '../manifest';

it('launches the workspace standalone with the two-color Gather mark on Android and Apple icons', async () => {
  const app = manifest();
  expect(app).toMatchObject({ id: '/', name: 'Gather', short_name: 'Gather', start_url: '/', scope: '/', display: 'standalone' });
  const icons = app.icons ?? [];
  expect(icons).toEqual(expect.arrayContaining([
    expect.objectContaining({ sizes: '192x192' }),
    expect.objectContaining({ sizes: '512x512', purpose: 'any' }),
    expect.objectContaining({ sizes: '512x512', purpose: 'maskable' }),
  ]));
  for (const icon of [...icons, { src: '/apple-touch-icon.png', sizes: '180x180' }]) {
    const png = readFileSync(join(__dirname, '../../public', icon.src));
    expect(png.toString('ascii', 1, 4)).toBe('PNG');
    expect(png.readUInt32BE(16) + 'x' + png.readUInt32BE(20)).toBe(icon.sizes);
    const pixels = await sharp(png).removeAlpha().raw().toBuffer();
    expect(pixels.includes(Buffer.from('243c31', 'hex'))).toBe(true);
    expect(pixels.includes(Buffer.from('b77b5c', 'hex'))).toBe(true);
  }
});

it('provides the PWA artwork as a self-contained SVG Tiny PS sender logo', async () => {
  const svg = readFileSync(join(__dirname, '../../public/bimi.svg'), 'utf8');
  expect(svg).toContain('baseProfile="tiny-ps"');
  expect(svg).toContain('version="1.2"');
  expect(svg).toContain('<title>Gather</title>');
  expect(svg).not.toMatch(/href=|<script|<image|<foreignObject|<animate/i);
  const rendered = await sharp(Buffer.from(svg)).resize(512).raw().toBuffer();
  const icon = await sharp(join(__dirname, '../../public/icon-512.png')).raw().toBuffer();
  expect(rendered.equals(icon)).toBe(true);
});

it('only handles same-origin page navigations and uses a private-data-free fallback on network failure', async () => {
  const origin = 'https://example.org';
  const fetch = jest.fn();
  const respondWith = jest.fn();
  const worker = new EventTarget();
  runInNewContext(readFileSync(join(__dirname, '../../public/sw.js'), 'utf8'), {
    self: Object.assign(worker, { location: { origin } }), fetch, URL, Response,
  });
  function request(path: string, mode = 'navigate', method = 'GET') {
    worker.dispatchEvent(Object.assign(new Event('fetch'), { request: { url: new URL(path, origin).href, mode, method }, respondWith }));
  }
  request('/api/me');
  request('/api/photos/1');
  request('/login', 'cors');
  request('/', 'navigate', 'POST');
  request('https://example.com/');
  expect(respondWith).not.toHaveBeenCalled();
  const online = new Response('original');
  fetch.mockResolvedValueOnce(online).mockRejectedValueOnce(new Error('Offline'));
  request('/');
  await expect(respondWith.mock.calls[0][0]).resolves.toBe(online);
  request('/account');
  const offline = await respondWith.mock.calls[1][0];
  expect(offline.status).toBe(503);
  expect(offline.headers.get('Cache-Control')).toBe('no-store');
  expect(await offline.text()).toContain('offline');
});

it('displays the test push and opens Gather when the notification is tapped', async () => {
  const worker = new EventTarget();
  const showNotification = jest.fn().mockResolvedValue(undefined);
  const openWindow = jest.fn().mockResolvedValue(undefined);
  const focus = jest.fn().mockResolvedValue(undefined);
  const matchAll = jest.fn().mockResolvedValueOnce([]).mockResolvedValueOnce([
    { url: 'https://example.org/account', focus },
  ]);
  runInNewContext(readFileSync(join(__dirname, '../../public/sw.js'), 'utf8'), {
    self: Object.assign(worker, {
      location: { origin: 'https://example.org' },
      registration: { showNotification },
      clients: { matchAll, openWindow },
    }), URL,
  });
  const waitUntil = jest.fn();
  const dispatch = (name: string, rest: object) => {
    worker.dispatchEvent(Object.assign(new Event(name), { waitUntil, ...rest }));
    return waitUntil.mock.lastCall?.[0];
  };
  await dispatch('push', { data: { json: () => ({ kind: 'gather.push-test' }) } });
  expect(showNotification).toHaveBeenCalledWith('Gather test notification',
    expect.objectContaining({ icon: '/icon-192.png', tag: 'gather-push-test' }));
  const notification = { tag: 'gather-push-test', close: jest.fn() };
  await dispatch('notificationclick', { notification });
  expect(notification.close).toHaveBeenCalled();
  expect(openWindow).toHaveBeenCalledWith('/');
  await dispatch('notificationclick', { notification });
  expect(focus).toHaveBeenCalled();
  expect(openWindow).toHaveBeenCalledTimes(1);
});
