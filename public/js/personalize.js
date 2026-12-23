// Learning from the student's feedback: thumbs up, thumbs down (with an optional "why"), and saves.
// Pure functions (no page, no network), so tests/unit/personalize.test.js can check them. It runs in
// the browser on the student's own feedback; nothing is sent to any AI service.
//
// learn() turns the feedback into a model of what the student likes. rank() uses it on the matches
// from matching.js: listings like the ones they liked move up, ones like the ones they disliked move
// down, and these are hidden:
//   - a listing they gave a thumbs down,
//   - a listing very like one they gave a thumbs down (same kind, a shared topic, mostly the same
//     topics and format) and not like any they liked,
//   - a listing whose kind, format or topic they said no to in a "why" ("no more internships").
// A listing they saved or gave a thumbs up is never hidden.
// The app learns once per sign-in (js/app-home.js), so matches don't jump around while the student
// is using them; the next visit shows the new picks.
import { OPPORTUNITIES } from './opportunities-data.js';

// Words that point to a topic. Each id is an interest from profile-schema.js, plus 'essay'.
// Used to find a listing's topics (its tags, plus these words in its title and summary)
// and to read the student's "why".
const TOPIC_WORDS = {
  ai: ['ai', 'artificial intelligence', 'machine learning'],
  coding: ['coding', 'code', 'coder', 'programming', 'programmer', 'computer science', 'computing', 'software', 'hackathon', 'hack club', 'apps?', 'cs'],
  robotics: ['robots?', 'robotics'],
  engineering: ['engineering', 'engineers?'],
  math: ['math', 'maths', 'mathematics', 'modeling'],
  science: ['science', 'scientific', 'research', 'biology', 'chemistry', 'physics', 'labs?', 'stem'],
  medicine: ['medicine', 'medical', 'health', 'healthcare', 'doctors?', 'nursing', 'hospitals?'],
  environment: ['environment', 'environmental', 'climate', 'conservation', 'nature', 'ocean', 'water', 'wildlife', 'outdoors'],
  business: ['business', 'marketing'],
  entrepreneurship: ['entrepreneurship', 'entrepreneurs?', 'startups?'],
  finance: ['finance', 'financial', 'investing', 'economics'],
  law: ['law', 'legal', 'lawyers?', 'government', 'civics', 'congress', 'congressional'],
  debate: ['debate', 'speech', 'public speaking'],
  writing: ['writing', 'writers?', 'poetry', 'poems?', 'stories', 'story', 'creative writing'],
  journalism: ['journalism', 'news', 'reporting', 'reporters?'],
  history: ['history', 'historical'],
  languages: ['languages?', 'spanish', 'french', 'chinese', 'german'],
  art: ['art', 'arts', 'artists?', 'drawing', 'painting'],
  design: ['design', 'designers?'],
  music: ['music', 'musicians?', 'singing'],
  theater: ['theater', 'theatre', 'acting', 'drama', 'recitation'],
  film: ['film', 'films', 'video', 'videos', 'documentary', 'movies?'],
  'community-service': ['community service', 'service projects?'],
  leadership: ['leadership', 'leaders?'],
  sports: ['sports?', 'athletics?', 'athletes?'],
  agriculture: ['agriculture', 'farming', 'farms?', '4-h', 'ffa'],
  essay: ['essays?'],
};
const TYPE_WORDS = {
  scholarship: ['scholarships?', 'grants?', 'financial aid'],
  competition: ['competitions?', 'contests?', 'challenges?', 'competing'],
  internship: ['internships?', 'interns?', 'jobs?', 'work experience'],
  community: ['volunteering', 'volunteers?', 'volunteer work'],
};
const FORMAT_WORDS = {
  online: ['online', 'remote', 'remotely', 'virtual', 'virtually', 'from home'],
  'in-person': ['in person', 'in-person', 'far away', 'too far', 'travel', 'traveling', 'commute', 'location'],
  mail: ['mail', 'mailing', 'by mail'],
};

