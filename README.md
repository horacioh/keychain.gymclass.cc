# BJJ Keychain

Bilingual Astro storefront for 3D-printed BJJ belt keychains. Visitors reserve items without paying; the operator contacts them to confirm availability, delivery and payment separately.

## Local development

```sh
bun install
bun run build
cp .dev.vars.example .dev.vars
bunx wrangler d1 migrations apply RESERVATIONS_DB --local
bunx wrangler pages dev dist
```

Open the local storefront or visit `/admin/` with the local `ADMIN_PASSWORD`. The password in the template is only for local testing. Keep `.dev.vars` untracked. `bun run dev` serves the Astro pages without the reservation API. Run `bun run check` for type checking and `bun run test` for unit tests.

Edit the prices in cents in `src/config/products.ts`. The bundle comparison is calculated from the prices of individual kits. The API calculates totals from the catalog and saves a price snapshot with each reservation.

## Cloudflare Pages setup

1. In `src/config/legal.ts`, fill the operator placeholders in both languages: legal name, contact address, tax/registration ID if applicable, and support email. Verify the privacy contact and legal copy before publishing.
2. Create D1 with `bunx wrangler d1 create keychain-reservations`. Replace the zero `database_id` in `wrangler.toml` with the returned UUID. Keep binding `RESERVATIONS_DB`.
3. Apply the migration before deploying: `bunx wrangler d1 migrations apply RESERVATIONS_DB --remote`. Keep preview data isolated with a separate D1 database and password.
4. In the `keychain-gymclass` Pages project's **Settings → Variables and Secrets**, add a strong, unique `ADMIN_PASSWORD` as an encrypted runtime secret. Use repository root as build root, `bun run build` as the build command, and `dist` as the output directory. Keep `functions/` at the repository root.

At `/admin/` you can review reservations, change their status, and mark them as ordered from the supplier. The supplier totals exclude cancellations and, by default, reservations already ordered from the supplier. **Copiar desglose** copies quantities, not customer details.

## OpenPanel analytics

- Set `PUBLIC_OPENPANEL_CLIENT_ID` at build time to the web client ID, if desired. Allow the storefront origin in the OpenPanel web client settings. A client secret is not needed.
- The default API base URL is `https://openpanelapi.hhg.app`. Override it with `PUBLIC_OPENPANEL_API_URL` at build time, omitting `/track`.
