'use strict';

/**
 * Disallow importing from `lib/api/*` inside View-layer files (components/).
 *
 * MVVM enforcement: Components are the View layer and must not call HTTP/API
 * modules directly. API access belongs in a ViewModel hook (use*.ts) which the
 * component then consumes. This keeps Views easy to test, swap, and migrate.
 *
 * The rule fires when the import source resolves to `lib/api` or any descendant
 * (`@/lib/api/foo`, `../../lib/api/bar`, `lib/api`). Scope (which files are
 * "View" files) is configured via ESLint `overrides` in `.eslintrc.cjs`, not
 * inside the rule, so the rule itself stays composable.
 *
 * Related issue: GitLab #1170 (canvas-fe-2 MVVM roadmap).
 */
const API_PATH_RE = /(?:^|\/)lib\/api(?:\/|$)/;

function isApiSource(value) {
  return typeof value === 'string' && API_PATH_RE.test(value);
}

module.exports = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'Disallow direct imports from `lib/api/*` inside View components — wrap API calls in a ViewModel hook.',
      recommended: false,
      url: 'https://git.data-sketchers.dev/d-sket/core/d-sket-canvas/-/blob/main/docs/frontend.md#mvvm--no-direct-api-calls-in-components',
    },
    schema: [],
    messages: {
      noDirectApiImport:
        'Components must not import "{{source}}" directly. Move the call into a ViewModel hook (e.g., `hooks/useFeature.ts` or a colocated `useFoo.ts`) and import the hook here. See docs/frontend.md#mvvm--no-direct-api-calls-in-components.',
    },
  },

  create(context) {
    function reportIfApi(node, sourceValue) {
      if (!isApiSource(sourceValue)) return;
      context.report({
        node,
        messageId: 'noDirectApiImport',
        data: { source: sourceValue },
      });
    }

    return {
      ImportDeclaration(node) {
        reportIfApi(node, node.source.value);
      },
      ImportExpression(node) {
        if (node.source && node.source.type === 'Literal') {
          reportIfApi(node, node.source.value);
        }
      },
      CallExpression(node) {
        if (
          node.callee.type === 'Identifier' &&
          node.callee.name === 'require' &&
          node.arguments.length > 0 &&
          node.arguments[0].type === 'Literal'
        ) {
          reportIfApi(node, node.arguments[0].value);
        }
      },
    };
  },
};
