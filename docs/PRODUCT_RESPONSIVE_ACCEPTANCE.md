# Responsive acceptance

Test: `apps/web/e2e/responsive.spec.ts`.

Viewports: 1920×1080, 1440×900, 1280×800, 1024×768, 768×1024, and 390×844.

Routes: `/workspace/leads`, `/workspace/campaigns`, `/workspace/analytics`, `/workspace/inbox`, `/workspace/meetings`, and `/workspace/security`.

At widths of 768 and below, the test opens the navigation with the button named `Open navigation` before checking the route action. That button was unlabeled and now has an accessible name.

Result: all 36 measurements recorded `overflow: 0` and `actionVisible: true`. The measurements are in `docs/verification/product-phase-2-1/viewport-measurements.json`. Screenshots: `layout-mobile-crm.png` and `layout-tablet-analytics.png`.

This does not certify every screen, chart, modal, or the workflow builder. No material overflow was found on the measured routes. Full WCAG conformance is not claimed.
