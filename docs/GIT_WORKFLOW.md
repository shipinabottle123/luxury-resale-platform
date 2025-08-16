# Git Workflow & Team Collaboration Guide

## Table of Contents
- [Branch Strategy](#branch-strategy)
- [Commit Guidelines](#commit-guidelines)
- [Pull Request Process](#pull-request-process)
- [Code Review Standards](#code-review-standards)
- [Release Process](#release-process)
- [Emergency Procedures](#emergency-procedures)

## Branch Strategy

We follow a modified GitFlow workflow optimized for continuous delivery:

### Main Branches

```
main            → Production-ready code (protected)
develop         → Integration branch for features
```

### Supporting Branches

```
feature/*       → New features and enhancements
bugfix/*        → Bug fixes for develop branch
hotfix/*        → Emergency fixes for production
release/*       → Release preparation branches
chore/*         → Maintenance tasks (deps, configs)
```

### Branch Naming Convention

```bash
feature/JIRA-123-user-authentication
bugfix/JIRA-456-fix-payment-processing
hotfix/JIRA-789-critical-security-patch
release/v1.2.0
chore/update-dependencies
```

### Branch Protection Rules

**main branch:**
- Require pull request reviews (minimum 2)
- Require status checks to pass
- Require branches to be up to date
- Include administrators in restrictions
- Enforce linear history

**develop branch:**
- Require pull request reviews (minimum 1)
- Require status checks to pass
- Dismiss stale reviews on new commits

## Commit Guidelines

We follow [Conventional Commits](https://www.conventionalcommits.org/) specification:

### Commit Message Format

```
<type>(<scope>): <subject>

<body>

<footer>
```

### Types

- `feat`: New feature
- `fix`: Bug fix
- `docs`: Documentation changes
- `style`: Code style changes (formatting, semicolons, etc.)
- `refactor`: Code refactoring
- `perf`: Performance improvements
- `test`: Adding or updating tests
- `build`: Build system or dependencies
- `ci`: CI/CD configuration changes
- `chore`: Maintenance tasks
- `revert`: Reverting previous commits

### Examples

```bash
feat(auth): implement OAuth2 integration with Google

- Add Google OAuth strategy
- Create OAuth callback endpoints
- Update user model for OAuth profiles

Closes #123

---

fix(payment): resolve Stripe webhook signature validation

The webhook signature was failing due to incorrect parsing
of the raw request body. Fixed by using raw body parser
for webhook endpoints.

Fixes #456

---

chore(deps): update backend dependencies

- Update Express to v4.18.2
- Update TypeScript to v5.3.3
- Update Jest to v30.0.5
```

### Commit Hooks

Pre-commit hooks are configured via Husky:

```bash
# Automatically runs on commit:
- Linting (ESLint)
- Formatting (Prettier)
- Type checking (TypeScript)
- Commit message validation
```

## Pull Request Process

### Creating a Pull Request

1. **Update your branch:**
   ```bash
   git checkout develop
   git pull origin develop
   git checkout feature/your-feature
   git rebase develop
   ```

2. **Run tests locally:**
   ```bash
   npm test
   npm run lint
   npm run build
   ```

3. **Push your branch:**
   ```bash
   git push origin feature/your-feature
   ```

4. **Create PR via GitHub/GitLab**

### PR Template

```markdown
## Description
Brief description of changes

## Type of Change
- [ ] Bug fix (non-breaking change)
- [ ] New feature (non-breaking change)
- [ ] Breaking change
- [ ] Documentation update

## Changes Made
- List key changes
- Include screenshots if UI changes

## Testing
- [ ] Unit tests pass
- [ ] Integration tests pass
- [ ] Manual testing completed
- [ ] Performance impact assessed

## Checklist
- [ ] Code follows style guidelines
- [ ] Self-review completed
- [ ] Comments added for complex code
- [ ] Documentation updated
- [ ] No console.logs or debug code
- [ ] Security implications considered

## Related Issues
Closes #123
Relates to #456

## Database Changes
- [ ] Migration created
- [ ] Rollback tested
- [ ] Performance impact analyzed

## Dependencies
- [ ] New dependencies justified
- [ ] Security audit performed
- [ ] License compatibility checked
```

### PR Size Guidelines

- **Small:** < 100 lines changed (preferred)
- **Medium:** 100-500 lines changed
- **Large:** > 500 lines changed (should be split)

## Code Review Standards

### Review Checklist

**Functionality:**
- [ ] Code accomplishes the intended goal
- [ ] Edge cases are handled
- [ ] Error handling is appropriate
- [ ] No regression in existing features

**Code Quality:**
- [ ] Code is readable and self-documenting
- [ ] DRY principle is followed
- [ ] SOLID principles are applied
- [ ] No code smells or anti-patterns

**Security:**
- [ ] Input validation is proper
- [ ] No sensitive data in logs
- [ ] Authentication/authorization correct
- [ ] SQL injection prevention
- [ ] XSS prevention

**Performance:**
- [ ] Database queries are optimized
- [ ] No N+1 query problems
- [ ] Caching used appropriately
- [ ] No memory leaks

**Testing:**
- [ ] Adequate test coverage (>80%)
- [ ] Tests are meaningful
- [ ] Edge cases tested
- [ ] Integration tests included

### Review Response Times

- **Critical/Hotfix:** Within 1 hour
- **High Priority:** Within 4 hours
- **Normal:** Within 24 hours
- **Low Priority:** Within 48 hours

## Release Process

### Version Numbering

We follow [Semantic Versioning](https://semver.org/):

```
MAJOR.MINOR.PATCH

1.0.0 → Initial release
1.1.0 → New feature (backwards compatible)
1.1.1 → Bug fix
2.0.0 → Breaking change
```

### Release Workflow

1. **Create release branch:**
   ```bash
   git checkout -b release/v1.2.0 develop
   ```

2. **Update version numbers:**
   ```bash
   npm version minor
   ```

3. **Update CHANGELOG:**
   ```bash
   npm run changelog
   ```

4. **Final testing:**
   ```bash
   npm run test:all
   npm run test:e2e
   ```

5. **Merge to main:**
   ```bash
   git checkout main
   git merge --no-ff release/v1.2.0
   git tag -a v1.2.0 -m "Release version 1.2.0"
   ```

6. **Back-merge to develop:**
   ```bash
   git checkout develop
   git merge --no-ff main
   ```

7. **Deploy to production**

8. **Create GitHub release**

### Release Notes Template

```markdown
## Version X.Y.Z - YYYY-MM-DD

### 🎉 New Features
- Feature description (#PR)

### 🐛 Bug Fixes
- Bug fix description (#PR)

### 🔧 Improvements
- Improvement description (#PR)

### 📚 Documentation
- Doc update description (#PR)

### 🔒 Security
- Security fix description (#PR)

### ⚠️ Breaking Changes
- Breaking change description
- Migration guide

### 👥 Contributors
- @username1
- @username2
```

## Emergency Procedures

### Hotfix Process

1. **Create hotfix from main:**
   ```bash
   git checkout -b hotfix/critical-fix main
   ```

2. **Fix the issue**

3. **Test thoroughly:**
   ```bash
   npm run test
   npm run test:smoke
   ```

4. **Merge to main:**
   ```bash
   git checkout main
   git merge --no-ff hotfix/critical-fix
   git tag -a v1.2.1 -m "Hotfix: description"
   ```

5. **Deploy immediately**

6. **Back-merge to develop:**
   ```bash
   git checkout develop
   git merge --no-ff main
   ```

### Rollback Procedure

```bash
# Identify last stable version
git log --oneline -10

# Create rollback branch
git checkout -b rollback/v1.2.0 <commit-hash>

# Force push to main (requires admin)
git push --force-with-lease origin rollback/v1.2.0:main

# Tag the rollback
git tag -a v1.2.0-rollback -m "Emergency rollback to v1.2.0"
```

### Incident Response

1. **Assess severity** (P1-P4)
2. **Create incident channel** (#incident-YYYY-MM-DD)
3. **Assign roles:**
   - Incident Commander
   - Technical Lead
   - Communications Lead
4. **Fix or rollback**
5. **Post-mortem** within 48 hours

## Git Commands Reference

### Daily Workflow

```bash
# Start new feature
git checkout develop
git pull origin develop
git checkout -b feature/new-feature

# Save work in progress
git add .
git commit -m "wip: description"

# Update feature branch
git checkout develop
git pull origin develop
git checkout feature/new-feature
git rebase develop

# Squash commits before PR
git rebase -i HEAD~3

# Stash changes
git stash save "work in progress"
git stash pop
```

### Useful Aliases

Add to `.gitconfig`:

```ini
[alias]
    co = checkout
    br = branch
    ci = commit
    st = status
    unstage = reset HEAD --
    last = log -1 HEAD
    visual = !gitk
    lg = log --graph --pretty=format:'%Cred%h%Creset -%C(yellow)%d%Creset %s %Cgreen(%cr) %C(bold blue)<%an>%Creset'
    undo = reset --soft HEAD~1
    amend = commit --amend --no-edit
    refresh = !git fetch --all && git pull
```

## Team Conventions

### Working Hours & Availability
- Core hours: 10 AM - 4 PM (team timezone)
- Async communication preferred
- Response time expectations in Slack

### Communication Channels
- **#dev-general** - General development discussion
- **#dev-backend** - Backend specific
- **#dev-frontend** - Frontend specific
- **#dev-prs** - PR notifications
- **#dev-deploys** - Deployment notifications
- **#incidents** - Production issues

### Documentation Requirements
- Update README for new features
- Document API changes in OpenAPI spec
- Update CHANGELOG.md
- Comment complex business logic
- Update architecture diagrams

### Definition of Done
- [ ] Code complete and reviewed
- [ ] Tests written and passing
- [ ] Documentation updated
- [ ] Security review if needed
- [ ] Performance tested
- [ ] Deployed to staging
- [ ] Product owner approval
- [ ] Monitoring/alerts configured

## Resources

- [Conventional Commits](https://www.conventionalcommits.org/)
- [Semantic Versioning](https://semver.org/)
- [Git Flow](https://nvie.com/posts/a-successful-git-branching-model/)
- [GitHub Flow](https://guides.github.com/introduction/flow/)
- [Atlassian Git Tutorials](https://www.atlassian.com/git/tutorials)