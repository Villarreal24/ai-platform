---
name: sdd-new
description: "Trigger: /sdd-new, sdd-new, sdd new. Start a new SDD change — runs exploration then creates a proposal."
license: MIT
metadata:
  author: gentleman-programming
  version: "2.6.0"
---

# SDD: /sdd-new

Start a new SDD change by coordinating exploration and proposal phases according to the Gentle AI SDD Orchestrator specification.

## Language Domain Contract

Generated technical artifacts default to English. Do not inherit the user's conversational language or the active persona's regional voice for SDD artifacts unless the user explicitly requests that artifact language or the project convention requires it.

If technical artifacts are explicitly requested in another language, use a neutral/professional register unless the user explicitly requests a different tone or regional variant.

Public/contextual comments follow the target context language by default. Explicit user language or tone overrides win; otherwise use a neutral/professional register unless the target context clearly calls for another tone or regional variant.

## SDD Init Guard (MANDATORY)

Before executing `/sdd-new`, check if `sdd-init` has already been completed for this project:
1. Check persistence:
   - In `engram`/`hybrid`: search `mem_search(query: "sdd-init/{project}", project: "{project}")`.
   - In `openspec`: check if `openspec/config.yaml` exists.
2. If `sdd-init` is missing, run the `sdd-init` phase first to detect stack, testing capabilities, and strict TDD mode before proceeding with this change.

## SDD Session Preflight (HARD GATE)

SDD Session Preflight must be resolved for this session. It must include:
1. **Execution mode**: `interactive` or `auto` (default: `auto`).
2. **Artifact store**: `openspec`, `engram`, or `both` (`hybrid`).
3. **Chained PR strategy**: `ask-on-risk`, `auto-chain`, `single-pr`, or `exception-ok`.
4. **Review budget**: maximum changed lines before approval (default: 400 or 800 lines).

If any preflight item is missing, ask the user to confirm before launching exploration or proposal in the same turn.

## Workflow

1. **Context Resolution**:
   - Working directory: run `git rev-parse --show-toplevel 2>/dev/null || pwd`.
   - Current project: basename of the detected working directory.
   - Change name: extract from the user's command argument (`/sdd-new <change-name>`) in kebab-case. If omitted, prompt the user for the change name.

2. **Phase 1 — Explore (`sdd-explore`)**:
   - Launch the `sdd-explore` subagent (via `invoke_subagent` or inline following `~/.gemini/antigravity-cli/skills/sdd-explore/SKILL.md`).
   - Investigate the codebase for this change: affected areas, constraints, risks, and design options.
   - In `openspec`/`hybrid` mode, write `openspec/changes/{change-name}/exploration.md`. In `engram` mode, save with topic key `sdd/{change-name}/explore`.
   - Present the exploration summary to the user.

3. **Phase 2 — Propose (`sdd-propose`)**:
   - In interactive mode, confirm exploration before proceeding. In auto mode, proceed directly.
   - Launch the `sdd-propose` subagent (via `invoke_subagent` or inline following `~/.gemini/antigravity-cli/skills/sdd-propose/SKILL.md`).
   - Create `proposal.md` under `openspec/changes/{change-name}/proposal.md` (or Engram `sdd/{change-name}/proposal`).
   - The proposal must define: Intent, Scope, Architecture / Approach, and Risks.

4. **Summary & Handoff**:
   - Present the proposal summary to the user.
   - Guide the user to the next logical phase: `/sdd-continue {change-name}` or `/sdd-spec {change-name}`.
