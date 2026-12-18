import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import postcss from 'postcss';

it('reserves space for the overview snowflake beside the text on mobile', () => {
  const css = postcss.parse(readFileSync(join(__dirname, 'globals.css'), 'utf8'));
  const mobileStyles = new Map<string, Record<string, string>>();

  css.walkAtRules('media', media => {
    if (media.params !== '(max-width: 590px)') return;
    media.walkRules(rule => {
      const declarations: Record<string, string> = {};
      rule.walkDecls(declaration => { declarations[declaration.prop] = declaration.value; });
      mobileStyles.set(rule.selector, declarations);
    });
  });

  const card = mobileStyles.get('.tip-card');
  const decoration = mobileStyles.get('.tip-decoration');
  expect(card?.['padding-right']).toMatch(/^\d+px$/);
  expect(decoration?.width).toMatch(/^\d+px$/);
  expect(decoration?.['font-size']).toBe(decoration?.width);
  // Leave room for the decoration's rotation and a gap between it and the copy.
  expect(parseFloat(card!['padding-right'])).toBeGreaterThanOrEqual(parseFloat(decoration!.width) + 16);
});
