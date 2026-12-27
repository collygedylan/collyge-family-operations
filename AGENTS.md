# Collyge Family Operations

## Permanent status rule for every Codex turn

In every future chat, end each turn with one status report. Put the entire release summary in a single fenced ```text block of at most 20 lines. Use only plain ASCII key-value lines with aligned equals signs. Include Version, Commit, AST Lock, Smoke Gate, Files Edited, Pages HTTP, Drive and Working Tree. Report both gate timings in ms and the live version.json version and HTTP status. Mark unavailable or unverified results explicitly. Never use HTML, Markdown tables, local paths, file URLs or release details outside the block.

## Credit-Saver Lock for all future prompts

- Read only this file and the current prompt's ALLOWED FILES WHITELIST. Edit only files on that whitelist.
- Before EVERY commit, run `node scripts/bump-version.mjs` once before both gates and committing. Include `version.json`, `sw.js`, and `src/core/version-check.js` in future release whitelists and stage their matching Chicago `MM.DD.YY.xx` stamps with the changes.
- Stay in `collygedylan/collyge-family-operations`. Never use another project's scripts, credentials, folders, data, or backend. Keep all code free of Supabase and Greenleaf references.
- Preserve the deployed `DEFAULT_SHEETS_WEBAPP_URL` in `src/core/env-config.js` and all existing files in `apps-script/cfo-sheets-db/`. Never replace a deployed `/exec` URL with a placeholder. In Prompt 2, leave the entire directory and URL unchanged.
- Keep secrets out of Git, logs, and chat. Never stage `.env*`, `.clasp.json` at any depth, or a real passcode or verifier. Check ignored paths, working changes, and the staged diff before committing. Stage explicit paths only.
- Keep first-party files under 400 physical lines, functions under 60 physical lines, and callback or control nesting at most three levels. Extract focused helpers. No duplicate state owners, inline database calls in UI handlers, dead code, debug output, or suppressed errors.
- Do not run Docker Chromium for Prompts 0–7. Use only the AST lock (`node scripts/fast-regression-lock.mjs`, under 2.0 seconds) and all-module smoke (`node scripts/all-module-smoke-gate.mjs`, under 4.0 seconds) as gates. Report missing gates as unavailable. Never bypass hooks, reset baselines automatically, or force-push.
- Record measured release gate timings in the commit body as numeric Git trailers `AST-ms: <number>` and `Smoke-ms: <number>` for `node scripts/copy-release-status.mjs --clip`. Never invent timings.
