// @ts-check
const eslint = require('@eslint/js');
const tseslint = require('typescript-eslint');
const angular = require('angular-eslint');
const { defineConfig } = require('eslint/config');

module.exports = defineConfig(
  // Generated from the Java API (sync-datamodels skill).
  { ignores: ['src/app/model/datamodels.d.ts'] },
  {
    files: ['**/*.ts'],
    extends: [
      eslint.configs.recommended,
      ...tseslint.configs.recommended,
      ...tseslint.configs.stylistic,
      ...angular.configs.tsRecommended,
    ],
    processor: angular.processInlineTemplates,
    rules: {
      '@angular-eslint/directive-selector': [
        'error',
        { type: 'attribute', prefix: 'app', style: 'camelCase' },
      ],
      '@angular-eslint/component-selector': [
        'error',
        { type: 'element', prefix: 'app', style: 'kebab-case' },
      ],
      // Off for now: switching a component to OnPush can silently stop re-renders where state
      // is mutated in place (e.g. p-table rows); convert when touching a component.
      '@angular-eslint/prefer-on-push-component-change-detection': 'off',
      // Inputs and outputs are signals (`input()`, `output()`), not `@Input()` / `@Output()`.
      '@angular-eslint/prefer-signals': [
        'error',
        { preferInputSignals: true, preferQuerySignals: false, preferReadonlySignalProperties: false },
      ],
      '@angular-eslint/prefer-output-emitter-ref': 'error',
      // Empty `error() {}` handlers are deliberate (errorInterceptor shows the toast), as are
      // the no-op ControlValueAccessor callbacks.
      '@typescript-eslint/no-empty-function': 'off',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', ignoreRestSiblings: true },
      ],
      // `x as unknown as T` turns type checking off. The generated model already types UUIDs as
      // string; where it really differs from the wire format (LocalDate typed Date, Duration typed
      // long), disable it on that line and say why.
      'no-restricted-syntax': [
        'error',
        {
          selector: "TSAsExpression[expression.type='TSAsExpression'][expression.typeAnnotation.type='TSUnknownKeyword']",
          message: 'No `as unknown as`: fix the type, or disable this line with the reason (model vs. wire format).',
        },
      ],
    },
  },
  {
    // Test doubles: loosely typed mocks are fine here.
    files: ['**/*.spec.ts', 'src/test-setup.ts'],
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
      'no-restricted-syntax': 'off',
    },
  },
  {
    files: ['**/*.html'],
    extends: [...angular.configs.templateRecommended, ...angular.configs.templateAccessibility],
    rules: {
      '@angular-eslint/template/eqeqeq': ['error', { allowNullOrUndefined: true }],
      // A <label> wrapping an Optimus checkbox or radio button labels it
      '@angular-eslint/template/label-has-associated-control': [
        'error',
        { controlComponents: ['p-checkbox', 'p-radiobutton'] },
      ],
    },
  },
);
