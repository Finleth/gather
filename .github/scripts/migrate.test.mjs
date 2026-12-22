import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { load } from 'js-yaml';

const workflow = load(readFileSync(new URL('../workflows/migrate.yml', import.meta.url), 'utf8'));
const job = workflow.jobs.migrate;
const migration = job.steps.find((step) => step.name === 'Apply pending migrations');

test('production migrations run on every main push with one active run', () => {
  assert.deepEqual(workflow.on, { push: { branches: ['main'] } });
  assert.equal(workflow.concurrency.group, 'gather-production-migrations');
  assert.equal(workflow.concurrency['cancel-in-progress'], false);
  assert.equal(job.environment, 'production');
  assert.deepEqual(workflow.permissions, { contents: 'read' });
});

test('the direct database secret is provided only to the migration step', () => {
  const secret = '${{ secrets.DATABASE_URL_UNPOOLED }}';
  assert.equal(migration.env.DATABASE_URL_UNPOOLED, secret);
  assert.equal(migration.env.NODE_ENV, 'production');
  assert.notEqual(job['continue-on-error'], true);
  assert.notEqual(migration['continue-on-error'], true);
  const otherSteps = job.steps.filter((step) => step !== migration);
  assert.ok(!JSON.stringify([workflow.env, job.env, otherSteps]).includes(secret));
  const precedingSteps = job.steps.slice(0, job.steps.indexOf(migration));
  assert.ok(precedingSteps.some((step) => /^npm ci(?:\s|$)/.test(step.run ?? '')));
  assert.ok(precedingSteps.some((step) => step.run === 'npm run test:deployment'));
});

function runMigration(databaseUrl, npmStatus = 0) {
  // Run the actual workflow command with a shell function in place of npm.
  // The empty PATH prevents real package executables from being invoked.
  const command = `npm() { printf '%s\n' "$*"; return "$NPM_STATUS"; }\n${migration.run}`;
  return spawnSync('/bin/bash', ['--noprofile', '--norc', '-eo', 'pipefail', '-c', command], {
    encoding: 'utf8',
    env: {
      PATH: '',
      NODE_ENV: 'production',
      DATABASE_URL_UNPOOLED: databaseUrl,
      DATABASE_URL: 'postgresql://fallback.example.test/gather',
      NPM_STATUS: String(npmStatus),
    },
  });
}

test('the migration fails before invoking npm when the direct secret is missing', () => {
  const result = runMigration('');
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /DATABASE_URL_UNPOOLED/);
});

test('the migration uses the existing Drizzle command and reports failures', () => {
  const databaseUrl = 'postgresql://direct.example.test/gather';
  const success = runMigration(databaseUrl);
  assert.equal(success.status, 0);
  assert.equal(success.stdout.trim(), 'run db:migrate');

  const failure = runMigration(databaseUrl, 23);
  assert.equal(failure.status, 23);
  assert.equal(failure.stdout.trim(), 'run db:migrate');
});
