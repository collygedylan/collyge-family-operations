# Local inventory service

From the repository root, run `npm ci` once and `npm run inventory:serve` to
start the app. Open the address printed by the server and choose **Add / Audit**.
Use the printed loopback address on that computer. The service rejects other
hosts and cross-origin requests. Stop it with Ctrl+C. Override port 4173 with
the process environment variable `PORT` if necessary.

The first launch prepares a private PGlite database and inserts missing Phase 1
seed records. The local server uses its own database for all stockroom changes.
Its database, original uploads and stock photos live under `server/data` and
are ignored by Git. Back up this directory with the server stopped. A static
preview uses browser storage instead. Opening the server does not import or
synchronize existing browser or Sheets inventory. Photos captured in static
mode stay in IndexedDB on the device, including when stock metadata syncs
through Sheets.

## Phone capture on trusted Wi-Fi

Stop the loopback server before switching modes. Set `INVENTORY_LAN_HOST` to
this computer's private Wi-Fi IPv4 address and `INVENTORY_LAN_PASSWORD` to
a unique temporary password (16-128 printable ASCII characters without
spaces) in the server process environment. Start `npm run inventory:serve`
and open the printed address on the phone. Enter username `inventory` and the
temporary password at the browser prompt. The server accepts only the
configured host. Clear both variables and restart to return to loopback.

HTTP does not encrypt photos or credentials. Use only on a trusted private
network, avoid family sign-in over HTTP, and never forward the port.
**Take photo** requests the rear camera through the phone's native picker.
**Upload photo** opens the gallery. **Live camera** appears when the browser
supports streaming, usually on HTTPS or loopback.

## Choosing a provider

Set either `OPENAI_API_KEY` or `GEMINI_API_KEY` in the server process environment
or the ignored repository-root `.env` file before starting. Restart after
changing the file. If both exist, OpenAI takes precedence. No credentials are
embedded in browser assets. Optional model overrides are `OPENAI_VISION_MODEL`,
`OPENAI_IMAGE_MODEL`, `GEMINI_VISION_MODEL` and `GEMINI_IMAGE_MODEL`.
Use models that support structured image inputs and reference edits respectively.
See the [OpenAI image guide](https://developers.openai.com/api/docs/guides/image-generation)
and [Gemini image guide](https://ai.google.dev/gemini-api/docs/image-generation).

With AI enabled, analysis sends selected photos, aisle names and hints to the
configured provider. Stock cleanup uses the original product image. Receipt
previews use the product name only and are labeled as previews. Provider calls
can incur charges. Review images and extracted identifiers before relying on
them. Install FFmpeg with WebP support on PATH for PNG/JPEG conversions.
Browser captures are resized before upload. If editing fails, the original
photo remains available.

**Add / Audit > Generate Missing Photos** counts items across the catalog
once each, skipping existing studio photos and pending edits. Confirming
sends only name, brand, model and item number for each product. Results
are AI previews and can differ from the real products. Check identifiers
before use. Leaving Stockroom stops the batch after the current request.
Completed images persist and a retry picks up the remaining items.
Static GitHub Pages supports manual photo upload. Generation runs on the
local service and updates its own inventory.

`POST /api/inventory/backfill-stock-photos` accepts an empty JSON object for
the full catalog or an `itemId` for one product. The UI uses one request per
product for progress. A provider or storage error stops further requests.

## Manual review and offline use

Without credentials, enter product names and hints or type receipt lines such
as `3 x Exterior caulk | 001234 | 5.49`. The code and price are optional.
Review the proposed matches, mark unwanted lines excluded and confirm the
purchase. An empty note opens a blank checklist. No OCR is simulated. In
walkaround mode a matched item replaces its on-hand count. Receipts increment
counts. Each confirmation has a transaction ID so retries do not double count.

Keep the tab open until pending cards finish. A full page reload interrupts
the in-memory queue. Background work can continue across workspace changes.
The item drawer lets you upload another original or retry a studio edit.

## Local API

The three POST routes `analyze-item`, `clean-stock-photo` and `parse-receipt`
are under `/api/inventory/`. Use JSON and image data URLs or paths returned
by the local upload endpoint. The service does not fetch arbitrary remote URLs.
The server validates suggestions against its current catalog and uses current
database identifiers for matching. Browser-only imports use the same inventory
commands. The server commits the selected lines, project changes and audit log
in one database transaction, then thumbnail jobs can run independently.

Run `npm run inventory:test` for strict inventory type checks, database tests,
mocked provider tests and HTTP integration tests. The Chromium critical-path
gate exercises both static preview and an isolated local server without keys.
