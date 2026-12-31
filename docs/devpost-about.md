## Inspiration
Most students only find the opportunities their school or friends already know about. The real ones are scattered across hundreds of sites, and many "scholarship" sites are scams. We are high school students, and we wanted one place with real, checked listings and a clear answer to "does this fit me, and what do I do next?"

## What it does
Waypoint matches students to **124 real opportunities** (74 scholarships and grants, 17 competitions, 16 internships, 17 volunteering). Each one was read on its official page. 48 are national, and the rest are each state's and DC's own programs.

- **Why you match:** every card lists the rules you meet, the ones Waypoint can't check from your profile, the steps to apply, and the deadline quoted from the official page.
- **Closest to my goals (the AI):** write a goal in your own words, like "I want to build robots that help clean up the environment". An AI model running in your browser puts the closest opportunities first and names the topics that made them close.
- **Within reach:** what you're exactly one step away from (a later grade, an older age, or a GPA up to 0.3 higher). It never suggests what you can't change, like your state.
- **Tracker and calendar** for deadlines, thumbs up/down that hide similar listings, search, sort by difficulty or skill, light and dark mode, and a guided tour.
- **Safe for students:** 13 and older, Terms and Privacy Policy, every database rule tested, no ads, no tracking.

**Try it with no account:** open https://waypoint-2026.web.app and press **Try it as a sample student**, then press **Sort Alex's matches by this goal** in the yellow banner.

## How we built it
Plain HTML, CSS and JavaScript (no build step), with Firebase Authentication, Firestore and Hosting on the free plan.

**The AI runs on the student's device.** The sentence-embedding model all-MiniLM-L6-v2 (8-bit, about 23 MB, Apache-2.0) runs in a Web Worker with Transformers.js. Every listing was turned into numbers ahead of time (83 KB), so the browser only has to embed the goal. That order is merged with keyword search using reciprocal rank fusion. The rules still decide who can apply; the AI only orders and explains.

**Why on the device:** Gemini, Groq and OpenRouter require developers to be 18+, and Gemini bars apps used by under-18s. Waypoint's users and builders are teenagers, so a hosted AI API was not allowed. On-device also means no API key to leak, no cost, and the goal a student writes is never sent to an AI service.

A script checks every listing's official page for dead links, passed deadlines and scam signs (fees, "guaranteed" awards, bank details).

## How well the AI works
We wrote 60 goals the way a student would and marked which listings fit each one. Twenty were held out and labeled *before* we chose to merge the AI with keywords. Each goal is ranked against the 50 to 53 listings open in its state. On the held-out goals, how often a right answer is in the top 5:

- **AI + keywords (what Waypoint uses): 83%** (MRR 0.77)
- Keyword search alone: 53% (MRR 0.65)
- Random order: 10% (MRR 0.12)

As a check that the test can fail, giving each listing another listing's numbers drops the AI to random (8 to 11%). **Where it fails:** "acting and performing on stage", "finished a big science project and want recognition", "free college tuition in my state". It only knows English, 60 goals is a small test, and the goals were drafted with Claude (our AI coding assistant) and checked by us. Run it yourself with `npm --prefix ai run eval`.

## Challenges
- Finding an AI we're allowed to use at our age, and making it fast: the first use downloads the model (about 2.5 s), then 0.3 s.
- Keeping listings honest. When a scholarship's only source for a date was a dead page, we removed the date and told students to ask the aid office instead of guessing.
- Making a test that can fail. A browser test caught a CSS bug that left the AI's status line showing on the wrong tab.

## Accomplishments we're proud of
A live demo anyone can try without signing up, an AI we measured honestly (with a held-out set and a failure list), and tests that pass: 72 unit, 25 database-rules, 19 account, and 512 browser checks in a real Chromium.

## What we learned
Measure before you claim. A small model on the device can beat a paid API when your users are minors. And "what should I do next" matters more than "you match".

## What's next
Ticking off application steps in the Tracker (needs a Privacy Policy update first), a student-checked review process for new listings, and more languages for the goal model.
