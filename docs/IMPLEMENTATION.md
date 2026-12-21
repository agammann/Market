# Implementation and development procedure

This map connects behavior to source. It describes the reference implementation, not an independently audited production service. Start with [setup](SETUP.md), then use [operations](OPERATIONS.md) for day to day workflows.

## Source map

| Area | Files | Responsibility |
| :--- | :--- | :--- |
| Frontend | `src/main.jsx`, `shop.jsx`, `seller.jsx`, `orders.jsx` | Routes, catalog, accounts, listings, moderation and order interfaces |
| API | `server/app.mjs` | Request validation, authentication, ownership checks, moderation, stock and fulfillment |
| Startup | `server/index.mjs` | Host and origin configuration, payment polling and process shutdown |
| Persistence | `server/db.mjs` | SQLite schema, WAL mode and transactions |
| Payment adapter | `server/payments.mjs`, `money.mjs` | Seller connections, Tor transport, invoice validation and integer amounts |
| Private fields | `server/privacy.mjs` | AES 256 GCM sealing, context binding, key handling and legacy migration |
| Request security | `server/security.mjs`, `server/resources.mjs` | Authentication helpers, validation, aggregate admission and bounded file transfers |
| Operator commands | `scripts/admin.mjs`, `health.mjs` | Explicit account promotion, private payment import and internal health check |
| Deployment | `Dockerfile`, `compose.yaml`, `deploy/` | Reproducible application build and optional Tor service |
| Evidence | `tests/`, `docs/VERIFICATION.md`, `design/` | Automated checks, verification boundaries and visual development artifacts |

## Request and data flow

The React UI calls same origin API routes. Sessions identify a pseudonymous account; server checks enforce role and ownership for each action. Visitors can load images attached to active listings. A listing's seller and administrators can also load its unpublished images using their session; these responses use `Cache-Control: no-store`. Product files stay outside public static assets and pass through authenticated order download checks.

Order history filters by the current account's role before pagination. `GET /api/orders?view=buying&page=0` returns `{ items, total, page, pageSize }`; `view=selling` selects sales. `GET /api/admin?listingPage=0&reportPage=0` returns listings and open reports with separate `listingPagination` and `reportPagination` objects. Pages are zero based, contain up to 24 records and clamp to the last available page. Pending listings appear first, followed by other listings; within each group the newest update appears first. Order and report histories use newest creation time first, with record IDs breaking ties. The interface ignores stale responses after a tab or page change.

Listing creation and edits go to moderation. Order creation snapshots the product and amount while reserving stock in a database transaction. Monetary calculations use integer atomic units rather than floating point arithmetic. The payment adapter sends an order UUID, currency, amount and checkout options to the configured seller instance through a proxy with remote DNS resolution. It excludes product names, delivery data and private conversations.

The app persists that invoice creation was attempted before sending its POST. A lost response triggers lookup by order reference; the app does not blindly create a duplicate invoice. Subsequent reads validate store, invoice, order reference, asset and exact amount. Provider settlement unlocks the relevant fulfillment path. [Payment documentation](PAYMENTS.md) explains the external trust boundary and checks needed for each seller installation.

## Privacy design decisions

The supplied deployment uses Tor as its only inbound route, no public host port, a private app network and no third party frontend assets. It requests no email address and removes photo metadata by reencoding images. It avoids application access logs, but operational output still exists and can contain a service hostname.

Passwords use salted scrypt hashes, sessions use random tokens stored as hashes, and write requests require origin and CSRF checks. Shipping, tracking and message fields are encrypted with per value nonces and authenticated field context. Keys remain accessible to the running server. This is protection against a database copy without the key, not end to end encryption or anonymity against a compromised host. See the complete [privacy boundaries](PRIVACY.md).

