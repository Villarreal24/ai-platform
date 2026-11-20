---
name: tailwind-shadcn-ui
description: "Trigger: Tailwind, shadcn/ui, Radix, theme tokens, UI component, layout. Apply the apps/web UI system and architecture."
license: Apache-2.0
metadata:
  author: "Villarreal24"
  version: "1.0"
---

## Activation Contract

Use this skill for `apps/web/` styling, theming, layout, or presentational UI components.

## Hard Rules

- Reuse `src/components/ui/` components before introducing new primitives. Use shadcn/ui and Radix primitives where appropriate; check installed APIs rather than guessing.
- Style with Tailwind CSS v4 and semantic CSS variables in `src/app/globals.css`. Prefer existing tokens to raw colors; propose a semantic token when none fits.
- Keep `src/components/ui/` and `src/components/layout/` presentational: props-driven, without data fetching or business logic. Put orchestration and mutations in containers, services, or Route Handlers.
- Default to Server Components; isolate browser hooks, event handlers, and interactive primitives behind the smallest necessary `"use client"` boundary.
- Preserve accessible semantics, keyboard interaction, focus visibility, and responsive layouts.

## Decision Gates

| Need | Action |
|------|--------|
| Existing UI primitive fits | Reuse it and its prop API. |
| New presentational primitive | Compose existing shared components or appropriate installed Radix primitives under `src/components/ui/`. |
| Responsive layout | Use Tailwind utilities and existing semantic tokens. |
| Missing semantic token | Define its intent in `src/app/globals.css` rather than hardcoding a color. |
| State or data | Compose a container outside `ui/` and pass props to the presentation component. |

## Execution Steps

1. Inspect existing UI components and `src/app/globals.css` for patterns and tokens.
2. Choose the smallest server/client boundary and an accessible component API.
3. Implement the presentational component and compose it with a container if needed.
4. For token changes, preserve semantic intent and explain non-obvious usage.
5. Run relevant lint and tests; visually verify when appropriate.

## Output Contract

Return the shared components and primitives used, semantic token changes, server/client and presentational/container boundaries, and verification results.

## References

- `apps/web/src/app/globals.css` — semantic CSS variables and Tailwind theme.
- `apps/web/src/components/ui/` — shared presentational primitives.
- `apps/web/AGENTS.md` — architecture and testing rules.
