// Linter commun au backend, au frontend et aux scripts : npm run lint (à la racine).
// La mise en forme reste le travail de Prettier : aucune règle de style ici.
import js from '@eslint/js';
import svelte from 'eslint-plugin-svelte';
import globals from 'globals';
import ts from 'typescript-eslint';

export default ts.config(
  { ignores: ['**/node_modules/', '**/dist/', '**/build/', '**/.svelte-kit/', '**/coverage/'] },
  js.configs.recommended,
  ts.configs.recommended,
  svelte.configs.recommended,
  {
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
    rules: {
      // TypeScript signale déjà les noms inconnus, et connaît les types globaux.
      'no-undef': 'off',
      // Le site est toujours servi à la racine du domaine : resolve() n'apporterait rien.
      'svelte/no-navigation-without-resolve': 'off',
      // Un nom qui commence par _ est volontairement inutilisé.
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' },
      ],
    },
  },
  {
    // Les corps de réponse et les documents simulés n'ont pas de type utile dans les tests.
    files: ['backend/tests/**'],
    rules: { '@typescript-eslint/no-explicit-any': 'off' },
  },
  {
    files: ['**/*.svelte', '**/*.svelte.ts'],
    languageOptions: { parserOptions: { parser: ts.parser } },
  },
);
