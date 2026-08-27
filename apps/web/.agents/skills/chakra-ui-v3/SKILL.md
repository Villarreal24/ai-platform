---
name: chakra-ui-v3
description: "Trigger: chakra, chakra-ui v3, theme tokens, system, defineConfig, recipe, ui component. Apply Chakra UI v3 conventions to apps/web."
license: Apache-2.0
metadata:
  author: "Villarreal24"
  version: "1.0"
---

## Activation Contract

Use this skill when working on the FE app (`apps/web/`) and the task touches styling, theming, layout primitives, or any component that imports from `@chakra-ui/react`.

Activate when the task is one of:
- Adding a new component that uses Chakra primitives (`Box`, `Flex`, `Stack`, `Button`, etc.)
- Theming: adding tokens, customizing colors, changing typography, or defining recipes
- Migrating a v2 pattern to v3
- Debugging style-related issues (CSS variable resolution, theme not applying)

## Hard Rules

- **Chakra v3 is NOT v2.** Many v2 APIs (e.g., `extendTheme`, `useTheme`, `theme.colors.blue.500`) are removed or replaced. The new primitive is the `system` from `@/theme`. Use `createSystem(defineConfig({...}))`.
- **Use theme tokens, not raw values.** No inline `style={{ color: "#3b82f6" }}`. Reach for the closest semantic token first; if none fits, propose adding a token to `@/theme` instead of bypassing.
- **Components in `src/components/ui/` and `src/components/layout/` are presentational only** (per AGENTS.md Pillar 4). They receive props, render JSX, and have no data fetching, no business logic, no `useEffect` for data.
- **Data and mutations live in `src/shared/services/` or Route Handlers.** A component that needs to fetch data composes a container that calls a service.
- **No "use client" on the whole tree to make a single Chakra primitive work.** Either find the right v3 import or wrap just the leaf that needs interactivity.

## Decision Gates

| Need | Action |
|------|--------|
| Use a Chakra primitive in a server component | Import from `@chakra-ui/react`; most v3 primitives are RSC-safe. If unsure, check the component's docs. |
| Add a new theme token | Edit `apps/web/src/theme/`, document the semantic intent, and add a usage example in a small `Box` in a comment if non-obvious. |
| Override a Chakra recipe locally | Use the v3 recipe pattern (e.g., `Button({ variant: "solid" })` or the system overrides). Avoid global style overrides. |
| Need a non-trivial layout (responsive grid, sticky header) | Prefer Chakra primitives over raw CSS. If the primitive does not cover it, add a custom component under `src/components/ui/` with a clear prop API. |
| The design system does not have a token you need | Add the token to `@/theme` rather than hardcoding a color/spacing value. The token is the single source of truth. |
| Migrate a v2 component | Read the v3 migration guide in `node_modules/@chakra-ui/react/dist/docs/` before porting. Do not guess. |

## Execution Steps

1. Identify the v3 primitive or recipe the task needs. If the answer is not obvious, search `node_modules/@chakra-ui/react/dist/docs/` before falling back to "use client" hacks.
2. For a new component, scaffold it under `src/components/ui/<Name>.tsx` with a clear, minimal prop API. Keep it presentational.
3. If the component needs state or side effects, wrap it in a container under `src/components/` (not `ui/`) that calls a service and passes plain props down.
4. For theme changes, edit the system config in `src/theme/`, keep tokens semantic, and update the README or comment if a token's intent is not self-evident.
5. If you add a new dependency on Chakra subpath imports, verify it exists in the installed v3 version (no v2 fallbacks).
6. Run `bun run lint` and `bun run test` to catch type errors and visual regressions in tests.

## Output Contract

Return:
- The Chakra v3 primitives or recipes used.
- Whether any new theme tokens were added (and where).
- Whether the component is presentational (`ui/`) or container (`components/`).
- Lint and test commands run.

## References

- `apps/web/src/theme/` — the system config.
- `apps/web/src/components/ui/` — presentational primitives.
- `apps/web/AGENTS.md` Pillar 4 — the architecture rule for presentational vs container components.
- `node_modules/@chakra-ui/react/dist/docs/` — v3 docs (read on demand).
