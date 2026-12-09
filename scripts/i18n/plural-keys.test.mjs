import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { missingLocaleKeys } from './plural-keys.mjs';

describe('locale plural keys', () => {
  const union = new Set(['panel.items', 'panel.items_one', 'panel.items_other', 'panel.title']);

  it('accepts Korean and Japanese base keys without English plural suffixes', () => {
    for (const locale of ['ko', 'ja']) {
      assert.deepEqual(missingLocaleKeys(locale, union, new Set(['panel.items', 'panel.title'])), []);
    }
  });

  it('requires every English plural form and accepts them without a base key', () => {
    assert.deepEqual(missingLocaleKeys('en', union, new Set(['panel.items_one', 'panel.items_other', 'panel.title'])), []);
    assert.deepEqual(missingLocaleKeys('en', union, new Set(['panel.items_one', 'panel.title'])), ['panel.items', 'panel.items_other']);
  });

  it('reports a missing non-plural key', () => {
    assert.deepEqual(missingLocaleKeys('ja', union, new Set(['panel.items'])), ['panel.title']);
  });
});
