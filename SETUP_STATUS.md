# Collyge Family Operations setup

**Drive & Sheet Bootstrapped: UNVERIFIED** — The script editor showed **Authorization required** when the owner ran `bootstrapCollygeFamilySheetsAndDrive`. Google returned HTTP 403 for both the setup POST and anonymous health GET. No Sheet or folder URLs were returned. Script Properties have not been confirmed.

| Resource | Result |
| --- | --- |
| Standalone Apps Script | `10N5fFnQYDejzEJQ_jfniqyIOJQImijM6hLuk2cgCi8Mx8Czu9gwFgQIy` |
| Web app | [Version 1](https://script.google.com/macros/s/AKfycbytCrJFmu1EinG5IFz_XQ5meqBDJuHkZ8n-aQwr1ThtcVpkMt3bpACGjP-uyuOP0aZ9/exec) matches the deployment listed by clasp v3.3.0. Anonymous access remains unverified. |
| GitHub Pages | GitHub confirmed the [site](https://collygedylan.github.io/collyge-family-operations/) uses GitHub Actions (`build_type=workflow`). No published build was confirmed. |

## Complete owner setup

1. Open [the new script editor](https://script.google.com/d/10N5fFnQYDejzEJQ_jfniqyIOJQImijM6hLuk2cgCi8Mx8Czu9gwFgQIy/edit) with the account that created this project.
2. If the **Authorization required** dialog is closed, select `bootstrapCollygeFamilySheetsAndDrive` and click **Run**. Choose **Review permissions** and review the Drive and Sheets access requested for **Collyge Family Operations Sheets DB**. After approval, run the function again if execution did not resume. Wait for **Execution completed**. This creates the private root, six parent folders, 16 child folders, and 11 tabs. Only `02_Customer_Assembly_Manuals_PDF` gets link viewing.
3. Check [health](https://script.google.com/macros/s/AKfycbytCrJFmu1EinG5IFz_XQ5meqBDJuHkZ8n-aQwr1ThtcVpkMt3bpACGjP-uyuOP0aZ9/exec?action=health). Expect `{"ok":true,"ready":true}`. If access stays blocked, check **Deploy → Manage deployments** for the existing web app. Confirm it runs as the owner and allows anyone, including anonymous visitors. Check Workspace sharing restrictions if that option is unavailable.
4. From the repository root on the provisioning computer, run the PowerShell block below. The first verified POST stores the family passcode in Script Properties. The private deployment uses a SHA-256 verifier for this step. The Git copy contains only a placeholder. Keep `.env.local` private and preserve the current deployment until the passcode has been saved.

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

- Send JSON as `text/plain;charset=utf-8`. Include `action`, `username`, and `passcode` in each POST. `bootstrap` returns all tabs. `seed_if_empty` restores empty default seed tables or accepts `tab` and `rows`.
- `upsert_row` accepts `tab` and `row`. `batch_upsert` accepts `tab` and up to 200 `rows`. Use a string `id` or the settings `key`. Membership is fixed.
- `upload_photo` accepts a data `tab` and JPEG `base64`. The server chooses a private folder. The caller saves the returned `photo_url` on its row.
- Public GET `action=public_catalog` includes only published SKUs and their ID, name, description, and price. `action=public_manual&sku=ID` looks for `ID.pdf` in the manuals folder. Omit the SKU for the folder link.
