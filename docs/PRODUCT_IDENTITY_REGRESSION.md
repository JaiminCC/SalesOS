# Product identity regression

## Root cause

The Atlas / Beacon mismatch is a product defect, not a harmless flake.

`Products.jsx` highlights a product as soon as its row is clicked, then loads the detail asynchronously. `Open product editor` used `product.id` from the detail that was already on screen. In `management.spec.ts` the catalog had just created Beacon Kit, so Beacon was the loaded detail. The test then clicked Atlas Kit and immediately clicked `Open product editor`. When the Atlas request was still in flight, the editor opened Beacon. `rememberNavigation` stored that Beacon token under `product:edit` in this tab's `sessionStorage`. Reload resolved Beacon.

The second tab does not share `sessionStorage`. It was not the writer of the first tab's token. It made the suite slower, which made the in-flight Atlas request miss the following click. An isolated rerun was fast enough for Atlas to load first, so the same test passed. That timing difference is evidence for the race, not a reason to ignore it.

Classification: stale React detail used as the navigation identity, which is an out-of-order request completion. It is not a cross-tenant read and not a wrong cache key in the navigation map. The key `product:edit` is still one token per tab, and that token must be issued for the product that is actually selected.

## Fix

- A product detail request carries a generation. A response that is older than the latest selection is discarded, including when its payload arrives after a newer product.
- `Open product details`, `Open product editor`, and `Save product` stay disabled until `product.id` equals the selected row.
- `LiveDesk` clears the open record when a detail load starts, drops a response whose id does not match the navigation token, and reloads when a new token is stored for the same page and mode.
- Lead, campaign, and mailbox detail loads also ignore a payload whose id does not match the token. Edit forms for companies, contacts, leads, and drafts stay hidden until that record has loaded, so a save cannot create or update with the previous id.

## Deterministic test

`apps/web/e2e/product-identity.spec.ts` creates Atlas Kit and Beacon Kit with different short descriptions. It holds `GET /backend/api/v1/products/{atlasId}`, clicks Beacon, waits until the product name is Beacon Kit, releases the Atlas response, and requires the name to stay Beacon Kit. That race runs 10 times in the test. The test then opens the Atlas editor, reloads, opens Beacon in a second tab, and checks that the Atlas tab is still Atlas. It saves "Atlas only notes" and checks that Beacon's stored description is unchanged.

Targeted execution: 1 passed. The same test passed in full-suite runs 1, 2, and 3. Each of those runs executed the 10 races. Failed iterations after the fix: 0.

The database assertion reads `products.short_description` for the two ids in that organization.
