## Summary

<!-- 1-3 bullet points of what this PR does -->

-

## Linked Issue / Ticket

<!-- Optional for solo workflow: Closes #N, Fixes #N, Resolves #N, or external Notion ticket link -->

N/A (or link Notion ticket)

## Type of Change

<!-- Check exactly ONE and the matching label is added automatically -->

- [ ] Bug fix (`type:bug`)
- [ ] New feature (`type:feature`)
- [ ] Documentation only (`type:docs`)
- [ ] Code refactoring (`type:refactor`)
- [ ] Maintenance / tooling (`type:chore`)
- [ ] Breaking change (`type:breaking-change`)

## Changes

<!-- List the files that changed and a short summary of each -->

| File | Change |
| --- | --- |
| | |

## Test Plan

<!-- How was this tested? Commands run, scenarios covered -->

- [ ] Tests pass (`bun run test:web` and/or `make test-web`)
- [ ] Manually verified the affected functionality
- [ ] No regressions in existing tests

## 4R Review

<!-- Auto-filled by the 4r-review GitHub Actions workflow. Do not edit manually. -->

| Pillar | Verdict |
| --- | --- |
| P1 Risk & Security | _pending_ |
| P2 Readability | _pending_ |
| P3 Resilience | _pending_ |
| P4 Architecture | _pending_ |
| P5 Reliability | _pending_ |
| P6 Commit Hygiene | _pending_ |
| **Overall** | _pending_ |

- **Provider used**: `${{ vars.GGA_PROVIDER || 'codex' }}` (`gpt-6-luna`, override via repo Settings → Variables → `GGA_PROVIDER`)
- **Workflow run**: see the `4r-review` check at the bottom of this PR
- **Manual run**: `make review-4r` from the repo root, or `GGA_PROVIDER=codex git push`

## Deployment Notes

<!-- Anything ops needs to know: env vars, migrations, breaking changes -->

-

## Contributor Checklist

- [ ] Linked an issue or external ticket (optional)
- [ ] Added exactly one `type:*` label after opening the PR
- [ ] Conventional commit format
- [ ] No `Co-Authored-By` trailers
- [ ] Docs updated if behavior changed
- [ ] Skills/agents updated if the change affects AI-assisted workflows
- [ ] 4R review passed (see the table above)
