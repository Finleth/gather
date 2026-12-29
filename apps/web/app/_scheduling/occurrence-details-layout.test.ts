import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import postcss from 'postcss';

it('keeps a border on the note editor only', () => {
  const css = postcss.parse(readFileSync(join(__dirname, '..', 'globals.css'), 'utf8'));
  const borders = (selector: string) => {
    const values: string[] = [];
    css.walkRules(selector, rule => {
      rule.walkDecls('border', declaration => { values.push(declaration.value); });
    });
    return values;
  };

  expect(borders('.service-note-area')).toEqual([]);
  expect(borders('textarea.service-note-area')).toEqual(['1px solid var(--color-control-border)']);
});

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
