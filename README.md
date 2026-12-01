# BJJ Keychain

Bilingual Astro storefront for 3D-printed BJJ belt keychains. Visitors reserve items without paying; the operator contacts them to confirm availability, pickup at Circle Academy and payment separately.

## Local development

```sh
bun install
PUBLIC_TURNSTILE_SITE_KEY=1x00000000000000000000AA bun run build
cp .dev.vars.example .dev.vars
bunx wrangler d1 migrations apply RESERVATIONS_DB --local
bunx wrangler pages dev dist
```

Open the local storefront on localhost or visit `/admin/` with the local `ADMIN_PASSWORD`. The template values and the [Cloudflare Turnstile test keys](https://developers.cloudflare.com/turnstile/troubleshooting/testing/) are only for local testing. Without a Resend key, the local Wrangler console prints the confirmation link; a non-local deployment never logs the link. Keep `.dev.vars` untracked. `bun run dev` serves the Astro pages without the reservation API. Run `bun run check` and `bun run test`.

Edit the prices in cents in `src/config/products.ts`. The storefront displays the regular price struck through beside the current price. The API calculates totals from the catalog and saves a price snapshot with each reservation.

Regenerate the kids’ product gallery, bundle art, and all exploded views with Blender 4.5 (use `--views exploded` for only the exploded views):

```sh
blender --background --python-exit-code 1 --python scripts/render-kids-belts.py -- public --samples 24
```

## Cloudflare Pages setup

1. Verify the operator details, privacy contact, and legal copy in `src/config/legal.ts` for both languages before publishing. Leave the optional registration field unset if it should not be displayed.
2. Create D1 with `bunx wrangler d1 create keychain-reservations`. Replace the zero `database_id` in `wrangler.toml` with the returned UUID. Keep binding `RESERVATIONS_DB`.
3. Apply the migration before deploying: `bunx wrangler d1 migrations apply RESERVATIONS_DB --remote`. Keep preview data isolated with a separate D1 database and password.
4. In the `keychain-gymclass` Pages project's **Settings → Variables and Secrets**, set:
   - Build: `PUBLIC_TURNSTILE_SITE_KEY`, the production widget's site key. Add the storefront hostname to the widget.
   - Runtime secrets: a strong `ADMIN_PASSWORD`, the widget's `TURNSTILE_SECRET_KEY`, an independent random `RESERVATION_SIGNING_SECRET` (at least 32 bytes), and `RESEND_API_KEY` for a verified sending domain.
   - Runtime variable: `RESERVATION_FROM_EMAIL`, the verified sender address or `BJJ Keychain <reservas@example.test>` with a real verified domain. Rotating the signing secret invalidates outstanding links.
   - Optional Pages runtime variable: `ADMIN_NOTIFY_EMAIL` (defaults to `reservas@gymclass.cc`). New reservations notify this address before the customer verifies their email. Notification failure does not block the reservation.
5. Use the repository root as build root, `bun run build` as the build command, and `dist` as the output directory. Keep `functions/` at the repository root. Verify email delivery with the configured sender before opening reservations.

At `/admin/` you can review reservations, change their status after email verification, and mark them as ordered from the supplier. The supplier totals default to confirmed reservations not yet ordered and never include unverified or cancelled reservations. **Copiar desglose** copies kit totals, piece totals and the breakdown for each reservation code without contact details. Edit kit piece counts in `src/config/kit-pieces.ts`.

## Reservation reminders and new links

A customer can request another link from their verification page, even after expiration. In admin, **Caducadas** shows unverified reservations with expired links; **Reenviar enlace** sends a replacement. Both share a limit of one request every 5 minutes and three in any 24 hours per reservation. Each replacement is for the same reservation and invalidates the previous link. Unverified reservations remain excluded from supplier totals.

Deploy the separate **keychain-reservation-reminders** Worker after applying `0003_reservation_reminders.sql` to Pages' D1 database:

1. In `workers/reminders/wrangler.toml`, use the same real D1 UUID as Pages and set `STOREFRONT_ORIGIN` to the public storefront if it differs from the configured domain. The cron runs hourly (`0 * * * *` UTC) and sends one reminder with a fresh link for reservations still unverified after 24 hours. The Worker has no public route.
2. Set `RESERVATION_SIGNING_SECRET` (exactly the same as Pages), `RESEND_API_KEY`, and `RESERVATION_FROM_EMAIL` on the Worker with `bunx wrangler secret put <NAME> --config workers/reminders/wrangler.toml`.
3. Deploy with `bunx wrangler deploy --config workers/reminders/wrangler.toml`. Check the Worker logs to verify reminder delivery. Use a separate Worker and D1 binding for any preview deployment.

To test locally, use the same absolute `--persist-to` path for the local migrations, Pages and the Worker. Start `bunx wrangler dev --config workers/reminders/wrangler.toml --test-scheduled --persist-to <local-d1-path> --port 8793 --var STOREFRONT_ORIGIN:http://127.0.0.1:8788 --var RESERVATION_SIGNING_SECRET:change-this-local-only-signing-secret`, matching your Pages origin and local signing secret. With an unverified reservation at least 24 hours old, call `curl http://127.0.0.1:8793/__scheduled`. Without a local Resend key, the Worker logs the link instead of sending email.

## OpenPanel analytics

- Set `PUBLIC_OPENPANEL_CLIENT_ID` at build time to the web client ID, if desired. Allow the storefront origin in the OpenPanel web client settings. A client secret is not needed.
- The default API base URL is `https://openpanelapi.hhg.app`. Override it with `PUBLIC_OPENPANEL_API_URL` at build time, omitting `/track`.