Resource admission runs after Host/Origin validation and before JSON parsing or session database work. A constant-key `express-rate-limit` budget bounds aggregate requests without treating the shared Tor peer as an individual user. Separate response and file-transfer capacities reject excess work immediately. Media, protected downloads, static files and the application shell share the file budget. Completion, errors and disconnects release capacity once; idle and total deadlines bound stalled transfers, including pipelined responses on a shared HTTP socket. Session expiry cleanup is throttled, while each authentication lookup still requires an unexpired session. The defaults and retry behavior are documented in [operations](OPERATIONS.md#routine-checks-and-updates).

## Procedure used to build and verify this reference

1. Scope the product around individual seller orders, physical goods, digital downloads and BTC/XMR. Record interface research and visual decisions in [design notes](../design/SPEC.md).
2. Implement persistent backend workflows and ownership checks, then connect UI actions to those endpoints. Avoid default live accounts and fabricated inventory.
3. Test complete workflows against real Express handlers and temporary SQLite databases. Use explicit provider fixtures for network outcomes, and label them as fixtures.
4. Check encrypted field handling, malformed payment data, interrupted invoice creation, partial payment and expiry paths. Keep provider uncertainty visible instead of granting fulfillment by assumption.
5. Build the frontend and Docker images. Use a temporary development instance to inspect Tor connectivity and responsive rendering. Preserve screenshots as previews without publishing an operator address.
6. Remove the temporary instance, data volumes and onion identity when converting the project to a source reference. Review source, reachable Git history and artifacts for deployment addresses and sensitive runtime files before publication.
7. Run a fresh public clone with an isolated BTCPay instance and actual BTC regtest and XMR fakechain transfers. Exercise buyer, seller and administrator workflows through Tor, stop the provider to check outage handling, and restore stopped data volumes into a separate Compose project. Fix defects demonstrated by those checks and rerun affected workflows before removing all temporary hosting.

The [verification record](VERIFICATION.md) identifies what was actually checked, the versions used and remaining boundaries. Test chain settlement and a same host restoration drill passed. Mainnet settlement, independent user testing and an independent security review are not claimed complete.

## Reproduce the software checks

```powershell
pnpm install --frozen-lockfile
pnpm test
pnpm build
```

The GitHub Actions workflow runs these same checks on pushes to `main` and pull requests. It never launches a hosted instance. Read test names and assertions in `tests/` to distinguish application behavior from simulated payment provider responses. No test success implies a connected live wallet.

For a change, preserve existing tests that exercise meaningful behavior, add coverage for changed failure or permission boundaries, run the checks, review the diff and update the relevant guide. Keep runtime data, addresses, API keys, backups and logs outside Git. Ignore rules are a guard against accidental addition, not a substitute for inspecting staged files and history.

## V1 source release

The supported delivery is source, with an optional Docker Linux Tor deployment. The published 1.0.3 archive supports Node 24.19.0+ within Node 24 and uses Node 24 in Docker. Versions 1.0.4 through 1.0.7 also support Node 26.13.1+ within Node 26 and use Node 26 in Docker. Install pnpm 11.25.0 for local builds. Python 3.12 or newer and Git are needed only to build and check release archives. The Dockerfiles pin their base images. Tor packages are installed from Debian's repository at build time, so an image rebuild can incorporate package updates. Record image IDs when operating and restoring an installation.

After committing reviewed changes and passing the checks, build a new release directory:

```powershell
python scripts/build-release.py
python scripts/check-release.py dist-release --source .
python scripts/verify-source-consumer.py dist-release
```

The builder requires a clean Git working tree and a fresh destination. It archives exactly the committed files with a source commit, tree, per-file hashes and modes. Operator data, dependencies and built frontend output are excluded. The checker rejects duplicate paths, changed files, extra payloads and version mismatches. For v1.0.5 and later, it also requires `docs/catalog.html`. The consumer check installs the archive in a fresh temporary directory, runs the complete tests and builds the frontend. It requires exactly Node 24.19.0 and pnpm 11.25.0.

Pull requests run installation, tests, build, dependency audit, source packaging and fresh source consumers on Windows and Linux; a separate Linux job builds the production Docker images. CI creates no continuing hosted service and performs no chain transfers. The disposable regtest/fakechain procedure in [payment setup](PAYMENTS.md#controlled-integration-procedure) remains a separate integration check.

For a new release, bump `package.json`, update the changelog and installation archive names, and merge the reviewed change to `main`. Record its full 40-character commit SHA and exact package version. Run the **Verify and release** workflow on `main` with mode **prepare-tag**, that SHA as `expected_sha`, and that version as `expected_version`. All source, consumer, Docker and browser checks must pass before the workflow creates the current version's lightweight `v<version>` tag at that exact commit. This mode never creates or publishes a release. It accepts an existing matching lightweight tag but refuses to move or replace any conflicting tag.

After the prepare run succeeds, run the workflow on `main` again with mode **publish** and the same SHA and version. Tags created with the workflow's `GITHUB_TOKEN` do not trigger a tag-push workflow, so this second manual run repeats every verification gate before publication. The publisher requires the tag at the checked commit and verifies that main has not advanced. If main changes between the two runs, stop and review the new commit; never move an existing version tag to follow main. Ordinary pushes validate the source but do not publish a release. Manual runs default to preparing the tag and reject missing or mismatched SHA/version inputs.

The publisher admits bounded regular files into memory, checks a private snapshot against the exact checkout, and uploads those same checked bytes. The source ZIP is limited to 64 MiB, the manifest to 8 MiB and each checksum file to 4 KiB. It uploads a draft release, checks all five asset digests, and publishes only that complete draft. It uses the release ID returned by draft creation, so delayed release listings cannot lose the newly created draft. Published versions are skipped without changing their tag or assets; never replace a published version's files. A retry can resume a draft or tag only when it points to the exact workflow commit. It checks every existing asset before uploading missing files and refuses conflicting, incomplete, duplicate or extra assets for investigation.

Developers can change the ordinary React components in `src/`, Express handlers in `server/app.mjs`, invoice adapter in `server/payments.mjs`, and operator commands in `scripts/admin.mjs`. Preserve exact atomic-unit arithmetic, participant checks, stock reservation and the durable invoice-attempt boundary when changing payment code. Keep operational addresses and keys out of commits and release artifacts.
