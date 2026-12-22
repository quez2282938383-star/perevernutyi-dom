import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['drizzle', '.data', 'uploads', 'node_modules'] },
  // Код страницы администратора выполняется в браузере.
  { files: ['src/admin/*.js'], languageOptions: { globals: Object.fromEntries(['document', 'fetch', 'sessionStorage', 'confirm', 'setTimeout', 'clearTimeout', 'URL', 'URLSearchParams'].map((g) => [g, 'readonly'])) } },
  js.configs.recommended,
  ...tseslint.configs.recommended,
);