const wordRe = (words) => new RegExp(`(?:^|[^a-z0-9])(?:${words.map((w) => w.replace(/[-]/g, '\\-').replace(/ /g, '\\s+')).join('|')})(?=$|[^a-z0-9])`, 'i');
const TOPIC_RES = Object.entries(TOPIC_WORDS).map(([id, w]) => [`topic:${id}`, wordRe(w)]);
const TYPE_RES = Object.entries(TYPE_WORDS).map(([id, w]) => [`type:${id}`, wordRe(w)]);
const FORMAT_RES = Object.entries(FORMAT_WORDS).map(([id, w]) => [`format:${id}`, wordRe(w)]);
const ALL_RES = [...TOPIC_RES, ...TYPE_RES, ...FORMAT_RES];

// A listing's features: 'type:...', 'format:...' and its 'topic:...'s.
const featureCache = new WeakMap();
export function features(o) {
  if (featureCache.has(o)) return featureCache.get(o);
  const text = `${o.title} ${o.summary || ''}`;
  const steps = [...(o.steps || []).map((s) => s.text), ...(o.requirements || [])].join(' ');
  const topics = new Set((o.tags || []).map((t) => `topic:${t}`));
  for (const [f, re] of TOPIC_RES) if (re.test(text)) topics.add(f);
  if (TOPIC_RES.find(([f]) => f === 'topic:essay')[1].test(steps)) topics.add('topic:essay');
  const out = { type: `type:${o.type}`, format: `format:${o.format}`, topics };
  out.all = [out.type, out.format, ...topics];
  featureCache.set(o, out);
  return out;
}

// Topics that most listings of a kind share (60% or more) (nearly all volunteering is "community service") say
// little about what makes one listing different, so "very like" leaves them out.
let common = null;
function commonTopics(type) {
  if (!common) {
    common = {};
    for (const t of new Set(OPPORTUNITIES.map((o) => o.type))) {
      const ofType = OPPORTUNITIES.filter((o) => o.type === t);
      const counts = {};
      for (const o of ofType) for (const f of features(o).topics) counts[f] = (counts[f] || 0) + 1;
      common[t] = new Set(Object.keys(counts).filter((f) => counts[f] / ofType.length >= 0.6));
    }
  }
  return common[type] || new Set();
}
const telling = (o) => [...features(o).topics].filter((t) => !commonTopics(o.type).has(t));

// Two listings are very alike when they are the same kind, share a telling topic, and most of
// their telling topics and their format are the same (shared over all, at least half).
const SIMILAR = 0.5;
function veryLike(a, b) {
  if (a.type !== b.type) return false;
  const ta = telling(a);
  const tb = new Set(telling(b));
  if (!ta.some((t) => tb.has(t))) return false;
  const sa = new Set([features(a).format, ...ta]);
  const sb = new Set([features(b).format, ...tb]);
  const shared = [...sa].filter((x) => sb.has(x)).length;
  return shared / (sa.size + sb.size - shared) >= SIMILAR;
}

