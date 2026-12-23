# Sort and Filter the Matches Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A "Sort by" menu and a "Skill" menu on the left above the match list, and a random default order.

**Architecture:** The pure logic (random order, sort choices, skill choices, applying them) goes in a new module `public/js/sort-matches.js`, unit-tested in Node. `app-home.js` keeps per-tab choices in state, draws the two `<select>`s and applies the module's functions in `drawMatches`. The random order is a per-id key from a seeded hash, so it is stable within a page load whatever the list contains, and the browser tests can fix the seed.

**Tech Stack:** Plain ES modules, no build step; `node --test` for unit tests; Playwright scripts in `tests/ui`.

**Spec:** `docs/superpowers/specs/2026-12-23-sort-matches-design.md`

## Global Constraints

- Sort by choices, other tabs: Deadline, soonest first · Yellow ring only · Beginner friendly only · Intermediate only · Competitive only. Volunteering: Deadline, soonest first · Yellow ring only. No "Best fit", no alphabetical.
- Menu starts on "Choose" (random order). Skill menu starts on "Any skill"; not shown on Volunteering.
- Skill choices: only the student's profile interests that some listing of that kind (in the current view) has, labelled with `tagLabel` from `matching.js`.
- Yellow ring = `m.dueIn !== null && m.dueIn < 30` (same as `isSoon`).
- Colors only from CSS tokens; works in light and dark.
- Mac and Windows: forward slashes, no OS-only commands.

## Review Focus

- A chosen skill the student later removes from their profile: the menu must fall back to "Any skill", not show an empty list with a stale choice.
- A sort that leaves nothing combined with a number button (e.g. Saved + Competitive only): the empty message offers "Clear sort and skill", and pressing it shows the list again.
- Pressing Save or a thumbs up re-draws the list: the order must not change (seeded key, not a fresh shuffle).
- Switching tabs keeps each tab's own choices; Volunteering never gets a difficulty or skill choice carried over from another tab.
- Deadline sort with listings that have no date (rolling or none): they go last, in random order.

---

### Task 1: The sort module

**Files:**
- Create: `public/js/sort-matches.js`
- Create: `tests/unit/sort-matches.test.js`
- Modify: `package.json` (add the test file to `test:unit`)

**Interfaces:**
- Produces:
  - `SORTS`: object `{ deadline: 'Deadline, soonest first', soon: 'Yellow ring only', beginner: 'Beginner friendly only', intermediate: 'Intermediate only', competitive: 'Competitive only' }` (key → menu words, in menu order).
  - `sortChoices(type: string) -> string[]`: keys of SORTS for a kind; `community` → `['deadline', 'soon']`, others → all five.
  - `skillChoices(listings: object[], interests: string[]) -> string[]`: the interests (in profile order) that at least one listing's `tags` include.
  - `randomOrder(list: object[], seed: number) -> object[]`: new array ordered by an FNV-1a hash of `` `${seed}:${m.id}` ``; same seed + id → same position relative to others, whatever else is in the list.
  - `applyChoices(list: object[], { sort: string|null, skill: string|null }) -> object[]`: filters by `skill` (tag) and by `soon`/level, sorts by `deadline` (by `dueIn`, nulls last, stable), otherwise keeps the input order.

- [ ] **Step 1: Write the failing tests** in `tests/unit/sort-matches.test.js`:
  - `sortChoices('community')` deep-equals `['deadline', 'soon']`; `sortChoices('scholarship')` deep-equals `['deadline', 'soon', 'beginner', 'intermediate', 'competitive']`; `Object.values(SORTS)` has no "Best fit" and no "A–Z".
  - `skillChoices([{tags:['coding']},{tags:['math','art']}], ['art','music','coding'])` deep-equals `['art','coding']`.
  - `randomOrder`: same seed twice gives the same ids; seeds 1 and 2 on 20 listings give different orders; removing one listing leaves the others in the same relative order; input array is not changed.
  - `applyChoices`: `skill:'coding'` keeps only listings tagged coding; `sort:'soon'` keeps only `dueIn` 0–29 (drops 30 and null); `sort:'intermediate'` keeps only `difficulty === 'intermediate'`; `sort:'deadline'` on dueIn `[5, null, 1, null]` gives `[1, 5, null, null]` with the nulls in input order; `{sort:null, skill:null}` returns the same order.
