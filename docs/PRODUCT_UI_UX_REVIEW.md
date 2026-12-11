# Product UI and UX review

The signed-in product and the signed-out demonstration were sharing one shell. That made a paying user see demonstration counts, a fictional footer, and a Qualification action that never reached PostgreSQL.

Changes keep the existing layout and components:

- Qualification uses the same lead desk as Lead Discovery.
- Settings for a signed-in user points at the screens that actually persist preferences, models, integrations, and security policy.
- Demonstration badges and the fictional footer appear only while signed out.
- Live desks are not mounted before sign-in.

Page size remains 10, 20, 50, and 100 (`PAGE-001`). Six viewport sizes were not measured in this phase. Desktop remains the primary workspace. Automated accessibility certification was not claimed. Existing controls already expose button names, labels, and dialog focus on the management kit.
