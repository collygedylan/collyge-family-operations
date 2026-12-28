# Inventory and project readiness

Phase 1 runs on PostgreSQL. The existing Sheets client does not open database
connections or mirror these rows. Keep PostgreSQL credentials on the server.

## Run locally

Use Node 24.2 or later and run `npm ci`, then `npm run inventory:test`.
The test suite type-checks the seed and service, applies both migrations to
in-memory PGlite, seeds the audit and verifies real triggers and notifications.
It discards the database on exit.

## Initialize a PostgreSQL database

Select the intended database with the standard PostgreSQL client environment
and use the same schema search path for migrations and seeding. Apply the
numbered migrations once in order, then run the seed from the repository root.

```sh
psql -v ON_ERROR_STOP=1 -f migrations/001_inventory.sql
psql -v ON_ERROR_STOP=1 -f migrations/002_project_readiness.sql
npm run inventory:seed
```

An empty database receives 70 aisles and 43 physical SKUs. The seed matches
categories by tab, department and aisle, and items by permanent audit UUID.
It inserts missing records and preserves edits, including zero stock. Keep the
seed department codes and aisle positions stable when extending the seed.
Use `addCategory` to add a department's first aisle or another aisle at runtime.
Use `listCategories` to build the directory and `listInventory` to filter it.
The Avanti sprayer has one stock balance across both listings.

## Project notifications

Use one requirement per project and item, including reusable tools. Write a
whole BOM in one transaction. Stock updates and BOM edits evaluate all waiting
and ready projects. Losing coverage clears the ready timestamp. Restocking
starts a new ready period. No stock is reserved or deducted.

On a dedicated server connection, execute `LISTEN project_ready` and commit
before calling `activeProjectBanners(db)` for initial state. After reconnecting,
repeat both steps. Each committed ready event includes the project UUID,
timestamp, type and active flag. Read `activeProjectBanners(db, projectId)`
for the current title and status before showing it. Refresh banners after
stock and BOM changes to remove stale entries. Key banners by project UUID.
The database does not send a second ready event while coverage is unchanged.