- [ ] **Step 2: Run** `npm run test:unit` after adding the file to the script. Expected: FAIL, module not found.
- [ ] **Step 3: Implement** `public/js/sort-matches.js` with the interfaces above (header comment in the repo's plain style).
- [ ] **Step 4: Run** `npm run test:unit`. Expected: all pass, `fail 0`.
- [ ] **Step 5: Commit** `Add the sort and skill logic for the matches`.

### Task 2: The menus in the app

**Files:**
- Modify: `public/index.html` (a `<div class="match-tools" data-match-tools>` between `.panel-head` and `[data-match-note]`; the signed-out description line "Sorted by fit, each with the reasons you qualify." becomes "Sort them by deadline, difficulty or your skills, each with the reasons you qualify.")
- Modify: `public/js/app-home.js` (state, `drawMatches`, `change` and `click` handlers, the note text)
- Modify: `public/css/style.css` (`.match-tools`)
- Modify: `public/js/tour.js` (steps 1 and 4 wording)
- Test: `tests/ui/app-home.test.mjs`, `tests/ui/feedback.test.mjs`

**Interfaces:**
- Consumes: everything Task 1 produces.
- Produces: in the page, `select[data-sort]` (options: `""` "Choose" then `sortChoices(filter)`) and `select[data-skill]` (options: `""` "Any skill" then `skillChoices`), each with a visible `<label>`; empty-list button `[data-clear-choices]` with text "Clear sort and skill". The seed is `window.waypointSeed ?? Math.random()`, read once at module load.

- [ ] **Step 1: Write the failing browser tests.**
  - Both files: before `page.goto`, `await page.addInitScript(() => { window.waypointSeed = 7; })`; compute expected lists as `randomOrder(<what they compare today>, 7)` (import from `../../public/js/sort-matches.js`), so `SCH`/`COMP` and the feedback test's `shownIds` comparison use the random order. Rename the "best fit first" message to "in random order".
  - `app-home.test.mjs`, after the Scholarships list check: `select[data-sort]` and `select[data-skill]` are visible, and the sort menu is left of the list (its `boundingBox().x` ≤ the first `.match`'s `x` + 1); sort options' texts equal `['Choose', ...Object.values of the five]`; skill options equal `['Any skill', 'Robotics', 'Environment']` filtered to those some Ana scholarship has (compute with `skillChoices`); choosing `deadline` shows titles in `applyChoices(..., {sort:'deadline'})` order; choosing `competitive` shows only competitive ones (or the empty message with `[data-clear-choices]`); pressing Save on the first card keeps the same title order; `[data-clear-choices]` / choosing "Choose" brings back the random order; on the Volunteering tab the sort menu has exactly `['Choose', 'Deadline, soonest first', 'Yellow ring only']` and there is no `select[data-skill]`; back on Scholarships the earlier choice is still picked.
- [ ] **Step 2: Run** `npm run test:ui` (Firestore emulator on 8081 if 8080 is taken; revert after). Expected: FAIL on the new checks.
- [ ] **Step 3: Implement.**
  - State: `const choices = {}` keyed by kind, each `{ sort: null, skill: null }`; cleared on sign-out where other state is cleared.
  - `drawMatches`: `shown = applyChoices(randomOrder(inView.filter(kind), SEED), choices[filter])`. If the stored skill is no longer in `skillChoices`, reset it to `null` first. Draw the menus into `[data-match-tools]` (skill menu left out for `community`). Empty list after choices: "Nothing here with this sort and skill." plus the clear button.
  - The note: drop "Sorted by how well each one fits you."; keep "A yellow ring means the deadline is less than 30 days away."
  - `change` handler: `[data-sort]` / `[data-skill]` set the choice (empty string → `null`), redraw matches, put focus back on that menu.
  - Tour: step 1 "Every opportunity you qualify for. Waypoint checks each listing against your profile."; step 4 adds "Use Sort by and Skill above the list to narrow them down."
  - CSS: `.match-tools` a left-aligned wrapping flex row with a gap; selects use the existing field/border tokens and `--control-h-small`.
- [ ] **Step 4: Run** `npm run test:unit` and `npm run test:ui`. Expected: `fail 0`, every UI script exits 0.
- [ ] **Step 5: Look at** `tests/ui/screenshots/app-01-matches.png` and the dark/mobile screenshots; the menus sit on the left and read clearly in both themes.
- [ ] **Step 6: Commit** `Sort by and Skill menus on the matches`; update `CLAUDE.md` (current-state paragraph) and `docs/progress.md` in the same commit.
