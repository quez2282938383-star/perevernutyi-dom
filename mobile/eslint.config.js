const { defineConfig } = require('eslint/config');
const expo = require('eslint-config-expo/flat');

module.exports = defineConfig([expo, { rules: { 'import/no-named-as-default-member': 'off' } }, { files: ['*.config.js'], languageOptions: { globals: { __dirname: 'readonly' } } }, { ignores: ['dist/*', '.expo/*', 'expo-env.d.ts'] }]);