// Reads a "why" into feature weights: + for what the student wants, - for what they don't.
// "No more internships, I want coding instead" -> { 'type:internship': -3, 'topic:coding': +3 }.
// A part with no clear word for or against counts a little against (it came with a thumbs down).
const NEGATIVE = /\b(no|not|don'?t|do not|doesn'?t|didn'?t|never|hate|hated|dislike|less|fewer|stop|without|avoid|can'?t|cannot|won'?t|isn'?t|aren'?t|wasn'?t|boring|nothing|none|neither|nor|tired of|sick of|too (?:far|hard|long|much|many|expensive|young|old|competitive|difficult|early|late|soon|boring|big|small))\b/i;
const POSITIVE = /\b(want|wants|more|like|love|prefer|interested|wish|looking for|rather|instead|enjoy|need|into|please|focus)\b/i;
export function readReason(text) {
  const weights = {};
  if (typeof text !== 'string' || !text.trim()) return weights;
  // A kind named with a topic or format ("no art scholarships") is about that topic or format;
  // the kind on its own counts only a little, so it doesn't hide every scholarship.
  const add = (part, sign) => {
    const found = ALL_RES.filter(([, re]) => re.test(part)).map(([f]) => f);
    const narrow = found.some((f) => !f.startsWith('type:'));
    for (const f of found) weights[f] = (weights[f] || 0) + (narrow && f.startsWith('type:') ? Math.sign(sign) : sign);
  };
  // "X instead of Y" / "X rather than Y" / "X over Y": X is wanted, Y is not.
  const parts = text.toLowerCase().split(/[.!?;,\n]+|\b(?:and|but|or|so|also|though|although|because|plus)\b/);
  for (const raw of parts) {
    const part = raw.trim();
    if (!part) continue;
    // "rather X than Y" and "more X than Y" too.
    const than = /\b(?:rather|more|better)\b/.test(part) ? '|than' : '';
    const swap = part.split(new RegExp(`\\b(?:instead of|rather than|over${than})\\b`));
    if (swap.length > 1) {
      add(swap[0], 3);
      swap.slice(1).forEach((p) => add(p, -3));
    } else if (NEGATIVE.test(part)) add(part, -3);
    else if (POSITIVE.test(part)) add(part, 3);
    else add(part, -1);
  }
  return weights;
}

// feedback: [{ opportunityId, vote: 'up' | 'down', reason? }]; savedIds: ids the student saved.
export function learn({ feedback = [], savedIds = [] } = {}, list = OPPORTUNITIES) {
  const byId = new Map(list.map((o) => [o.id, o]));
  const liked = new Set(savedIds);
  const disliked = new Set();
  const said = {}; // feature -> weight from what the student wrote
  for (const f of feedback) {
    if (f.vote === 'up') liked.add(f.opportunityId);
    if (f.vote === 'down') {
      disliked.add(f.opportunityId);
      for (const [k, v] of Object.entries(readReason(f.reason))) said[k] = (said[k] || 0) + v;
    }
  }
  for (const id of disliked) liked.delete(id);
  // Feature weights from the listings themselves: topics count most, kind and format a little.
  const weights = { ...said };
  const nudge = (o, sign) => {
    const f = features(o);
    weights[f.type] = (weights[f.type] || 0) + sign * 0.5;
    weights[f.format] = (weights[f.format] || 0) + sign * 0.5;
    for (const t of f.topics) weights[t] = (weights[t] || 0) + sign;
  };
  const likedList = [...liked].map((id) => byId.get(id)).filter(Boolean);
  const dislikedList = [...disliked].map((id) => byId.get(id)).filter(Boolean);
  likedList.forEach((o) => nudge(o, 1));
  dislikedList.forEach((o) => nudge(o, -1));
  return { liked, disliked, likedList, dislikedList, said, weights };
}

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

// How much the student's feedback moves a listing up (+) or down (-), from -6 to 6.
export function bonus(o, model) {
  return clamp(features(o).all.reduce((n, f) => n + (model.weights[f] || 0), 0), -6, 6);
}

export function isHidden(o, model) {
  if (model.liked.has(o.id)) return false;
  if (model.disliked.has(o.id)) return true;
  // Something they said no to in a "why": its kind, how it runs, or one of its topics.
  if (features(o).all.some((f) => (model.said[f] || 0) <= -3)) return true;
  return model.dislikedList.some((d) => veryLike(o, d)) && !model.likedList.some((l) => veryLike(o, l));
}

// The matches from findMatches(), minus the hidden ones, best fit first after the feedback.
export function rank(matches, model) {
  if (!model) return matches;
  return matches
    .filter((m) => !isHidden(m, model))
    .map((m) => ({ m, s: m.score + bonus(m, model) }))
    .sort((a, b) => b.s - a.s || (a.m.dueIn ?? Infinity) - (b.m.dueIn ?? Infinity) || a.m.title.localeCompare(b.m.title))
    .map(({ m }) => m);
}
