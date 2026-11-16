---
name: tailwind-v4-design-system
description: "Trigger: tailwind, tailwind v4, design tokens, surface, radix, clsx, tailwind-merge, css variables, theme tokens, ui component, accessibility. Enforce Tailwind CSS v4 @theme inline tokens and Radix UI conventions in apps/web."
license: Apache-2.0
metadata:
  author: "ai-platform"
  version: "1.0"
---

## Activation Contract

Load whenever authoring, styling, or reviewing UI components, layouts, or pages under `apps/web/src/components/` and `apps/web/src/app/`.

## Hard Rules

1. **Tailwind CSS v4 `@theme inline` Tokens Only (P4):**
   - All colors and surfaces must reference the design tokens defined in `apps/web/src/app/globals.css`:
     - Surfaces & borders: `bg-surface-base`, `bg-surface-raised`, `bg-surface-overlay`, `border-surface-border`, `border-surface-borderSubtle`
     - Typography: `text-text-primary`, `text-text-secondary`, `text-text-muted`, `font-display`, `font-body`
     - Brand & status: `brand-50`..`brand-950`, `success-*`, `warning-*`, `error-*`
     - Semantic aliases: `bg-background`, `text-foreground`, `bg-card`, `text-card-foreground`, `bg-popover`, `bg-primary`, `bg-muted`, `text-muted-foreground`, `bg-accent`, `bg-destructive`, `border-border`, `ring-ring`
   - Never hardcode raw hex codes (`#xxxxxx`), arbitrary RGB/HSL literals, or inline color styles (`style={{ color: '#...' }}`) in component files when a token exists.
2. **Deterministic Class Composition (P2/P4):**
   - Compose conditional utility classes using `clsx` and/or `tailwind-merge` (`cn(...)`), matching the pattern in `src/components/ui/dropdown-menu.tsx`.
3. **Radix UI & Accessible Primitives (P4/P5):**
   - Interactive UI primitives under `src/components/ui/` must wrap `@radix-ui/*` primitives or semantic HTML elements (`<button type="button">`, `<dialog>`, `<label>`) with complete keyboard navigation, focus rings, and `aria-*` attributes (`aria-label`, `aria-expanded`, `aria-invalid`, `aria-describedby`).
4. **Presentational Purity (P4):**
   - Components in `src/components/ui/` and `src/components/layout/` are strictly presentational: they receive data and callbacks via props and never perform data fetching or import domain services.
