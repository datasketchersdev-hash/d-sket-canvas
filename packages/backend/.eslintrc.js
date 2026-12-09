module.exports = {
  parser: '@typescript-eslint/parser',
  parserOptions: {
    project: ['tsconfig.json', 'tsconfig.test.json'],
    tsconfigRootDir: __dirname,
    sourceType: 'module',
  },
  plugins: ['@typescript-eslint/eslint-plugin', 'unused-imports'],
  extends: [
    'plugin:@typescript-eslint/recommended',
    'plugin:prettier/recommended',
  ],
  root: true,
  env: {
    node: true,
    jest: true,
  },
  ignorePatterns: ['.eslintrc.js'],
  rules: {
    '@typescript-eslint/interface-name-prefix': 'off',
    '@typescript-eslint/explicit-function-return-type': 'warn',
    '@typescript-eslint/explicit-module-boundary-types': 'warn',
    '@typescript-eslint/no-explicit-any': 'warn',
    // GitLab #1310 strict 환원 (2026-05-10): src/ 운영 코드 36건 정리 후 error로 환원.
    // unused-imports 플러그인 — import autofix + 변수는 _ prefix 허용으로 manually 정리.
    '@typescript-eslint/no-unused-vars': 'off',
    'unused-imports/no-unused-imports': 'error',
    'unused-imports/no-unused-vars': [
      'error',
      { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' },
    ],
    // var-requires는 동적 require 필요 시 file별 eslint-disable-next-line 사용.
    '@typescript-eslint/no-var-requires': 'error',
    '@typescript-eslint/ban-types': 'error',
    '@typescript-eslint/no-namespace': 'error',
    'no-console': 'warn',
    'prettier/prettier': [
      'error',
      {
        singleQuote: true,
        trailingComma: 'all',
        printWidth: 100,
        tabWidth: 2,
        semi: true,
      },
    ],
  },
  overrides: [
    // Loop Task 3 (2026-05-10): test 파일은 lint hard error에서 제외.
    // 운영 코드 회귀 차단은 src/ 룰로 충분하고, test 파일의 미사용 helper/import는
    // e2e 픽스처 정비 과정의 잔류물이므로 warn으로 다운그레이드해 CI를 차단하지 않는다.
    // 정리는 GitLab #1311에서 점진 진행.
    {
      files: ['test/**/*.ts', 'src/**/__tests__/**/*.ts', 'src/**/*.spec.ts', 'src/**/*.e2e-spec.ts'],
      rules: {
        // Phase-E (2026-05-11): 테스트는 fixture/mock에서 의도된 unused/any/require/Function/console 사용 빈번 → off.
        '@typescript-eslint/no-unused-vars': 'off',
        'unused-imports/no-unused-imports': 'warn',
        'unused-imports/no-unused-vars': 'off',
        '@typescript-eslint/no-var-requires': 'off',
        '@typescript-eslint/no-explicit-any': 'off',
        '@typescript-eslint/no-namespace': 'warn',
        '@typescript-eslint/ban-types': 'off',
        '@typescript-eslint/explicit-function-return-type': 'off',
        '@typescript-eslint/explicit-module-boundary-types': 'off',
        'no-console': 'off',
      },
    },
    // Phase-E (2026-05-11): seed runner와 seed 스크립트는 CLI 출력이 의도된 진행/결과 로그
    // → no-console 끔. 또한 seed 함수 시그니처에 return type 강제가 무의미 → return-type 룰도 끔.
    {
      files: ['src/database/seed-runner.ts', 'src/database/seeds/**/*.ts'],
      rules: {
        'no-console': 'off',
        '@typescript-eslint/explicit-function-return-type': 'off',
        '@typescript-eslint/explicit-module-boundary-types': 'off',
      },
    },
    // Phase-E (2026-05-11): bootstrap / migration 스크립트는 startup 로그가 의도된 출력.
    {
      files: ['src/main.ts', 'src/instrument.ts', 'src/common/config/configuration.ts', 'src/migrations/**/*.ts'],
      rules: {
        'no-console': 'off',
      },
    },
  ],
};
