import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import postcss from 'postcss';

it('stacks serving metadata below the segment name on desktop and mobile', () => {
  const css = postcss.parse(readFileSync(join(__dirname, '..', 'globals.css'), 'utf8'));
  const columns: string[] = [];
  const metadataUtilities: string[] = [];

  css.walkRules('.serving-details-list li', rule => {
    rule.walkDecls('grid-template-columns', declaration => { columns.push(declaration.value); });
  });
  css.walkRules('.serving-meta', rule => {
    rule.walkAtRules('apply', apply => { metadataUtilities.push(...apply.params.split(/\s+/)); });
  });

  expect(columns).toEqual(['4.25rem minmax(0, 1fr)']);
  expect(metadataUtilities).toEqual(expect.arrayContaining(['col-start-2', 'flex', 'flex-wrap']));
});
