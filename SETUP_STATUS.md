# Collyge Family Operations setup

## Household Banking & Bills Vault · 12.26.26.05

**2026-12-26 · Apps Script version 3** deployed in place at the existing `/exec` URL. Health returned HTTP 200 and `ready: true`. Each member's standard bootstrap returned 11 family tabs and zero household tabs. After rollout, `household_status` returned `unauthorized` for Jeff, Karen, Boston and the Boston alias, and `vault_locked` for Dylan and Clarissa without a PIN. Private tab creation, PIN rotation and bank imports were tested with synthetic data only.

The existing web app serves both APIs. This release adds the backend and client service. No PIN, bank connection, account rows or trigger is provisioned by deployment.

1. As the deployment owner, open the [Apps Script editor](https://script.google.com/d/10N5fFnQYDejzEJQ_jfniqyIOJQImijM6hLuk2cgCi8Mx8Czu9gwFgQIy/edit), select `doGet` and click **Run**. With no event it checks health. Review and approve the one-time **Connect to an external service** permission for [UrlFetchApp](https://developers.google.com/apps-script/reference/url-fetch/url-fetch-app) if prompted. The new scope is `https://www.googleapis.com/auth/script.external_request`. A public health check alone cannot verify this grant.
2. Keep the script, parent folder and database owner-only. [Hidden or protected tabs cannot provide read privacy](https://support.google.com/docs/answer/1218656). The vault refuses sheet access when it detects sharing. Sharing the file later would expose existing rows directly in Drive.
3. The family passcode is shared, so usernames alone cannot identify people. Give a distinct, random vault PIN only to Dylan and Clarissa. In **Project Settings → Script Properties**, set `CFO_HOUSEHOLD_VAULT_PIN_HASH` privately to `sha256:` followed by the Base64 SHA-256 digest of the PIN's UTF-8 bytes, without a newline. Use 8–32 digits. Compute it locally, keeping the PIN and digest out of logs, source and chat. Only the owner can provision or recover this property. Missing configuration locks every vault action.
4. Use `householdRequest(action, payload)` while signed in as `dylan_collyge` or `clarissa_collyge` at the default endpoint. Supply `vaultPin` to `household_status` to unlock and read `connected`. The client keeps the confirmed PIN in session storage and clears it on sign-out. A wrong PIN starts a 30-second cooldown. `household_set_pin` requires the current PIN and `newVaultPin`.
5. `household_bootstrap` creates and returns only the five household tabs. Use `household_upsert` with `tab` and `row`, or `household_batch_upsert` with `tab` and up to 200 `rows`. Each tab uses its first column as its string key. Configure three USD accounts in `Household_Accounts` with stable `account_id` values and distinct four-digit `last4` strings. Enter a joint account once.
6. Link the intended accounts in one [SimpleFIN Bridge](https://bridge.simplefin.org/simplefin/create) connection. Send its single-use `setupToken` to `household_connect_simplefin`. Only Script Properties stores the access URL under `CFO_SIMPLEFIN_ACCESS_URL`. Reconnecting replaces it. Revoke unused access in Bridge.
7. `household_sync_banks` reads balances and the last 30 days of posted transactions, at most once per hour including failed attempts. It picks a stable feed per suffix and saves its ID so duplicate joint feeds count once. Set `simplefin_account_id` explicitly for missing or ambiguous suffixes. Verify the three mappings before relying on balances. Imports preserve prior bill matches and envelope assignments.
8. After a successful manual sync, the owner may add one time-driven **Hours timer → Every 6 hours** trigger for `scheduledHouseholdBankSync`. It uses the saved connection under the script lock. Remove the trigger to stop scheduled reads. No bank payment or transfer commands are implemented.

## Earlier deployment

**2026-12-26 15:16 UTC** — The existing Apps Script web app was redeployed in place at version 2. The deployment ID and `/exec` URL are unchanged. Health returned `ready: true` and authenticated bootstrap returned the Sheets snapshot. Drive uploads were not tested during rotation.

| Resource | Result |
| --- | --- |
| Standalone Apps Script | `10N5fFnQYDejzEJQ_jfniqyIOJQImijM6hLuk2cgCi8Mx8Czu9gwFgQIy` |
| Web app | [Version 2](https://script.google.com/macros/s/AKfycbytCrJFmu1EinG5IFz_XQ5meqBDJuHkZ8n-aQwr1ThtcVpkMt3bpACGjP-uyuOP0aZ9/exec) matches the deployment listed by clasp v3.3.0. The public health check returned HTTP 200. |
| GitHub Pages | GitHub confirmed the [site](https://collygedylan.github.io/collyge-family-operations/) uses GitHub Actions (`build_type=workflow`). [Release 6f002ec](https://github.com/collygedylan/collyge-family-operations/actions/runs/51963155491) published successfully. |

## Family passcode rotation

- The authenticated `rotate_passcode` POST returned `ok: true` and `rotated: true`. The new credential passed `bootstrap` as `dylan_collyge`. The previous one returned HTTP 200 with `ok: false` and `error: unauthorized`.
- Script Property `CFO_FAMILY_PASSCODE` stores `sha256:` followed by the Base64-encoded SHA-256 digest of the UTF-8 passcode. The matching plaintext is kept in the ignored local `.env.local` file.
- For another rotation, stage the intended digest privately in Apps Script at `INITIAL_PASSCODE_PLACEHOLDER` and update the same deployment. Send the current credential and `newPasscode` in the authenticated POST body. The shared login permits only the staged replacement. Keep both passcodes and digests out of Git.

## Owner setup recovery

Use these steps only if setup needs to be restored. The live deployment was ready at the check above.

1. Open [the new script editor](https://script.google.com/d/10N5fFnQYDejzEJQ_jfniqyIOJQImijM6hLuk2cgCi8Mx8Czu9gwFgQIy/edit) with the account that created this project.
2. If the **Authorization required** dialog is closed, select `bootstrapCollygeFamilySheetsAndDrive` and click **Run**. Choose **Review permissions** and review the Drive and Sheets access requested for **Collyge Family Operations Sheets DB**. After approval, run the function again if execution did not resume. Wait for **Execution completed**. This creates the private root, six parent folders, 16 child folders, and 11 tabs. Only `02_Customer_Assembly_Manuals_PDF` gets link viewing.
3. Check [health](https://script.google.com/macros/s/AKfycbytCrJFmu1EinG5IFz_XQ5meqBDJuHkZ8n-aQwr1ThtcVpkMt3bpACGjP-uyuOP0aZ9/exec?action=health). Expect `{"ok":true,"ready":true}`. If access stays blocked, check **Deploy → Manage deployments** for the existing web app. Confirm it runs as the owner and allows anyone, including anonymous visitors. Check Workspace sharing restrictions if that option is unavailable.
4. To recover the private resource links on the provisioning computer, run this PowerShell block from the repository root. It runs setup with the active credential and saves the returned links locally when both are absent. Keep the local file private.

```powershell
@'
import { appendFileSync } from 'node:fs';
import { DEFAULT_SHEETS_WEBAPP_URL as url } from './src/core/env-config.js';
const { CFO_WEBAPP_URL, CFO_FAMILY_PASSCODE } = process.env;
if (!CFO_FAMILY_PASSCODE || url !== CFO_WEBAPP_URL) throw Error('Check local configuration');
const response = await fetch(url, {
  method: 'POST',
  headers: { 'Content-Type': 'text/plain;charset=utf-8' },
  body: JSON.stringify({
    action: 'bootstrap_setup',
    username: 'dylan_collyge',
    passcode: CFO_FAMILY_PASSCODE
  })
});
if (!response.ok) throw Error('Setup HTTP ' + response.status);
const result = await response.json();
if (!result.ok || !result.sheetUrl || !result.folderUrl) throw Error(result.error || 'Incomplete setup');
if (!process.env.CFO_SHEET_URL && !process.env.CFO_FOLDER_URL) {
  appendFileSync('.env.local', 'CFO_SHEET_URL=' + result.sheetUrl + '\nCFO_FOLDER_URL=' + result.folderUrl + '\n');
}
console.log('Drive & Sheet Bootstrapped: YES');
'@ | node --env-file=.env.local --input-type=module
```

## API conventions

- Send JSON as `text/plain;charset=utf-8`. Include `action`, `username`, and `passcode` in each POST. `bootstrap` returns only the 11 family tabs for every member. `seed_if_empty` restores empty default seed tables or accepts `tab` and `rows`.
- `upsert_row` accepts `tab` and `row`. `batch_upsert` accepts `tab` and up to 200 `rows`. Use a string `id` or the settings `key`. Membership is fixed.
- `upload_photo` accepts a data `tab` and JPEG `base64`. The server chooses a private folder. The caller saves the returned `photo_url` on its row.
- Public GET `action=public_catalog` includes only published SKUs and their ID, name, description, and price. `action=public_manual&sku=ID` looks for `ID.pdf` in the manuals folder. Omit the SKU for the folder link.
