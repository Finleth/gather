/** @jest-environment node */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import tailwind from '@tailwindcss/postcss';
import postcss from 'postcss';

it('compiles the global stylesheet with Tailwind', async () => {
  const path = join(__dirname, 'globals.css');
  const result = await postcss([tailwind({ base: __dirname, optimize: false })])
    .process(readFileSync(path, 'utf8'), { from: path });

  expect(result.css).toContain('.service-note-area');
});
