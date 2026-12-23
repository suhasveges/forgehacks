# Sort and filter the matches (design)

## Why
Students want to reorder and narrow their match suggestions by what matters to them: their skills, deadlines, the yellow "due soon" ring and difficulty.

## What gets built
Drop-down menus on the left, just above the match list, in every tab (Volunteering included):

```
Sort by: [Choose ▾]    Skill: [Any skill ▾]
─────────────────────────────────────────────
Gloria Barron Prize for Young Heroes   ...
```

- **Sort by** (Scholarships, Competitions, Internships): Deadline, soonest first · Yellow ring only · Beginner friendly only · Intermediate only · Competitive only.
  - Deadline puts the soonest first; listings with no date go last.
  - The "only" choices hide everything else: Yellow ring only = due in under 30 days; each level shows only that level.
  - No "Best fit" and no alphabetical choice.
- **Sort by** (Volunteering): Deadline, soonest first · Yellow ring only (it has no difficulty).
- **Skill** (not on Volunteering): lists only the student's own skills (the interests in their profile), and only the ones some listing in that tab has. Picking one shows only listings tagged with it. "Any skill" shows everything. It works together with Sort by.
- **Before a sort is picked** (the menu shows "Choose"), the matches are in a random order, shuffled once per page load so the cards don't jump when you press Save or switch tabs; ties in the deadline sort keep that order. Turned-down matches stay hidden as today, but liked ones no longer move up. The note above the list stops saying "Sorted by how well each one fits you".
- Each tab keeps its own choices while you switch tabs; they reset on sign-out or reload.
- They work together with the 3 number buttons (all / due soon / saved).
- If the choices leave nothing, the list says so and offers "Clear sort and skill".

## Approaches considered
- **A. Two drop-down menus (picked).** Small, the same on a phone, standard menus that keyboards and screen readers already handle.
- B. A row of skill buttons plus a sort menu: every skill visible, but several rows on a phone push the matches down.
- C. A "Sort and filter" button opening a window: clean, but the controls are easy to miss and it adds a third window.

## Non-goals
- No volunteering categories or new data fields.
- No saving the choices in the account.

## Left to the builder
- Exact wording and placement of the menus, styled with the existing tokens in both themes.
- The tour's Matches step mentions the menus.
- Tests: unit tests for the sort and filter logic; a browser test that the menus appear (not on Volunteering), filter by a skill and reorder.
