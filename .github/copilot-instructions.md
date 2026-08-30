# GitHub Copilot instructions for ai-platform
# Canonical 4R rules live at /AGENTS.md at the repo root.
# This file exists so Copilot's instructions feature picks up the rules.

Refer to `/AGENTS.md` at the repo root for the canonical 4R code review framework (5 GGA pillars + commit hygiene). App-specific overrides live in `apps/web/AGENTS.md` (TypeScript/Next.js) and `apps/api/AGENTS.md` (Python/FastAPI).

When generating code or reviewing changes:
- Apply the 5 pillars: Risk, Readability, Resilience, Architecture, Reliability.
- Use the stack-specific rules from the appropriate `apps/<app>/AGENTS.md`.
- Commit messages must follow Conventional Commits. No AI attribution.
