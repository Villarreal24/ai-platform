---
name: python-3-14-modern
description: "Trigger: python 3.14, t-string, template string, deferred annotation, free-threading, jit. Apply Python 3.14 modern features in apps/api."
license: Apache-2.0
metadata:
  author: "Villarreal24"
  version: "1.0"
---

## Activation Contract

Use this skill when writing Python code in `apps/api/` and the task can benefit from Python 3.14 features that are not in earlier versions.

Activate when the task is one of:
- Building or sanitizing strings that combine user input with templates (e.g., SQL fragments, log lines, prompts)
- Working with type annotations and want to use the new deferred evaluation semantics
- Considering free-threaded or JIT behavior for performance work
- Onboarding a contributor to the Python 3.14 floor

## Hard Rules

- **The floor is Python 3.14.** Do not write code that requires an earlier version. If you find yourself avoiding a 3.14 feature because "it might not be available", reconsider.
- **Use t-strings (PEP 750) for any user-input-into-template pattern** that today uses f-strings with manual escaping. t-strings return a `Template` object you can sanitize before rendering. They are NOT a drop-in replacement; the call site changes.
- **Do not use `from __future__ import annotations` to defer annotation evaluation** in 3.14. The default behavior already evaluates annotations at the appropriate time. The future import is noise.
- **No silent dependency on free-threading or JIT.** These are opt-in or runtime-dependent. If your code path depends on them, document it explicitly in the docstring and gate with `sys.flags.gil` or equivalent.
- **Match the style of the rest of the BE.** If the existing code uses a 3.14 feature for a similar problem, mirror that pattern instead of inventing a new one.

## Decision Gates

| Need | Action |
|------|--------|
| Build a SQL or shell command from user input | Use a t-string. The `Template` lets you validate the structure before `.render(...)`. |
| Build a log line with structured fields | Use a t-string if you plan to log via a structured logger. Otherwise a formatted `extra={...}` dict on the log call is fine. |
| Type annotate with a forward reference to a class defined later | Default behavior in 3.14 already handles this. If you hit a real forward-reference edge case, use `typing.TYPE_CHECKING` or `t-string`-like deferred evaluation. |
| Performance-critical loop with no I/O | Consider whether free-threading helps. If yes, document the assumption and the runtime requirement in the docstring. |
| Hot path math | If the workload is numeric, the JIT may help. Measure first, gate behind a feature flag. |
| Want to know which 3.14 features are in use | `python -c "import sys; print(sys.version)"` from the workspace venv; review imports for `string.templatelib`, `annotationlib`, etc. |

## Execution Steps

1. Confirm the running Python is 3.14.x: `uv run python -V` from `apps/api` (or the root).
2. If the task involves user input + a template (SQL, shell, log line, prompt), reach for a t-string first. Validate the structure before rendering.
3. For type annotations, use the standard `def foo(x: SomeType) -> SomeReturn:` form. Do not add `from __future__ import annotations` unless you are intentionally targeting an older runtime.
4. If the task is performance-sensitive, measure first. Free-threading and JIT are not magic; they reward workloads that already lack Python-level bottlenecks.
5. Document any 3.14-only behavior in the docstring of the function that uses it. Future readers will thank you.
6. Run the existing tests to confirm nothing else regressed.

## Output Contract

Return:
- The 3.14 feature(s) used.
- The rationale (why this feature, not the pre-3.14 alternative).
- The output of `python -V` confirming the runtime.
- Any docstring or README note added to flag the 3.14-only behavior.

## References

- `apps/api/.python-version` — pins the floor.
- `pyproject.toml` at the monorepo root — `requires-python = ">=3.14"`.
- Python 3.14 release notes (PEP 750 for t-strings is the highest-impact addition for this skill).
