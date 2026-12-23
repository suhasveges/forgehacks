// End-to-end tests for public/js/tracker.js (saved opportunities and application progress),
// running against the local Auth and Firestore emulators with the real firestore.rules.
// Run from the ForgeHacks folder:  npm run test:auth   (see tests/rules/README.md)
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { wipeEmulators } from './emulator-env.js';

const { auth } = await import('../../public/js/firebase.js');
const { signOutUser } = await import('../../public/js/auth.js');
const tracker = await import('../../public/js/tracker.js');
const { createUserWithEmailAndPassword } = await import('firebase/auth');

const OPP = 'tx-stem-scholarship';

beforeEach(async () => {
  await signOutUser();
  await wipeEmulators();
  await createUserWithEmailAndPassword(auth, 'maya@example.com', 'correct-horse-9');
});

const only = async () => {
  const items = await tracker.listSaved();
  assert.equal(items.length, 1);
  return items[0];
};

test('saving an opportunity starts it as "saved", and saving again changes nothing', async () => {
  await tracker.saveOpportunity(OPP);
  const first = await only();
  assert.equal(first.opportunityId, OPP);
  assert.equal(first.status, 'saved');
  assert.deepEqual(first.completedSteps, []);
  await tracker.saveOpportunity(OPP);
  assert.equal((await only()).updatedAt.toMillis(), first.updatedAt.toMillis());
});

test('status, note and checklist steps can be tracked', async () => {
  await tracker.saveOpportunity(OPP);
  await tracker.setStatus(OPP, 'in-progress');
  await tracker.setNote(OPP, '  Ask Ms. Lee for a recommendation letter ');
  await tracker.setStepDone(OPP, 'essay', true);
  await tracker.setStepDone(OPP, 'transcript', true);
  await tracker.setStepDone(OPP, 'essay', false);
  const item = await only();
  assert.equal(item.status, 'in-progress');
  assert.equal(item.note, 'Ask Ms. Lee for a recommendation letter');
  assert.deepEqual(item.completedSteps, ['transcript']);

  await tracker.setNote(OPP, '');
  assert.equal('note' in (await only()), false, 'empty note removes it');
});

test('bad input is refused with a clear error', async () => {
  await tracker.saveOpportunity(OPP);
  assert.throws(() => tracker.setStatus(OPP, 'won'), { code: 'waypoint/invalid-status' });
  assert.throws(() => tracker.setNote(OPP, 'x'.repeat(501)), { code: 'waypoint/note-too-long' });
  assert.throws(() => tracker.saveOpportunity('Not An Id!'), { code: 'waypoint/invalid-id' });
  assert.throws(() => tracker.setStepDone(OPP, 'Bad Step', true), { code: 'waypoint/invalid-id' });
  await assert.rejects(tracker.setNote('never-saved', 'hi'), { code: 'waypoint/not-saved' });
  await assert.rejects(tracker.setStatus('never-saved', 'submitted'), { name: 'WaypointError' });
});

test('a checklist is capped at 20 steps', async () => {
  await tracker.saveOpportunity(OPP);
  for (let i = 0; i < 20; i++) await tracker.setStepDone(OPP, `step-${i}`, true);
  await assert.rejects(tracker.setStepDone(OPP, 'step-20', true), { code: 'waypoint/too-many-steps' });
});

test('list is most-recent first, and unsave removes an item', async () => {
  await tracker.saveOpportunity('first-one');
  await tracker.saveOpportunity('second-one');
  await tracker.setStatus('first-one', 'submitted');
  assert.deepEqual((await tracker.listSaved()).map((i) => i.opportunityId), ['first-one', 'second-one']);
  await tracker.unsaveOpportunity('first-one');
  assert.deepEqual((await tracker.listSaved()).map((i) => i.opportunityId), ['second-one']);
});

test('watchSaved reports changes live', async () => {
  const seen = [];
  let resolveDone;
  const done = new Promise((r) => { resolveDone = r; });
  const stop = tracker.watchSaved((items) => {
    seen.push(items.map((i) => `${i.opportunityId}:${i.status}`).join(','));
    if (items.some((i) => i.status === 'submitted')) resolveDone();
  });
  await tracker.saveOpportunity(OPP);
  await tracker.setStatus(OPP, 'submitted');
  await done;
  stop();
  assert.ok(seen.includes(''), 'starts empty');
  assert.ok(seen.at(-1).includes(`${OPP}:submitted`));
});

test('thumbs up and down: kept, changed, cleared, and a "why" only with a thumbs down', async () => {
  await tracker.setFeedback(OPP, 'down', '  Too far away. I want online ones. ');
  let [item] = await tracker.listFeedback();
  assert.equal(item.opportunityId, OPP);
  assert.equal(item.vote, 'down');
  assert.equal(item.reason, 'Too far away. I want online ones.', 'trimmed');
  await tracker.setFeedback(OPP, 'up', 'ignored');
  [item] = await tracker.listFeedback();
  assert.equal(item.vote, 'up');
  assert.equal('reason' in item, false, 'a thumbs up keeps no "why"');
  await tracker.setFeedback('other-listing', 'down');
  assert.equal((await tracker.listFeedback()).length, 2);
  await tracker.clearFeedback(OPP);
  assert.deepEqual((await tracker.listFeedback()).map((f) => f.opportunityId), ['other-listing']);
  await tracker.clearAllFeedback();
  assert.deepEqual(await tracker.listFeedback(), []);
  assert.throws(() => tracker.setFeedback(OPP, 'meh'), { code: 'waypoint/invalid-vote' });
  assert.throws(() => tracker.setFeedback(OPP, 'down', 'x'.repeat(501)), { code: 'waypoint/reason-too-long' });
  assert.throws(() => tracker.setFeedback('Bad ID!', 'up'), { code: 'waypoint/invalid-id' });
});

test('signed-out calls fail clearly', async () => {
  await signOutUser();
  assert.throws(() => tracker.saveOpportunity(OPP), { code: 'waypoint/signed-out' });
  assert.throws(() => tracker.listSaved(), { code: 'waypoint/signed-out' });
});
