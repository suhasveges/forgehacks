# Waypoint

Our project for [ForgeHacks](https://devpost.com) 2026 (Dec 20–27, "AI for real problems").
**Live site:** https://waypoint-2026.web.app

**Try it without an account:** open the live site and press **Try it as a sample student**. It opens the real app as Alex, a 10th grader in Texas, with real listings. Nothing is saved. To see the AI, press **Sort Alex's matches by this goal** in the yellow banner; scroll below the matches for **Within reach**.

Waypoint helps students find scholarships, competitions, internships and volunteering they would otherwise never hear about. It matches real, hand-checked listings to each student's profile, explains which rules they meet, and keeps what they got into in one Tracker. Its AI runs on the student's own device: it reads the goal they write in their own words and puts the closest opportunities first, without sending that goal to any AI service.

## What it does
- **Closest to my goals (on-device AI):** write your goal in a sentence ("I want to build robots that help clean up the environment"), pick *Sort by > Closest to my goals*, and a small AI model running in your browser puts the matches closest to it first. Each card names the topics that made it close ("Close to your goal: environment"). The rules still decide who can apply; the AI only orders and explains. [How well it works](#the-ai-how-it-works-and-how-well-it-works).
- **Matches from real listings:** 124 opportunities, each read on its official page: 74 scholarships and grants, 17 competitions, 16 internships, 17 volunteering. 48 are open nationwide; the rest are each state's and DC's own programs, so every state has its own.
- **Within reach:** below each kind's matches, the ones you're one step away from: they open in a later grade or at an older age, or need a GPA up to 0.3 higher. A 10th grader sees what opens next year and in 12th grade, so they can plan. It never suggests what you can't change, like where you live.
- **Why you match:** each match lists the rules you meet, the ones Waypoint can't check from your profile, the steps to apply, and the deadline quoted from the official page.
- **Sort and filter:** by deadline, yellow ring (due in 30 days), difficulty or skill. Thumbs up and down hide what doesn't fit and similar listings on the next visit.
- **Tracker and calendar:** what you got into, with dates, hours and to-dos; a month calendar of your matches' deadlines.
- **Safe for students:** 13 and older, Terms and Privacy Policy, every database rule tested, no ads or tracking.

> **Status:** live at the link above. Sign-up and sign-in (email or Google), matches, saves, thumbs, the Tracker and the calendar all work and are kept in the account.
> Tested: unit (72), Firestore rules (25), account and Tracker against the emulators (19), and browser tests in a real Chromium (512 checks), all passing. The AI is measured separately (below).

## The AI: how it works and how well it works
**What it does.** A sentence-embedding model ([all-MiniLM-L6-v2](https://huggingface.co/Xenova/all-MiniLM-L6-v2), 8-bit, about 23 MB, Apache-2.0) turns text into 384 numbers so that texts with similar meanings get similar numbers. Each listing's name, summary and topics were turned into numbers ahead of time ([public/js/listing-vectors.json](public/js/listing-vectors.json), 83 KB, made by [ai/embed-listings.mjs](ai/embed-listings.mjs)). When a student picks *Closest to my goals*, [Transformers.js](https://huggingface.co/docs/transformers.js) runs the same model in a background thread in their browser ([public/js/goals-worker.js](public/js/goals-worker.js)) on just their goal, and [public/js/goals-match.js](public/js/goals-match.js) compares it with every listing. That order is merged with plain keyword search using reciprocal rank fusion, a standard way to merge two rankings (nothing tuned).

**Why on the device.** No API key to leak, no server, nothing to pay for, and the goal a student writes isn't sent to an AI service. It also fits the rules: the hosted AI APIs we looked at (Gemini, Groq, OpenRouter) require developers to be 18+, and Gemini's terms bar apps used by people under 18. Waypoint's users and builders are high school students.

**How well it works.** We wrote 40 goals the way a student might, and marked which listings fit each one *before running the model*. After seeing those results we wrote 20 more (the held-out set) *before* deciding to merge the AI with keyword search, then ran them once. Each goal is ranked against the 50 to 53 listings open in its state.

| Held-out set (20 goals) | Right answer in top 5 (recall@5) | Right answer in top 3 | MRR |
|---|---|---|---|
| **AI + keywords (what Waypoint uses)** | **83%** | **85%** | **0.77** |
| On-device AI alone | 83% | 90% | 0.76 |
| Keyword search alone | 53% | 65% | 0.65 |
| Random order (what students saw before) | 10% | 10% | 0.12 |

On the first 40 goals: AI + keywords 86% / 93% / 0.84, AI alone 77% / 88% / 0.80, keywords alone 74% / 85% / 0.72. When goals use the listings' own words, keyword search does nearly as well; when they don't (the held-out set), it falls to 53% and the AI holds up. As a check that the test can fail, `npm --prefix ai run eval -- --shuffle` gives each listing another listing's numbers: the AI alone then drops to 8–11%, the same as random.

**Where it fails.** "I like acting and performing on stage" (the one theater listing isn't in its top 5), "I finished a big science project and want recognition for it" and "I want free college tuition in my state if I keep my grades up". The model only knows English. The goals and right answers ([ai/goals-eval-set.json](ai/goals-eval-set.json), [ai/goals-eval-holdout.json](ai/goals-eval-holdout.json)) were drafted with Claude, our AI coding assistant, for us to check, not by a panel of students; 60 goals is a small test. The "Close to your goal" topics use a cutoff (0.3) we picked by looking at five example goals, not the test sets. The first use downloads about 23 MB (about 2.5 s on a fast connection, 0.3 s after that); if a school network blocks Hugging Face or jsDelivr, Waypoint says so and keeps the usual order.

**Run it yourself** (from this folder): `npm --prefix ai install`, then `npm --prefix ai run eval`. After changing a listing's name, summary or topics, run `npm --prefix ai run embed` (a unit test fails until you do).

## Tech
- HTML / CSS / JavaScript (no build step), Firebase JS SDK 13.5.1
- On-device AI: Transformers.js 4.3.2 with all-MiniLM-L6-v2, in a Web Worker
- Firebase Authentication, Cloud Firestore, Firebase Hosting (free Spark plan)
- Security rules tested on the Firebase emulator

## Run it locally
See [docs/SETUP.md](docs/SETUP.md) for first-time setup on Mac or Windows. Then, from this folder:
```
firebase emulators:start
```
Open http://localhost:5050. On localhost the site uses the **local emulators**, not the real project: test accounts and data appear in the emulator UI at http://localhost:4000 and are wiped when the emulators stop.

## Keeping listings fresh
`npm run check:listings` (from the ForgeHacks folder) opens each listing's official page and writes `listing-check/report.md`. It flags dead links, deadlines that passed or are close, pages whose dates changed since the last run, checks older than 90 days, and scam warning signs (fees, "guaranteed" awards, bank details). It never edits a listing: a person reads the page, fixes `public/js/opportunities-data.js` in a pull request, and deploys. Sites that block robots are listed as "check by hand". People can suggest listings with the "Suggest an opportunity" issue form or by emailing one of the team addresses shown in the app.

## Deploy
```
firebase deploy --only hosting,firestore
```
After deploying, run `npm run check:live`: it checks that every site address loads and is on Firebase's Authorized domains list (Google sign-in fails on an address that isn't). Run the tests first: `npm run test:unit`, `npm run test:rules`, `npm run test:auth` (see [tests/rules/README.md](tests/rules/README.md)) and `npm run test:ui` (see [tests/ui/README.md](tests/ui/README.md)).

## Team
Suhas Vegesena and Shlok Kansara.

## License
Code: [MIT](LICENSE). The AI model, [all-MiniLM-L6-v2](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2), is Apache-2.0 and is downloaded from Hugging Face, not stored here. Want to help? See [CONTRIBUTING.md](CONTRIBUTING.md); to report a security problem, see [SECURITY.md](SECURITY.md).
