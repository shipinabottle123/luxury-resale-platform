# Git Quick Reference Card

## 🚀 Daily Commands

### Start New Work
```bash
git checkout develop
git pull origin develop
git checkout -b feature/JIRA-123-description
```

### Save Your Work
```bash
git add .
git commit -m "feat(scope): description"
git push origin feature/your-branch
```

### Update Your Branch
```bash
git checkout develop
git pull origin develop
git checkout feature/your-branch
git rebase develop
```

## 📝 Commit Types

| Type | When to Use | Example |
|------|------------|---------|
| `feat` | New feature | `feat(auth): add OAuth login` |
| `fix` | Bug fix | `fix(payment): resolve checkout error` |
| `docs` | Documentation | `docs(api): update endpoint docs` |
| `style` | Formatting | `style(auth): fix indentation` |
| `refactor` | Code restructure | `refactor(user): simplify validation` |
| `test` | Add tests | `test(auth): add login tests` |
| `chore` | Maintenance | `chore(deps): update packages` |

## 🌿 Branch Names

```
feature/JIRA-123-short-description
bugfix/JIRA-456-fix-description
hotfix/JIRA-789-critical-fix
release/v1.2.0
```

## 🔄 PR Checklist

Before creating PR:
- [ ] Tests pass: `npm test`
- [ ] Linting clean: `npm run lint`
- [ ] Build succeeds: `npm run build`
- [ ] Branch updated with develop
- [ ] Commits are clean and logical

## 🚨 Emergency Commands

### Undo Last Commit (keep changes)
```bash
git reset --soft HEAD~1
```

### Discard All Local Changes
```bash
git reset --hard HEAD
```

### Fix Last Commit Message
```bash
git commit --amend
```

### Stash Work Temporarily
```bash
git stash
git stash pop
```

## 🎯 Common Scenarios

### Squash Commits Before PR
```bash
git rebase -i HEAD~3
# Mark commits as 'squash' except first
```

### Cherry-pick Specific Commit
```bash
git cherry-pick <commit-hash>
```

### See Branch Differences
```bash
git diff develop..feature/your-branch
```

### Clean Merged Branches
```bash
git branch --merged | grep -v "\*\|main\|develop" | xargs -n 1 git branch -d
```

## 📊 Status Checks

### See What Changed
```bash
git status
git diff
git log --oneline -10
```

### View Remote Branches
```bash
git branch -r
git fetch --all
```

### Check Who Changed What
```bash
git blame path/to/file
git log -p path/to/file
```

## 💡 Pro Tips

1. **Always pull before push**
2. **Commit early and often**
3. **Write meaningful commit messages**
4. **Keep PRs small and focused**
5. **Test before pushing**
6. **Never force push to main/develop**
7. **Use `git stash` to save WIP**
8. **Rebase feature branches, merge to main**

## 🆘 Get Help

- Team Slack: #dev-help
- Git docs: `git help <command>`
- Team wiki: /docs/GIT_WORKFLOW.md