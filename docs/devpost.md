# Waypoint: Devpost submission draft

Deadline was **Sun Dec 27, 2026, 11:00 AM Texas time** (12:00 PM ET), now passed. Judging Dec 28 to Jan 2, winners Jan 3. Video 3 minutes or less. Entrants under 18 need parent/guardian permission. Planned track: **AI + Education**.

## Name and tagline
**Waypoint**: Scholarships, competitions, internships and volunteering you would never hear about, matched to you, and the AI reads your goals on your own device.

## Links
- Live site: https://waypoint-2026.web.app (press "Try it as a sample student": no account needed)
- Code: https://github.com/suhasveges/forgehacks (public, MIT license)
- Video: add the YouTube link here (and on the Devpost page) once it is uploaded

## Inspiration
Most students only find the opportunities their school or friends already know about. The deadlines are scattered over hundreds of sites, and many "scholarship" sites are scams. We are high school students and we wanted one place with real, checked listings and a clear "why this fits you".

## What it does
- Matches students to 124 real listings (74 scholarships and grants, 17 competitions, 16 internships, 17 volunteering). Each was read on its official page. 48 are national; the rest are each state's and DC's own programs.
- Every card says which rules you meet, which Waypoint cannot check from your profile, the steps to apply, and the deadline quoted from the official page.
- **Closest to my goals (the AI):** the student writes a goal in their own words, and an AI model running in their browser puts the closest opportunities first and names the topics that made them close.
- **Within reach:** what a student is exactly one step away from (a later grade, an older age, or a GPA up to 0.3 higher). It never suggests what they can't change, like their state.
- Tracker, calendar of deadlines, thumbs up/down that hide similar listings, search, sort by difficulty or skill, light/dark mode, guided tour.
- Safe for students: 13 and older, Terms and Privacy Policy, every database rule tested, no ads, no tracking.

## How we built it
- Plain HTML, CSS and JavaScript (no build step); Firebase Authentication (email and Google), Firestore and Hosting on the free plan.
- **AI:** the sentence-embedding model all-MiniLM-L6-v2 (8-bit, about 23 MB, Apache-2.0) runs in a Web Worker with Transformers.js. Listings were turned into numbers ahead of time (83 KB); the browser only embeds the goal. The AI order is merged with keyword search by reciprocal rank fusion. The rules still decide who can apply; the AI only orders and explains.
- **Why on the device:** Gemini, Groq and OpenRouter require developers to be 18+, and Gemini bars apps used by under-18s. Waypoint's users and builders are teenagers, so a hosted AI API was not an option. On-device also means no API key to leak, no cost, and the goal is never sent to an AI service.
- Scam-check script flags dead links, passed deadlines and warning signs (fees, "guaranteed" awards) on every listing.

## How well the AI works (measured)
60 hand-labeled goals, each ranked against the 50-53 listings open in its state. On the 20 held-out goals (labeled before we chose to merge the AI with keywords):

| | Right answer in top 5 | MRR |
|---|---|---|
| AI + keywords (what Waypoint uses) | **83%** | **0.77** |
| Keyword search alone | 53% | 0.65 |
| Random order | 10% | 0.12 |

A shuffled-numbers control drops the AI to random, so the test can fail. Failures we found: "acting and performing on stage", "finished a big science project and want recognition", "free college tuition in my state". Limits: English only; the labels were drafted with Claude and checked by us; 60 goals is small.

## Challenges
- Choosing an AI we are allowed to use at our age, and making it fast: first load about 2.5 s, 0.3 s after that.
- Keeping listings honest: we removed a "January 15" date when its only source was a dead page, and write "ask the aid office" instead of guessing.
- A test caught a CSS bug that kept the AI status line on the wrong tab.

## Accomplishments
- A working live demo with no sign-up, and a measured AI with a held-out test and a failure list.
- Tests: 72 unit, 25 Firestore rules, 19 account/Tracker, 512 browser checks in real Chromium, all passing.

## What we learned
Measure before claiming; a small model on the device can beat paying for an API when the users are minors; explain "what to do next", not just "you match".

## What's next
Ticking off application steps in the Tracker (needs a Privacy Policy update first), more listings with a student-checked review process, and more languages for the goal model.

## Built with
JavaScript, HTML, CSS, Firebase (Auth, Firestore, Hosting), Transformers.js, all-MiniLM-L6-v2, Hugging Face, Playwright

## Status (checked 2026-12-30)
Done and verified:
- GitHub repo is **public**, with description, topics, LICENSE, SECURITY.md, CONTRIBUTING.md, issue and PR templates.
- `waypoint-2026.web.app` and `forgehacks-2026.web.app` load and are on Firebase Authentication > Authorized domains (`npm run check:live`: all good).
- Tests pass: 72 unit (`npm run test:unit`); the rules, account and browser suites are described in `CONTRIBUTING.md`.

Still only the team can do:
1. Parent/guardian permission (under 18), if not already given.
2. Upload the demo video (3 minutes or less) and add its link above and on the Devpost page.
3. Check the eval labels (`ai/goals-eval-set.json`, `ai/goals-eval-holdout.json`; drafted with Claude). If any change, rerun `npm --prefix ai run eval` and update the numbers in the README and `index.html`.

Rules while judging (until Jan 3): don't deploy risky changes; keep the live site and the sample student stable.
