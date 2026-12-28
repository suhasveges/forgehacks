# Security

Waypoint keeps students' profiles, so we take reports seriously.

**Please don't open a public issue for a security problem.** Use GitHub's private
[Report a vulnerability](https://github.com/suhasveges/forgehacks/security/advisories/new) form instead.
We're a two-person student team, so we aim to reply within a week.

What's in scope: the live site (https://waypoint-2026.web.app), `firestore.rules`, and the code in this repo.
The Firebase web config in `public/js/firebase.js` is public on purpose; data is protected by the Firestore rules, which are tested in `tests/rules/`.
