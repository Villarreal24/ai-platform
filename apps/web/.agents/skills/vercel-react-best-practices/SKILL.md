---
name: vercel-react-best-practices
description: "Trigger: react best practices, vercel react, waterfall, Promise.all, React.cache, derived state, bundle size, dynamic import, re-render. Apply Vercel React 19 & Next.js 16 performance and reliability standards to apps/web."
license: Apache-2.0
metadata:
  author: "ai-platform"
  version: "1.0"
---

## Activation Contract

Load whenever authoring, refactoring, or reviewing React 19 and Next.js 16 components, layouts, Route Handlers, or data-fetching services under `apps/web/`.

## Hard Rules

1. **Eliminate Async Waterfalls (Critical — P3/P4):**
   - Independent promises in React Server Components, Route Handlers, or service layers must execute concurrently via `Promise.all([...])`.
   - Sequential `await a(); await b();` is only permitted when `b` depends on the resolved output of `a`.
2. **Server Request Deduplication & Explicit Caching (High — P4):**
   - Wrap shared server-side read helpers invoked across layouts and pages in `React.cache()` or Next.js `'use cache'` with explicit `cacheTag` / `cacheLife`.
   - Never cache tenant-scoped or user-session-scoped responses in shared public caches.
3. **No Derived State in `useEffect` (High — P2/P4):**
   - Never synchronize props or existing state into another `useState` hook via `useEffect`.
   - Compute derived values inline during render (use `useMemo` only when computation is measurably expensive).
4. **Bundle Hygiene & Dynamic Imports (High — P4):**
   - Avoid barrel file re-exports (`index.ts` re-exporting heavy modules). Import directly from the leaf module path.
   - Use `next/dynamic` for heavy client-only modals, charts, or below-the-fold interactive widgets.
5. **Interaction Logic in Event Handlers or Action Transitions (Medium — P4):**
   - Trigger mutations inside explicit event handlers or React 19 `useActionState` / `useOptimistic` / `useTransition` flows—never inside passive `useEffect` watchers.

## Incorrect vs. Correct Patterns

### 1. Async Waterfalls
```ts
// INCORRECT: Sequential waterfall blocks rendering for sum(latency)
const workspace = await getWorkspace(workspaceId);
const catalog = await getServiceCatalog(workspaceId);

// CORRECT: Parallel execution bounded by max(latency)
const [workspace, catalog] = await Promise.all([
  getWorkspace(workspaceId),
  getServiceCatalog(workspaceId),
]);
```

### 2. Derived State
```tsx
// INCORRECT: Extra render pass and stale state risk
const [filtered, setFiltered] = useState<ServiceItem[]>([]);
useEffect(() => {
  setFiltered(items.filter((item) => item.isActive));
}, [items]);

// CORRECT: Derived inline during render
const filtered = items.filter((item) => item.isActive);
```
