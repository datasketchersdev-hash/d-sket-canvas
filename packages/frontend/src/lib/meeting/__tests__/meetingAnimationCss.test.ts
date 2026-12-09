import { readFileSync } from 'fs';
import { resolve } from 'path';
import { describe, expect, it } from 'vitest';

describe('meeting node lifecycle CSS', () => {
  const cssPath = resolve(
    __dirname,
    '../../../../../design-system/src/styles/animations.css',
  );
  const css = readFileSync(cssPath, 'utf-8');

  function keyframesBlock(name: string): string {
    const start = css.indexOf(`@keyframes ${name}`);
    expect(start, `${name} keyframes should exist`).toBeGreaterThanOrEqual(0);
    const next = css.indexOf('@keyframes', start + 1);
    return css.slice(start, next === -1 ? undefined : next);
  }

  it('does not animate transform on meeting node wrappers', () => {
    expect(keyframesBlock('nodePopIn')).not.toMatch(/\btransform\s*:/);
    expect(keyframesBlock('nodePulse')).not.toMatch(/\btransform\s*:/);
  });
});
