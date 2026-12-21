// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*'],
  },
  // Config files and config plugins run in Node.
  {
    files: ['*.js', 'plugins/*.js'],
    languageOptions: { globals: { __dirname: 'readonly' } },
  },
  // zenflow's screens were written for Biome without the React Compiler (off in app.json): its rules don't apply there.
  {
    files: ['src/app/**', 'src/components/**', 'src/hooks/**', 'src/lib/**'],
    rules: {
      'react-hooks/refs': 'off',
      'react-hooks/set-state-in-effect': 'off',
      'react-hooks/immutability': 'off',
      'react-hooks/purity': 'off',
      'react-hooks/preserve-manual-memoization': 'off',
      'react-hooks/use-memo': 'off',
      'react-hooks/globals': 'off',
      'import/namespace': 'off', // re-exported enums (Notifications.AndroidImportance) it cannot follow; tsc checks these
    },
  },
]);
