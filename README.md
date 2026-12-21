# Market

Market is a reference implementation of a marketplace for multiple sellers of physical goods and digital downloads. This repository shows how the application works and how to set up your own instance. Bitcoin and Monero are the supported payment assets.

**[Explore the fictional catalog](https://project-demos.alx21.chatgpt.site/market/)** · [Demo source](https://github.com/agammann/Market/blob/main/docs/try-it.html)

This standalone catalog has no checkout, payments or live sellers. The screenshots show development previews of the full application.

## Browse offline without payment

[Browse the sample catalog source](docs/catalog.html#L24-L44) or compare two of the listings here.

| Fictional listing | Price | What the buyer receives |
| --- | ---: | --- |
| Tidepool Atlas | $6 | A 24-page PDF with a printable observation sheet |
| Harbor Sketches | $12 | A hand-stitched printed zine |

Version 1.0.7 retains the demos from the [v1.0.6 source ZIP](https://github.com/agammann/Market/releases/tag/v1.0.6), including the offline catalog, the in-app demo and [docs/try-it.html](docs/try-it.html) for filtering listings and comparing prices.

The [v1.0.5 source ZIP](https://github.com/agammann/Market/releases/tag/v1.0.5) includes the offline catalog and in-app demo but lacks the invoice ID fix. The [v1.0.4 ZIP](https://github.com/agammann/Market/releases/tag/v1.0.4) from November 20, 2026 contains neither.

After extracting the ZIP, double-click [docs/catalog.html](docs/catalog.html). The catalog runs from one file without installation, a server, an account or payment.

[Build and start the app](#explore-and-test-locally) to try the in-app demo. A fresh installation shows **0 listings**. Select **Open offline demo** above the filters. Choose **Close demo** or press Escape to return. Browsing the read-only demo makes no requests and adds nothing to the marketplace.

![Market catalog preview](design/catalog-rendered.png)

## How it works

For a complete walkthrough, read [setup from a fresh clone](docs/SETUP.md), [operating procedures and recovery](docs/OPERATIONS.md), and [implementation and development procedure](docs/IMPLEMENTATION.md). The shorter sections below provide an overview.

The React interface talks to an Express API. SQLite stores accounts, listings and orders; private files hold digital products. The optional Docker setup routes requests through a Tor v3 onion service to an application on an internal Docker network. No HTTP or SOCKS port is published to the host.

```mermaid
flowchart LR
  Browser[Buyer or seller browser] --> Tor[Tor onion service]
  Tor --> App[Market application]
  App --> DB[(SQLite)]
  App --> Files[Private product files]
  App -->|Tor proxy| Pay[Separate seller BTCPay instance]
```

Accounts use pseudonyms. Sellers upload physical or digital listings, and an administrator approves them. Buyers reserve stock and receive an invoice from the seller's BTCPay instance. The application verifies invoice identity, currency, amount and settlement before enabling fulfillment. Digital purchases unlock a protected download; physical purchases use shipping updates. Order participants can exchange private messages and buyers can review fulfilled purchases.

The application does not hold wallet keys, pool customer balances or provide escrow. The automated suite uses payment fixtures; separate disposable integration runs also completed actual Bitcoin regtest and Monero fakechain transfers through BTCPay. Each seller must configure and verify their own connection. See [payment setup](docs/PAYMENTS.md).

## Explore and test locally

For a release install, find **v1.0.7** on [GitHub Releases](https://github.com/agammann/Market/releases) and download `Market-1.0.7-source.zip` and `SHA256SUMS` from that release. Compare the ZIP’s SHA-256 with its line in `SHA256SUMS` before extracting it. Open a terminal in `Market-1.0.7`. The included `RELEASE.json` records the source commit, tree and file hashes. Release checksums do not apply to checkout ZIPs.

If you already have a clone or the extracted [main checkout ZIP](https://github.com/agammann/Market/archive/refs/heads/main.zip), start in the directory containing `package.json`.

Both the release and checkout support Node 24.19.0 or later within Node 24 and Node 26.13.1 or later within Node 26. The Docker image uses Node 26. CI tests both supported majors on Linux and Windows. Local development requires pnpm 11.25.0. Docker users do not need Node or pnpm installed on the host. Node 25 and other majors are not supported.

```powershell
pnpm install --frozen-lockfile
pnpm test
pnpm build
```

These commands install dependencies, run isolated tests and build frontend files. They do not start an onion service. The suite creates fictional data in temporary test directories and cleans it up afterward.

After the build, run `pnpm start` and open **http://127.0.0.1:3100/**. This single loopback process serves the built interface and API. For frontend editing with hot reload, keep that API process running and run `pnpm dev` in a second terminal, then open `http://127.0.0.1:5173/`. Stop the processes when finished. There are no default accounts, seeded live listings or payment credentials.

## Optional: run your own onion instance

Only follow this section if you intentionally want to host a service. Install Docker Desktop with its Linux engine running, or Docker Engine with Compose on a Linux host. From this directory:

```powershell
docker compose up --build -d
docker compose exec -T tor cat /onion/hostname
docker compose ps
```

On Windows, `Start Marketplace.cmd` runs the first command and `Show Onion Address.cmd` displays your newly generated address. Open your own address in a Tor capable browser. No specific operator address or identity key is included in this repository.

The app has only an internal Docker network. Tor supplies onion ingress and outbound BTCPay proxying. Production pins the generated onion hostname and refuses to start without it. Persistent volumes hold application data and the Tor identity. Run one app process per SQLite database. The host must remain running for an instance you start to remain available.

To stop your instance and retain data:

```powershell
docker compose down
```

To remove your instance and permanently discard its database, files and onion identity:

```powershell
docker compose down --volumes --remove-orphans
```

Deleting the Tor identity means a later setup generates a new address. Docker builds and test commands are available for reproducibility; the default-branch GitHub Actions workflow tests and builds source without deploying a service.

## First administrator and seller

For an instance you choose to run, register a pseudonymous account through its website and grant it administrator access locally:

```powershell
docker compose exec -T app node scripts/admin.mjs promote YOUR_USERNAME
```

Reload to see Admin. Sellers use Sell to create listings; administrators approve new or edited listings. Pending submissions appear first in the review list, and their photos are visible to their seller and administrators before publication. Digital listings require a file. Physical listings require shipping regions and a flat shipping charge in the listing currency. Connect a separate BTCPay instance before taking orders. There is no default administrator or password recovery flow.

Orders separates purchases from sales and provides pages for each history. Admin provides separate pages for listings and open reports, so older records remain accessible as the marketplace grows.

## Privacy boundaries

No email requirement, analytics, remote fonts, remote scripts, advertising or application request access logging. Digital checkout does not request a delivery address. Shipping addresses, tracking details and private order messages use authenticated AES 256 GCM encryption before SQLite storage. Application endpoints restrict private order access to its two participants.

The running server can decrypt private fields. This protects a database copy without its key, not someone controlling the host or holding both. It is not end to end encryption. Ordinary order metadata, accounts, public reviews, listings, uploaded files and BTCPay configuration are outside this field protection. Read [privacy and operations](docs/PRIVACY.md).

## Verification and limits

[Verification notes](docs/VERIFICATION.md) separate the October 2 local checks, native Bitcoin regtest follow-up and disposable Linux Monero follow-up from the September 19 integration. The fresh Bitcoin run exercised purchases through Tor, provider outage recovery and same-host backup restoration. The [Monero follow-up](https://github.com/agammann/Market/actions/runs/37071985621) completed actual fakechain payments for digital and physical orders, buyer-only downloads and browser fulfillment. It used temporary infrastructure and did not repeat production Compose isolation or backup restoration. Mainnet payments and independent user testing remain unverified. [Design notes](design/SPEC.md) record the interface research and visual comparison.

JavaScript is required. There is no automatic retention cleanup, account deletion or recovery, arbitration, marketplace commission, multi seller cart, email delivery, automated refunds or custody. Recording a refund records a seller statement and disables downloads; it does not send or independently verify a transfer. Partial payments and ambiguous invoice creation can require operator review. Functional tests are not a security audit or a guarantee of anonymity.

Market is available under the [MIT license](LICENSE). You can use, modify and build on the application; dependencies retain their respective licenses. For a reproducible source release, see [developer instructions](docs/IMPLEMENTATION.md#v1-source-release).
