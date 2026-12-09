import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const requireCjs = createRequire(import.meta.url);

type EslintConfig = {
  extends: string[];
  plugins: string[];
  rules: Record<string, unknown>;
};

const eslintConfig = requireCjs('../../.eslintrc.cjs') as EslintConfig;

describe('frontend ESLint accessibility guardrails', () => {
  it('enables jsx-a11y recommended rules', () => {
    expect(eslintConfig.extends).toContain('plugin:jsx-a11y/recommended');
    expect(eslintConfig.plugins).toContain('jsx-a11y');
  });

  it('keeps accessible names strict for controls and media', () => {
    expect(eslintConfig.rules['jsx-a11y/control-has-associated-label']).toEqual([
      'error',
      {
        ignoreElements: ['audio', 'canvas', 'embed', 'input', 'textarea', 'tr', 'td', 'video'],
        ignoreRoles: ['grid', 'listbox', 'menu', 'menubar', 'radiogroup', 'row', 'tablist', 'toolbar', 'tree', 'treegrid'],
        includeRoles: ['alert', 'dialog'],
      },
    ]);
    expect(eslintConfig.rules['jsx-a11y/alt-text']).toBe('error');
    expect(eslintConfig.rules['jsx-a11y/anchor-is-valid']).toEqual([
      'error',
      {
        components: ['Link', 'NavLink'],
        specialLink: ['to'],
        aspects: ['noHref', 'invalidHref', 'preferButton'],
      },
    ]);
  });
});
