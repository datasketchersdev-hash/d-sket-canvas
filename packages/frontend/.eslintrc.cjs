const noDirectApiLegacyAllowlist = require('./eslint.no-direct-api-allowlist.cjs');

module.exports = {
  root: true,
  env: {
    browser: true,
    es2020: true,
  },
  extends: [
    'eslint:recommended',
    'plugin:@typescript-eslint/recommended',
    'plugin:react/recommended',
    'plugin:react/jsx-runtime',
    'plugin:react-hooks/recommended',
    'plugin:jsx-a11y/recommended',
    'prettier',
  ],
  ignorePatterns: [
    'dist',
    '.eslintrc.cjs',
    'eslint.no-direct-api-allowlist.cjs',
    'eslint-plugin-local',
    'node_modules',
    '*.d.ts',
  ],
  parser: '@typescript-eslint/parser',
  parserOptions: {
    ecmaVersion: 'latest',
    sourceType: 'module',
    ecmaFeatures: {
      jsx: true,
    },
    // GitLab #1311 Phase-B4: deprecation/deprecation 룰이 parserServices 요구.
    // tsconfig.json은 test 파일 exclude → 별도 tsconfig.eslint.json 사용.
    project: ['./tsconfig.eslint.json'],
    tsconfigRootDir: __dirname,
  },
  plugins: [
    'react-refresh',
    '@typescript-eslint',
    'react',
    'react-hooks',
    'jsx-a11y',
    'local',
    'deprecation',
    'unused-imports',
  ],
  settings: {
    react: {
      version: 'detect',
    },
  },
  rules: {
    // React rules
    'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
    'react/prop-types': 'off',
    'react/display-name': 'off',

    // TypeScript rules
    '@typescript-eslint/no-unused-vars': [
      'warn',
      {
        argsIgnorePattern: '^_',
        varsIgnorePattern: '^_',
        caughtErrorsIgnorePattern: '^_',
      },
    ],
    '@typescript-eslint/no-explicit-any': 'warn',
    '@typescript-eslint/explicit-function-return-type': 'off',
    '@typescript-eslint/explicit-module-boundary-types': 'off',
    '@typescript-eslint/no-non-null-assertion': 'warn',
    '@typescript-eslint/consistent-type-imports': [
      'error',
      {
        prefer: 'type-imports',
        fixStyle: 'inline-type-imports',
      },
    ],

    // General rules
    'no-console': ['warn', { allow: ['warn', 'error'] }],
    'no-debugger': 'warn',
    'prefer-const': 'error',
    'no-var': 'error',

    // React Hooks rules
    'react-hooks/rules-of-hooks': 'error',
    'react-hooks/exhaustive-deps': 'warn',

    // Accessibility rules (#40): keep icon-only controls and media named.
    'jsx-a11y/control-has-associated-label': [
      'error',
      {
        ignoreElements: ['audio', 'canvas', 'embed', 'input', 'textarea', 'tr', 'td', 'video'],
        ignoreRoles: ['grid', 'listbox', 'menu', 'menubar', 'radiogroup', 'row', 'tablist', 'toolbar', 'tree', 'treegrid'],
        includeRoles: ['alert', 'dialog'],
      },
    ],
    'jsx-a11y/alt-text': 'error',
    'jsx-a11y/anchor-is-valid': [
      'error',
      {
        components: ['Link', 'NavLink'],
        specialLink: ['to'],
        aspects: ['noHref', 'invalidHref', 'preferButton'],
      },
    ],
    // Existing canvas/custom-widget debt is tracked by lint warnings first;
    // promote individual rules after the affected UI patterns are migrated.
    'jsx-a11y/aria-activedescendant-has-tabindex': 'warn',
    'jsx-a11y/click-events-have-key-events': 'warn',
    'jsx-a11y/interactive-supports-focus': 'warn',
    'jsx-a11y/label-has-associated-control': 'warn',
    'jsx-a11y/media-has-caption': 'warn',
    'jsx-a11y/no-autofocus': 'warn',
    'jsx-a11y/no-interactive-element-to-noninteractive-role': 'warn',
    'jsx-a11y/no-noninteractive-element-interactions': 'warn',
    'jsx-a11y/no-noninteractive-element-to-interactive-role': 'warn',
    'jsx-a11y/no-noninteractive-tabindex': 'warn',
    'jsx-a11y/no-redundant-roles': 'warn',
    'jsx-a11y/no-static-element-interactions': 'warn',
    'jsx-a11y/role-supports-aria-props': 'warn',

    // GitLab #1311 Phase-B4 (2026-05-11): deprecated API 사용 감시.
    // 라이브러리(@xyflow/react, react, etc.) deprecated 호출은 점진적으로 새 API로 마이그레이션.
    'deprecation/deprecation': 'warn',

    // GitLab #1311 Phase-B (2026-05-11): unused import는 `eslint --fix`로 자동 제거.
    // 변수 미사용은 동일 룰 warn 유지(autofix X).
    'unused-imports/no-unused-imports': 'error',
  },
  overrides: [
    // MVVM enforcement: View components must not import lib/api/* directly.
    // Scope = src/components/**/*.{ts,tsx}. The legacy allowlist holds files
    // that pre-date the rule; they're tracked for migration in
    // eslint.no-direct-api-allowlist.cjs and docs/frontend.md#mvvm.
    {
      files: ['src/components/**/*.{ts,tsx}'],
      excludedFiles: noDirectApiLegacyAllowlist,
      rules: {
        'local/no-direct-api-call-in-component': 'error',
      },
    },
    // GitLab #1308 Phase-5 (2026-05-10): View 컴포넌트(.tsx)는 store를 직접 import하지 않고
    // hooks/mvvm/useXxxVM 통해 접근해야 함. components 디렉토리 안의 .ts hook은 ViewModel
    // 카테고리이므로 제외(use*.ts 패턴). hooks/mvvm/ wrapper들은 store import 허용.
    {
      files: ['src/components/**/*.tsx'],
      excludedFiles: ['src/components/**/__tests__/**'],
      rules: {
        'no-restricted-imports': [
          'error',
          {
            patterns: [
              {
                group: ['@/store/*', '../../store/*', '../store/*'],
                message:
                  'View 컴포넌트는 store를 직접 import하지 말고 hooks/mvvm/useXxxVM wrapper를 사용하세요. 정책: docs/frontend.md#mvvm.',
              },
            ],
          },
        ],
      },
    },
    // Loop Task B (2026-05-10): test 파일은 vitest의 importOriginal<typeof import('mod')>() 패턴이
    // consistent-type-imports와 충돌, 빈 catch block(no-empty)이 일부 존재 → warn 다운.
    // Phase-E (2026-05-11): 테스트 파일은 `any`/`!` 사용이 의도적(mock 타입 우회, fixture assert) → off.
    {
      files: [
        'src/**/__tests__/**/*.{ts,tsx}',
        'src/**/*.test.{ts,tsx}',
        'src/**/*.spec.{ts,tsx}',
      ],
      rules: {
        '@typescript-eslint/consistent-type-imports': 'warn',
        'no-empty': 'warn',
        '@typescript-eslint/no-non-null-assertion': 'off',
        '@typescript-eslint/no-explicit-any': 'off',
      },
    },
    // Phase-E (2026-05-11): Storybook stories와 performance 테스트는 console.log가 의도된 도구 출력.
    {
      files: [
        'src/**/*.stories.{ts,tsx}',
        'src/__tests__/performance/**/*.{ts,tsx}',
      ],
      rules: {
        'no-console': 'off',
      },
    },
    // .d.ts 파일은 type-only declaration이라 `import()` annotation이 정상 패턴.
    {
      files: ['**/*.d.ts'],
      rules: {
        '@typescript-eslint/consistent-type-imports': 'off',
      },
    },
    // GitLab #1311 Phase-B1 (2026-05-10): src/ no-empty 9건 정리 후 strict 환원.
    // no-useless-escape는 잔류 1건만 있어 warn 유지 — Phase-B2에서 처리.
    {
      files: ['src/**/*.{ts,tsx}'],
      excludedFiles: [
        'src/**/__tests__/**/*.{ts,tsx}',
        'src/**/*.test.{ts,tsx}',
        'src/**/*.spec.{ts,tsx}',
      ],
      rules: {
        'no-useless-escape': 'warn',
      },
    },
  ],
};
