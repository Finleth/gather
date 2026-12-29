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

it('moves the assigned people directly from the right column to below the segment details', () => {
  const css = postcss.parse(readFileSync(join(__dirname, '..', 'globals.css'), 'utf8'));
  const placements: { media?: string; column?: string; row?: string; inset?: string }[] = [];

  css.walkRules('.occurrence-assignees', rule => {
    const declarations = new Map<string, string>();
    rule.walkDecls(declaration => { declarations.set(declaration.prop, declaration.value); });
    placements.push({
      media: rule.parent?.type === 'atrule' && rule.parent.name === 'media' ? rule.parent.params : undefined,
      column: declarations.get('grid-column'),
      row: declarations.get('grid-row'),
      inset: declarations.get('padding-inline-start'),
    });
  });

  expect(placements).toEqual([
    { column: '3', row: '1', inset: '0.75rem' },
    { media: '(max-width: 590px)', column: '2', row: 'auto', inset: '0' },
  ]);
});
