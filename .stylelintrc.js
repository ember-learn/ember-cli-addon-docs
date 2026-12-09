'use strict';

module.exports = {
  extends: ['stylelint-config-standard', 'stylelint-prettier/recommended'],
  overrides: [
    {
      files: ['lib/tailwind/theme.css'],
      rules: {
        'at-rule-no-unknown': [true, { ignoreAtRules: ['theme', 'utility'] }],
        'custom-property-pattern': null,
        'custom-property-empty-line-before': null,
        'value-keyword-case': null,
      },
    },
  ],
};
