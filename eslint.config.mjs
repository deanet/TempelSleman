import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

export default [
  {
    ignores: ['dist/**/*', 'node_modules/**/*', 'src/**/*', 'macos/**/*'],
  },
  firebaseRulesPlugin.configs['flat/recommended'],
];
