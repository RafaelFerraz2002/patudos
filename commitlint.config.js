// Conventional Commits, checked by the commit-msg hook in lefthook.yml. Subjects may be in any case and may use
// em dashes or Portuguese words (the phase commits do); the scope, when present, must be listed.
module.exports = {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'scope-enum': [
      2,
      'always',
      ['api', 'mobile', 'web', 'shared', 'config', 'docker', 'ci', 'deps', 'docs', 'release'],
    ],
    'subject-case': [0],
    'header-max-length': [2, 'always', 120],
    'body-max-line-length': [0],
    'footer-max-line-length': [0],
  },
};
