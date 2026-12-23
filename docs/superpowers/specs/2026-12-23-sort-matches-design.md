# Sort and filter the matches (design)

## Why
Students want to reorder and narrow their match suggestions by what matters to them: their skills, deadlines, the yellow "due soon" ring and difficulty.

## What gets built
Two drop-down menus above the match list, in the Scholarships, Competitions and Internships tabs:

```
Skill: [Any skill ▾]    Sort by: [Choose ▾]
```

- **Skill**: lists only the student's own skills (the interests in their profile), and only the ones some listing in that tab has. Picking one shows only listings tagged with it. "Any skill" shows everything.
- **Sort by**: Deadline, soonest first · Yellow ring first (due in under 30 days first) · Beginner friendly first · Intermediate first · Competitive first · Name A–Z. There is no "Best fit" choice. Listings with no date go last when sorting by deadline. A difficulty sort puts the picked level first, then the other two from easiest to hardest (Intermediate first = Intermediate, Beginner friendly, Competitive).
- **Before a sort is picked** (the menu shows "Choose"), the matches are in a random order. It is shuffled once per page load, so the cards don't jump when you press Save or switch tabs. Ties within a sort keep that random order. Turned-down matches stay hidden as today, but liked ones no longer move up (best-fit order is not shown anywhere). The note above the list stops saying "Sorted by how well each one fits you".
- **Volunteering tab**: no menus; random order, like the other tabs before a sort is picked.
- Each tab keeps its own choices while you switch tabs; they reset on sign-out or reload.
- They work together with the 3 number buttons (all / due soon / saved).
- If the skill leaves nothing, the list says so and offers "Show all skills".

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
