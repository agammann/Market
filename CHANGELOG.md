# Changes

## 1.0.9

- Try a local cart and keep filters when a catalog page becomes unavailable.

## 1.0.8

- Return the original order ID for a matching retry. Reusing a request key with a different listing, quantity or trimmed delivery address for physical goods now returns HTTP 409 without creating another invoice.

## 1.0.7

- Show “Payment status could not be verified.” when a payment refresh fails, including when the invoice ID differs or the provider is unavailable. The API still returns HTTP 503 without exposing provider details.

## 1.0.6

- Reject a BTCPay response whose invoice ID differs from the one saved for the order. Even a settled response with the wrong ID cannot unlock fulfillment.
- Include the interactive catalog in the source ZIP. Open `docs/try-it.html` offline to filter listings and compare prices.

## 1.0.5

- Include both fictional demos from `main` in the source ZIP. Open `docs/catalog.html` offline or choose **Open offline demo** on the empty storefront after building and starting the app.
- Reject source archives missing the offline catalog starting with v1.0.5.

## 1.0.4

Published [v1.0.4](https://github.com/agammann/Market/releases/tag/v1.0.4) on November 20, 2026. The November 19 dependency audit reported zero advisories.

- Ship the Node 26 support and pinned Docker base already on main, retaining the supported Node 24 path.
- Document the single-server local workflow after building, alongside the optional Vite hot-reload workflow.
- Clarify the eligibility message for digital downloads.
- Record the current local and container checks separately from historical payment integrations.

## 1.0.3

- Ship the request dependency fixes already verified on main: body-parser 2.4.0, multer 2.5.0, ip-address 10.7.5, and qs 6.17.1. These replace versions in the 1.0.2 source archive with known denial of service advisories.
- Update Vite to 8.3.7 to address GHSA-p4f5-76q4-ffq7 in the development tooling.
- Apply the password change limit to the authenticated account, including attempts across sessions, without accepting a body parameter as the account identifier.
- Update the Docker runtime to supported Node 24.22.3, React Router to 7.18.5, and React and React DOM together to 19.3.1. Group future React dependency updates.
- Verify marketplace routes in a disposable browser before publication, alongside the existing source, archive consumer, and Docker checks.

The 1.0.2 release assets remain unchanged. Install this source release in a fresh directory and follow the existing upgrade and backup instructions.

## 1.0.2

- Save administrator payment connections through an exclusive temporary file before replacing the configuration, so a path swap cannot redirect the write.
- Run source and Docker verification on the exact release tag before starting publication from the checked main commit.

## 1.0.1

- Bound aggregate requests before body parsing and session database work.
- Share concurrent transfer capacity and idle/total deadlines across media, protected downloads, static files and the application shell.
- Preserve separate authenticated limits behind Tor, buyer-only downloads, unpublished-image privacy and local health diagnostics.
- Throttle expired-session cleanup and index session expiry.

The 1.0.0 release assets remain unchanged.
