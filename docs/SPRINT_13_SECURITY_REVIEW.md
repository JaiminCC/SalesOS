# Sprint 13 security review

Reviewed 30 November 2026 against `docs/security/DEPENDENCY_AUDIT_REPORT.md` and `docs/security/DEPENDENCY_REMEDIATION_PLAN.md`.

Six exceptions remain. Each `reviewBy` is 4 December 2026. None was extended.

| Advisory | Package | Why it remains |
|---|---|---|
| GHSA-5gmw-xhrv-c9v3 | tinypool 1.1.1 | Critical. Fixed in tinypool `>=2.1.1`. Vitest 3.2.7 pins 1.x. |
| GHSA-85c8-ppgw-ccpr | tinypool 1.1.1 | Critical. Fixed in `>=2.1.2`. Same pin. |
| GHSA-82fw-gwwq-j7x9 | vitest 3.2.7 | Fixed in Vitest `>=4.1.11`. |
| GHSA-qxg6-89mg-rqv8 | `@vitest/mocker` 3.2.7 | Fixed in `>=4.1.12`. |
| GHSA-ggr8-5vv4-36mx | deepmerge-ts 7.1.5 | Fixed in `>=8.0.0`. Prisma config 6.19.3 pins 7.1.5. |
| GHSA-g3hv-75wg-m249 | minimatch 3.1.5 and 10.2.6 | Fixed in `>=11.0.1`. ESLint 9 and typescript-eslint pin the older lines. |

A major upgrade is required for each. Compatibility, the affected path, the security impact, and the regression suite still need a separate review decision. The checker was not disabled and the exception file was not edited.

Sprint 13.1 reviewed the same six exceptions again on 30 November 2026. The deadline is still 4 December 2026. No exception was extended. The Vitest 4, Prisma 7, and ESLint 10 upgrades were not started in this closeout. Report schedules are tenant-scoped, exports keep the formula guard and the membership check, and aggregate rows still do not include message bodies.

On 9 December 2026 the public-registry audit first reported one remaining advisory, GHSA-ggr8-5vv4-36mx on deepmerge-ts 7.1.5. The checker exited 1 because `reviewBy` is 2026-12-04. That exception was not extended.

Later the same day Prisma 7.10.1 was installed. `@prisma/config@7.10.1` depends on deepmerge-ts 8.0.2. The public-registry audit then reported zero vulnerabilities, the exception was removed, and the checker exited 0. The release record is `docs/security/PRISMA_7_RELEASE_ACCEPTANCE.md`. No commit was created by that run.

Analytics controls in this sprint: forced RLS on the new tenant tables, permission checks per route, report metrics rejected outside the caller's permissions, CSV formula neutralization, no message bodies in exports, and no external send.
