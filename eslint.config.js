import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import i18next from 'eslint-plugin-i18next';
import tseslint from 'typescript-eslint';

const ONLY_INDEX = 'Reach another module or the kernel only through its index.js.';
const LEAVES = 'This import leaves apps/server/src.';

// [folder glob, [regex, message][]] per folder depth under apps/server/src.
function serverBoundaries() {
  const rules = [
    [
      '*.ts',
      [
        [String.raw`^\.\./`, LEAVES],
        [String.raw`^\./(?:kernel|modules/[^/]+)/(?!index\.js$)`, ONLY_INDEX],
      ],
    ],
    ['kernel/*.ts', [[String.raw`^\.\./`, LEAVES]]],
    [
      'seed/*.ts',
      [[String.raw`^\.\./(?!(?:kernel/index|modules/[^/]+/(?:index|seed))\.js$)`, ONLY_INDEX]],
    ],
    [
      'modules/*.ts',
      [
        [String.raw`^\.\./(?!kernel/index\.js$)`, LEAVES],
        [String.raw`^\./[^/]+/(?!index\.js$)`, ONLY_INDEX],
      ],
    ],
    [
      'modules/*/*.ts',
      [
        [String.raw`^\.\./\.\./(?!kernel/index\.js$)`, LEAVES],
        [String.raw`^\.\./[^./][^/]*/(?!index\.js$)`, ONLY_INDEX],
      ],
    ],
    [
      'modules/*/*/*.ts',
      [
        [String.raw`^\.\./\.\./\.\./(?!kernel/index\.js$)`, LEAVES],
        [String.raw`^\.\./\.\./[^./][^/]*/(?!index\.js$)`, ONLY_INDEX],
      ],
    ],
  ];
  return rules.map(([glob, patterns]) => ({
    files: [`apps/server/src/${glob}`],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: patterns.map(([regex, message]) => ({ regex, message })) },
      ],
    },
  }));
}

export default tseslint.config(
  {
    ignores: [
      'node_modules/**',
      '**/dist/**',
      '**/coverage/**',
      'docs/discovery/**',
      '.private-data/**',
      '.claude/**',
      '.tools/**',
      'pnpm-lock.yaml',
    ],
  },
  js.configs.recommended,
  // The public website (website/, plain browser script) and its form Lambda (infra/website/lambda, Node).
  {
    files: ['website/**/*.js'],
    languageOptions: {
      sourceType: 'script',
      globals: Object.fromEntries(
        [
          'document',
          'location',
          'matchMedia',
          'addEventListener',
          'scrollY',
          'setTimeout',
          'clearTimeout',
          'requestAnimationFrame',
          'cancelAnimationFrame',
          'performance',
          'IntersectionObserver',
          'FormData',
          'fetch',
        ].map((g) => [g, 'readonly']),
      ),
    },
  },
  {
    files: ['infra/website/lambda/**/*.mjs'],
    languageOptions: { globals: { process: 'readonly', Buffer: 'readonly' } },
  },
  ...tseslint.configs.recommended,
  {
    files: ['**/*.ts'],
    rules: {
      'max-lines': ['warn', { max: 400, skipBlankLines: true, skipComments: true }],
      'max-lines-per-function': ['error', { max: 60, skipBlankLines: true, skipComments: true }],
      complexity: ['error', 12],
      'max-depth': ['error', 4],
      'max-params': ['error', 4],
      // A rest-destructured sibling is dropped on purpose, so it may go unused.
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', ignoreRestSiblings: true },
      ],
    },
  },
  // Module boundaries (ticket 03): the same rules tools/check-boundaries.ts checks, at edit time.
  ...serverBoundaries(),
  {
    files: ['**/*.tsx'],
    rules: {
      'max-lines-per-function': ['error', { max: 60, skipBlankLines: true, skipComments: true }],
      complexity: ['error', 12],
      'max-depth': ['error', 4],
      'max-params': ['error', 4],
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    },
  },
  {
    files: ['apps/web/src/**/*.tsx'],
    plugins: { i18next },
    rules: {
      // No hard-coded UI copy in the web tree; text and attributes go through t('key').
      'i18next/no-literal-string': [
        'error',
        {
          mode: 'jsx-only',
          'jsx-attributes': {
            exclude: [
              'className',
              'styleName',
              'style',
              'type',
              'key',
              'id',
              'width',
              'height',
              'data-testid',
              'role',
              'to',
              'href',
              'htmlFor',
              'target',
              'rel',
              'aria-hidden',
              'path',
              'mode',
              // The kit's Text: typed unions, never copy.
              'as',
              'size',
              'tone',
              'weight',
              // The kit's Button tier (ADR 0150): a typed union, never copy.
              'tier',
            ],
          },
          words: {
            exclude: ['[0-9!-/:-@[-`{-~]+', '[A-Z_-]+', /^\p{Emoji}+$/u, /^[·–—…←→]+$/u],
          },
        },
      ],
    },
  },
  {
    files: ['**/*.test.ts'],
    rules: {
      'max-lines': 'off',
      'max-lines-per-function': 'off',
      complexity: 'off',
    },
  },
  prettier,
);
