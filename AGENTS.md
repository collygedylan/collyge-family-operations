# Collyge Family Operations

## Permanent status rule for every Codex turn

In every future chat, end each turn with one status report. Put the entire release summary in a single fenced ```text block of at most 20 lines. Use only plain ASCII key-value lines with aligned equals signs. Include Version, Commit, AST Lock, Smoke Gate, Files Edited, Pages HTTP, Drive and Working Tree. Include Chromium Gate and report all three gate timings in ms and the live version.json version and HTTP status. Mark unavailable or unverified results explicitly. Never use HTML, Markdown tables, local paths, file URLs or release details outside the block.

## Credit-Saver Lock for all future prompts

- Read only this file and the current prompt's ALLOWED FILES WHITELIST. Edit only files on that whitelist.
- Complete each change as one autonomous live release. Only an explicit `--no-deploy` requests a local-only commit. Respect safety and access constraints, repair failed checks and resume the same release when possible. Never deploy a failing build.
- Limit stock photo sourcing to eight seconds per SKU including lookup and download. On failure keep the existing photo or fallback, list the SKU for manual follow-up and continue.
- Stay in `collygedylan/collyge-family-operations`. Never use another project's scripts, credentials, folders, data, or backend. Keep all code free of Supabase and Greenleaf references.
- Preserve the deployed `DEFAULT_SHEETS_WEBAPP_URL` in `src/core/env-config.js` and all existing files in `apps-script/cfo-sheets-db/`. Never replace a deployed `/exec` URL with a placeholder. In Prompt 2, leave the entire directory and URL unchanged.
- Keep secrets out of Git, logs, and chat. Never stage `.env*`, `.clasp.json` at any depth, or a real passcode or verifier. Check ignored paths, working changes, and the staged diff before committing. Stage explicit paths only.
- Keep first-party files under 400 physical lines, functions under 60 physical lines, and callback or control nesting at most three levels. Extract focused helpers. No duplicate state owners, inline database calls in UI handlers, dead code, debug output, or suppressed errors.
- After editing, run these steps in order. Stop on any failure and fix it before continuing.
  1. Run `node scripts/fast-regression-lock.mjs` in under 2.0 seconds.
  2. Run `npm run inventory:test` for strict TypeScript and every Node test.
  3. Run `node scripts/all-module-smoke-gate.mjs` in under 4.0 seconds.
  4. Run `node scripts/chromium-critical-path-gate.mjs` in native headless Chrome or Edge on Phone, Tablet and Laptop. Set CHROME_PATH when needed. Do not use Docker Chromium. Keep the persisted 63-SKU to 90-SKU upgrade and Sheets sync checks mandatory.
  5. Run `node scripts/bump-version.mjs` once per release. Include `version.json`, `sw.js`, and `src/core/version-check.js` in release whitelists. Check their matching Chicago `MM.DD.YY.xx` stamps. Repeat the gates on the stamped candidate before committing. Report unavailable gates explicitly. Never bypass hooks, reset baselines automatically or force-push.
  6. Check `git diff --name-only` and the staged diff. Commit the verified files on main. Push origin/main and deploy gh-pages together with `git push --atomic origin main:main main:gh-pages`. Confirm both remote hashes and the deployment workflow.
  7. Poll Pages until HTTP 200 serves the committed version.json and verify Drive/Sheets sync by reading back the relevant live rows. Report the observed count and any access gaps. A simulated response cannot establish a live count.
- Record measured release gate timings in the commit body as numeric Git trailers `AST-ms: <number>` and `Smoke-ms: <number>` for `node scripts/copy-release-status.mjs --clip`. Never invent timings.
