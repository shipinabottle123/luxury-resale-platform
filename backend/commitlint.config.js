module.exports = {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'type-enum': [
      2,
      'always',
      [
        'feat',     // New feature
        'fix',      // Bug fix
        'docs',     // Documentation only changes
        'style',    // Code style changes (formatting, etc)
        'refactor', // Code refactoring
        'perf',     // Performance improvements
        'test',     // Adding or updating tests
        'build',    // Build system changes
        'ci',       // CI/CD changes
        'chore',    // Other changes that don't modify src or test files
        'revert',   // Revert a previous commit
        'wip',      // Work in progress
      ],
    ],
    'type-case': [2, 'always', 'lower-case'],
    'subject-case': [2, 'never', ['upper-case', 'pascal-case']],
    'subject-empty': [2, 'never'],
    'subject-max-length': [2, 'always', 100],
    'body-max-line-length': [2, 'always', 100],
    'header-max-length': [2, 'always', 100],
  },
  prompt: {
    questions: {
      type: {
        description: "Select the type of change you're committing",
        enum: {
          feat: {
            description: '✨ A new feature',
            title: 'Features',
            emoji: '✨',
          },
          fix: {
            description: '🐛 A bug fix',
            title: 'Bug Fixes',
            emoji: '🐛',
          },
          docs: {
            description: '📚 Documentation only changes',
            title: 'Documentation',
            emoji: '📚',
          },
          style: {
            description: '💎 Code style changes (white-space, formatting, etc)',
            title: 'Styles',
            emoji: '💎',
          },
          refactor: {
            description: '♻️ Code refactoring (neither fixes a bug nor adds a feature)',
            title: 'Code Refactoring',
            emoji: '♻️',
          },
          perf: {
            description: '⚡️ Performance improvements',
            title: 'Performance Improvements',
            emoji: '⚡️',
          },
          test: {
            description: '✅ Adding or updating tests',
            title: 'Tests',
            emoji: '✅',
          },
          build: {
            description: '🏗️ Build system or external dependency changes',
            title: 'Builds',
            emoji: '🏗️',
          },
          ci: {
            description: '🤖 CI/CD configuration changes',
            title: 'Continuous Integration',
            emoji: '🤖',
          },
          chore: {
            description: "🧹 Other changes that don't modify src or test files",
            title: 'Chores',
            emoji: '🧹',
          },
          revert: {
            description: '⏪ Revert a previous commit',
            title: 'Reverts',
            emoji: '⏪',
          },
        },
      },
    },
  },
};