import { Buffer } from 'node:buffer';
import { writeFile } from 'node:fs/promises';
import { URL } from 'node:url';
import sharp from 'sharp';

// One geometric lowercase g and baseline dot for every size, independent of installed fonts.
function artwork(size, { maskable = false, badge = false } = {}) {
  const viewBox = maskable ? '-14 -14 128 128' : '0 0 100 100';
  return `<svg xmlns="http://www.w3.org/2000/svg" version="1.2" baseProfile="tiny-ps" width="${size}" height="${size}" viewBox="${viewBox}">
    <title>Gather</title>
    ${badge ? '' : '<rect x="-14" y="-14" width="128" height="128" fill="#f8f9f6"/>'}
    <path fill="${badge ? 'white' : '#243c31'}" fill-rule="evenodd" d="
      M54 14H67V62C67 79 56 89 39 89C28 89 19 85 14 77L25 70
      C28 75 33 77 40 77C49 77 54 72 54 63V59
      C50 64 44 67 37 67C22 67 11 55 11 40C11 24 22 13 37 13
      C44 13 50 16 54 21Z
      M54 40C54 31 48 25 39 25C30 25 24 31 24 40
      C24 49 30 55 39 55C48 55 54 49 54 40Z"/>
    <circle cx="81" cy="59" r="7.5" fill="${badge ? 'white' : '#b77b5c'}"/>
  </svg>`;
}

function render(size, options) {
  return sharp(Buffer.from(artwork(size, options))).png().toBuffer();
}

await writeFile(new URL('../public/bimi.svg', import.meta.url), artwork(512));

for (const [name, size, options] of [
  ['icon-192', 192], ['icon-512', 512], ['icon-maskable-512', 512, { maskable: true }],
  ['apple-touch-icon', 180], ['notification-badge', 96, { badge: true }],
]) {
  await writeFile(new URL(`../public/${name}.png`, import.meta.url), await render(size, options));
}

// Single 32-bit PNG entry in an ICO container.
const favicon = await render(32);
const header = Buffer.from('00000100010020200000010020000000000016000000', 'hex');
header.writeUInt32LE(favicon.length, 14);
await writeFile(new URL('../app/favicon.ico', import.meta.url), Buffer.concat([header, favicon]));
