import { describe, it } from 'vitest';
import { RuleTester, type Rule } from 'eslint';

// Use createRequire so we can pull the .cjs rule into an ESM/TS test file
// without relying on dynamic import (which would resolve as ESM).
import { createRequire } from 'node:module';
const requireCjs = createRequire(import.meta.url);
const rule: Rule.RuleModule = requireCjs(
  '../../eslint-plugin-local/rules/no-direct-api-call-in-component.cjs',
);

const ruleTester = new RuleTester({
  parserOptions: {
    ecmaVersion: 2022,
    sourceType: 'module',
  },
});

describe('eslint-plugin-local/no-direct-api-call-in-component', () => {
  it('passes RuleTester valid + invalid cases', () => {
    ruleTester.run('no-direct-api-call-in-component', rule, {
      valid: [
        // Non-api imports must never trip the rule.
        { code: "import { useState } from 'react';" },
        { code: "import clsx from 'clsx';" },
        { code: "import { useFoo } from '@/hooks/useFoo';" },
        { code: "import type { CanvasNode } from '@/types/canvas';" },
        // Look-alikes (`apiHelpers`, `apicommon`, `lib/apifoo`) — not lib/api/*.
        { code: "import { x } from '@/lib/apiHelpers';" },
        { code: "import { x } from '@/lib/apicommon';" },
        { code: "import { x } from '@/utils/lib/apifoo';" },
        // Dynamic import of a non-api module.
        { code: "const m = import('@/lib/utils');" },
      ],
      invalid: [
        {
          code: "import { getCanvases } from '@/lib/api/canvas';",
          errors: [
            {
              messageId: 'noDirectApiImport',
              data: { source: '@/lib/api/canvas' },
            },
          ],
        },
        {
          code: "import { folderApi } from '@/lib/api/folder';",
          errors: [{ messageId: 'noDirectApiImport' }],
        },
        {
          code: "import type { ReactionEmoji } from '@/lib/api/comment';",
          errors: [{ messageId: 'noDirectApiImport' }],
        },
        // Relative path variant.
        {
          code: "import { x } from '../../lib/api/auth';",
          errors: [{ messageId: 'noDirectApiImport' }],
        },
        // Bare `lib/api` index import.
        {
          code: "import api from '@/lib/api';",
          errors: [{ messageId: 'noDirectApiImport' }],
        },
        // Dynamic import().
        {
          code: "const m = import('@/lib/api/meeting');",
          errors: [{ messageId: 'noDirectApiImport' }],
        },
        // require() form.
        {
          code: "const m = require('@/lib/api/payment');",
          errors: [{ messageId: 'noDirectApiImport' }],
        },
        // Multiple violations in a single source.
        {
          code: [
            "import { a } from '@/lib/api/canvas';",
            "import { b } from '@/lib/api/folder';",
          ].join('\n'),
          errors: [
            { messageId: 'noDirectApiImport' },
            { messageId: 'noDirectApiImport' },
          ],
        },
      ],
    });
  });
});
