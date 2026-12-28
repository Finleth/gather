import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import postcss from 'postcss';

it('uses compact footer padding and left-aligns draft actions in narrow dialogs', () => {
  const css = postcss.parse(readFileSync(join(__dirname, '..', 'globals.css'), 'utf8'));
  const buttonPadding: string[] = [];
  const narrowLayout: string[] = [];

  css.walkRules('.occurrence-footer-actions .button', rule => {
    rule.walkDecls('padding-inline', declaration => { buttonPadding.push(declaration.value); });
  });
  css.walkAtRules('container', query => {
    if (query.params !== 'occurrence-footer (max-width: 23.5rem)') return;
    query.walkRules('.occurrence-roster-actions', rule => {
      rule.walkDecls(declaration => { narrowLayout.push(`${declaration.prop}: ${declaration.value}`); });
    });
  });

  expect(buttonPadding).toEqual(['0.625rem']);
  expect(narrowLayout).toEqual(expect.arrayContaining(['flex-basis: 100%', 'justify-content: flex-start']));
});
