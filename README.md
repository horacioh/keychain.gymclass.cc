# BJJ Keychain

Bilingual Astro storefront for 3D-printed BJJ belt keychains. Visitors reserve items without paying; the operator contacts them to confirm availability, delivery and payment separately.

## Local development

```sh
bun install
PUBLIC_TURNSTILE_SITE_KEY=1x00000000000000000000AA bun run build
cp .dev.vars.example .dev.vars
bunx wrangler d1 migrations apply RESERVATIONS_DB --local
bunx wrangler pages dev dist
```

Open the local storefront on localhost or visit `/admin/` with the local `ADMIN_PASSWORD`. The template values and the [Cloudflare Turnstile test keys](https://developers.cloudflare.com/turnstile/troubleshooting/testing/) are only for local testing. Without a Resend key, the local Wrangler console prints the confirmation link; a non-local deployment never logs the link. Keep `.dev.vars` untracked. `bun run dev` serves the Astro pages without the reservation API. Run `bun run check` and `bun run test`.

Edit the prices in cents in `src/config/products.ts`. The bundle comparison is calculated from the prices of individual kits. The API calculates totals from the catalog and saves a price snapshot with each reservation.

## Cloudflare Pages setup

1. In `src/config/legal.ts`, fill the operator placeholders in both languages: legal name, contact address, tax/registration ID if applicable, and support email. Verify the privacy contact and legal copy before publishing.
2. Create D1 with `bunx wrangler d1 create keychain-reservations`. Replace the zero `database_id` in `wrangler.toml` with the returned UUID. Keep binding `RESERVATIONS_DB`.
3. Apply the migration before deploying: `bunx wrangler d1 migrations apply RESERVATIONS_DB --remote`. Keep preview data isolated with a separate D1 database and password.
4. In the `keychain-gymclass` Pages project's **Settings → Variables and Secrets**, set:
   - Build: `PUBLIC_TURNSTILE_SITE_KEY`, the production widget's site key. Add the storefront hostname to the widget.
   - Runtime secrets: a strong `ADMIN_PASSWORD`, the widget's `TURNSTILE_SECRET_KEY`, an independent random `RESERVATION_SIGNING_SECRET` (at least 32 bytes), and `RESEND_API_KEY` for a verified sending domain.
   - Runtime variable: `RESERVATION_FROM_EMAIL`, the verified sender address or `BJJ Keychain <reservas@example.test>` with a real verified domain. Rotating the signing secret invalidates outstanding links.
5. Use the repository root as build root, `bun run build` as the build command, and `dist` as the output directory. Keep `functions/` at the repository root. Verify email delivery with the configured sender before opening reservations.

At `/admin/` you can review reservations, change their status after email verification, and mark them as ordered from the supplier. The supplier totals default to confirmed reservations not yet ordered and never include unverified or cancelled reservations. **Copiar desglose** copies kit totals, piece totals and the breakdown for each reservation code without contact details. Edit kit piece counts in `src/config/kit-pieces.ts`.

## OpenPanel analytics

- Set `PUBLIC_OPENPANEL_CLIENT_ID` at build time to the web client ID, if desired. Allow the storefront origin in the OpenPanel web client settings. A client secret is not needed.
- The default API base URL is `https://openpanelapi.hhg.app`. Override it with `PUBLIC_OPENPANEL_API_URL` at build time, omitting `/track`.
