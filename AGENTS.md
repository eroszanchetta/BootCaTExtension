# BootCaT Extension

## Keep investigation focused

- Start with a specific selector, label, symbol, or failing test. Use `rg` in the likely source and test directories, then read the relevant line ranges. Expand the search when the evidence points to another module.
- Exclude bundled dependencies, generated builds, and lockfiles from routine searches. In particular, skip `src/vendor/`, `node_modules/`, and `dist/` unless the task concerns them.
- Cap search matches and line lengths. Keep command output small by reading selected excerpts or failure summaries. For noisy checks, capture the full log locally and bring only the relevant failures into the chat.

## Match verification to the change

- Run the smallest local check that exercises the affected behavior. For documentation-only changes, review the edited text and diff.
- Let the existing PR workflow run the full suite, including cross-browser checks. Avoid duplicating the full suite locally unless it helps reproduce a CI failure, CI is unavailable, or the user requests it.
- When delivering a PR, verify CI on the latest commit before calling it ready. Investigate failures using the relevant job output and targeted checks.
