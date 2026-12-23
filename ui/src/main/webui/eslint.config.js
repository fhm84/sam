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
      // `OnPush` everywhere: no component opts out with `ChangeDetectionStrategy.Eager`.
      '@angular-eslint/prefer-on-push-component-change-detection': 'error',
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
        // Optimus then writes a menu label to innerHTML, and `p-menu` turns off Angular's sanitizer.
        {
          selector: "Property:matches([key.name='escape'], [key.value='escape'])[value.raw='false']",
          message: 'No `escape: false`: the label would show as HTML, and it may hold a name typed by a user.',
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
