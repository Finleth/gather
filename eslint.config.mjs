import { fileURLToPath } from 'node:url';
import js from '@eslint/js';
import next from '@next/eslint-plugin-next';
import { defineConfig, globalIgnores } from 'eslint/config';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

export default defineConfig([
  globalIgnores([
    '**/dist/',
    '**/coverage/',
    '**/.next/',
    '**/.next-dev/',
    '**/.swc/',
    '**/next-env.d.ts',
  ]),
  js.configs.recommended,
  {
    files: ['apps/**/*.{ts,tsx}', 'packages/**/*.ts'],
    extends: [tseslint.configs.recommended],
  },
  {
    files: ['apps/web/**/*.{ts,tsx,js,jsx,mjs}'],
    extends: [next.flatConfig.coreWebVitals, reactHooks.configs['recommended-latest']],
    settings: {
      next: { rootDir: fileURLToPath(new URL('./apps/web/', import.meta.url)) },
    },
  },
]);
