import { test } from 'node:test';
import assert from 'node:assert/strict';
import { snapOf, depthOf, sameSnap, planHistory, BASE_SNAP, refitTrail, clampBack, settleOp } from '../js/core/backstack.js';

const S = (o = {}) => ({ surface: 'map', selectedJourneyId: null, selectedPlaceId: null, player: false, ...o });

test('layers: one per open drawer, card, journey, player and the schematic', () => {
  assert.equal(depthOf(snapOf(S())), 0);
  assert.equal(depthOf(snapOf(S(), true)), 1);
  assert.equal(depthOf(snapOf(S({ selectedPlaceId: 'jerusalem' }))), 1);
  assert.equal(depthOf(snapOf(S({ selectedJourneyId: 'j' }))), 1);
  assert.equal(depthOf(snapOf(S({ selectedJourneyId: 'j', player: true }))), 2);
  assert.equal(depthOf(snapOf(S({ selectedJourneyId: 'j', selectedPlaceId: 'p' }))), 2);
  assert.equal(depthOf(snapOf(S({ surface: 'schematic', selectedPlaceId: 'zarahemla' }))), 2);
  // the player's stop is not a card
  assert.equal(snapOf(S({ selectedJourneyId: 'j', player: true, selectedPlaceId: 'p' })).place, null);
  // a player without a journey is nothing
  assert.equal(depthOf(snapOf(S({ player: true }))), 0);
  assert.ok(sameSnap(snapOf(S()), BASE_SNAP));
});

test('history plan: opening pushes, same depth replaces, closing steps back', () => {
  const base = snapOf(S());
  const card = snapOf(S({ selectedPlaceId: 'a' }));
  assert.deepEqual(planHistory([0], base, base), { op: 'none' });
  assert.deepEqual(planHistory([0], base, card), { op: 'push', trail: [0, 1] });
  // place A → place B: the same entry
  assert.deepEqual(planHistory([0, 1], card, snapOf(S({ selectedPlaceId: 'b' }))), { op: 'replace', trail: [0, 1] });
  // card closed (✕, Esc): back to the bare map entry
  assert.deepEqual(planHistory([0, 1], card, base), { op: 'go', delta: -1, at: 0, trail: [0] });
  // journey → player → a stop's card (player gives way to the card): replaced, so Back goes to the journey
  const pl = snapOf(S({ selectedJourneyId: 'j', player: true }));
  const jc = snapOf(S({ selectedJourneyId: 'j', selectedPlaceId: 'p' }));
  assert.deepEqual(planHistory([0, 1, 2], pl, jc), { op: 'replace', trail: [0, 1, 2] });
});

test('history plan: closing several layers at once steps back over all of them', () => {
  const deep = snapOf(S({ selectedJourneyId: 'j', selectedPlaceId: 'p' }), true); // journey, card, drawer
  // a pick in the drawer that leaves only a card: back to the first entry at least as deep (1)
  assert.deepEqual(planHistory([0, 1, 2, 3], deep, snapOf(S({ selectedPlaceId: 'q' }))), { op: 'go', delta: -2, at: 1, trail: [0, 1] });
  // everything closed: the bare map entry, never below it
  assert.deepEqual(planHistory([0, 1, 2, 3], deep, snapOf(S())), { op: 'go', delta: -3, at: 0, trail: [0] });
});

test('history plan: a layered state never lands on the first entry', () => {
  // the drawer's pick turns the drawer entry into the card's entry
  assert.deepEqual(planHistory([0, 1], snapOf(S(), true), snapOf(S({ selectedPlaceId: 'a' }))), { op: 'replace', trail: [0, 1] });
  // only one entry known (e.g. reloaded): a layered state is pushed over it
  assert.deepEqual(planHistory([0], snapOf(S()), snapOf(S({ selectedJourneyId: 'j' }))), { op: 'push', trail: [0, 1] });
  for (const trail of [[0, 1, 2], [0, 2, 3], [0, 1, 1, 3]]) {
    const plan = planHistory(trail, snapOf(S({ selectedJourneyId: 'j', player: true, selectedPlaceId: null }), true), snapOf(S({ selectedPlaceId: 'x' })));
    assert.ok(plan.op === 'push' || plan.trail.length >= 2, JSON.stringify({ trail, plan }));
    assert.ok(plan.trail[0] === 0);
  }
});

test('a reload refits the trail to what came back, and Back onto older entries opens nothing (review I-1)', () => {
  assert.deepEqual(refitTrail([0, 1, 2, 3], 1), [0, 0, 0, 1]);
  assert.deepEqual(refitTrail([0, 1, 1], 1), [0, 0, 1]);
  assert.deepEqual(refitTrail([0, 1, 2], 2), [0, 1, 2], 'a full restore keeps the trail');
  assert.deepEqual(refitTrail([0, 2], 0), [0, 0]);
  // closing the restored journey steps back to the bare map in one go
  const cur = { ...BASE_SNAP, journey: 'j' };
  const plan = planHistory([0, 0, 0, 1], cur, BASE_SNAP);
  assert.deepEqual([plan.op, plan.delta], ['go', -3]);
  // the entry below remembers the player: Back drops it, and it equals what is open, so Back goes on
  const below = clampBack({ ...BASE_SNAP, journey: 'j', player: true }, cur);
  assert.ok(sameSnap(below, cur));
  assert.deepEqual(clampBack({ ...BASE_SNAP, journey: 'j', list: true }, { ...cur, place: 'p' }), cur);
  assert.deepEqual(clampBack({ ...BASE_SNAP, surface: 'schematic' }, cur), BASE_SNAP);
});

test('a popover over a card (F1) is one layer: opened → push, closed → one step back; Back never reopens it', () => {
  const card = snapOf(S({ selectedPlaceId: 'samaria' }));
  const pop = snapOf(S({ selectedPlaceId: 'samaria' }), false, true);
  assert.equal(depthOf(pop), 2);
  assert.ok(!sameSnap(card, pop));
  assert.deepEqual(planHistory([0, 1], card, pop), { op: 'push', trail: [0, 1, 2] });
  assert.deepEqual(planHistory([0, 1, 2], pop, card), { op: 'go', delta: -1, at: 1, trail: [0, 1] });
  // an event in the popover opens another card: the popover's entry is left, the card's entry rewritten
  assert.deepEqual(planHistory([0, 1, 2], pop, snapOf(S({ selectedPlaceId: 'jerusalem' }))), { op: 'go', delta: -1, at: 1, trail: [0, 1] });
  assert.equal(clampBack(pop, card).pop, false);
});

test('F4 a temple card is one card layer: depth, equality, the player hides it', () => {
  const t = snapOf(S({ selectedTempleId: 'st-george-utah' }));
  assert.equal(t.temple, 'st-george-utah');
  assert.equal(depthOf(t), 1);
  assert.equal(depthOf(snapOf(S({ selectedJourneyId: 'j', selectedTempleId: 't' }))), 2);
  assert.equal(snapOf(S({ selectedJourneyId: 'j', player: true, selectedTempleId: 't' })).temple, null);
  assert.ok(!sameSnap(t, snapOf(S({ selectedTempleId: 'other' }))));
  assert.ok(sameSnap(snapOf(S()), BASE_SNAP));
  assert.deepEqual(planHistory([0], snapOf(S()), t), { op: 'push', trail: [0, 1] });
  assert.deepEqual(planHistory([0, 1], t, snapOf(S())), { op: 'go', delta: -1, at: 0, trail: [0] });
  // temple → place: the same card slot, replaced
  assert.deepEqual(planHistory([0, 1], t, snapOf(S({ selectedPlaceId: 'jerusalem' }))), { op: 'replace', trail: [0, 1] });
  assert.equal(clampBack({ ...BASE_SNAP, temple: 't' }, BASE_SNAP).temple, null);
  assert.equal(clampBack({ ...BASE_SNAP, temple: 't' }, t).temple, 't');
});

test('settleOp: a layer opened while a step back was on its way goes over the entry landed on', () => {
  const card = snapOf({ selectedPlaceId: 'a' });
  // a card's popover closed by the tap that opened the guide (both the popover slot): landed on the card (1)
  assert.equal(settleOp(1, { ...card, pop: true }), 'push');
  // landed on the card with the card still all that is open, or less: the entry is rewritten
  assert.equal(settleOp(1, card), 'replace');
  assert.equal(settleOp(1, BASE_SNAP), 'replace');
  assert.equal(settleOp(undefined, { ...card, pop: true }), 'replace');
});

test('settleOp at the root: Android Back onto the bare map with something opened meanwhile', () => {
  const card = snapOf({ selectedPlaceId: 'a' });
  // landed on the root entry (depth 0, the bare map) while the guide (the popover slot) opened: pushed over it,
  // so the next Back returns to the bare map instead of leaving the app
  assert.equal(settleOp(0, { ...BASE_SNAP, pop: true }), 'push');
  assert.equal(settleOp(0, card), 'push');
  // landed on the root with nothing open: the root entry is rewritten, never pushed (no extra entry at the root)
  assert.equal(settleOp(0, BASE_SNAP), 'replace');
  // no entry of ours (null), or a step that never came: rewritten
  assert.equal(settleOp(null, { ...BASE_SNAP, pop: true }), 'replace');
  assert.equal(settleOp(null, BASE_SNAP), 'replace');
});

test('the stop played is remembered by its entry; the step is nothing while the player is closed', () => {
  const at = (step, player = true) => snapOf(S({ selectedJourneyId: 'j', player, step }));
  assert.equal(at(4).step, 4);
  assert.equal(at(4, false).step, 0);
  assert.ok(!sameSnap(at(4), at(5)));
  assert.equal(planHistory([0, 1, 2], at(4), at(5)).op, 'replace');
  assert.equal(clampBack(at(4), at(9)).step, 4);
  assert.equal(clampBack(at(4), at(0, false)).step, 0);
  const { step, ...old } = at(0);
  assert.ok(sameSnap(old, at(0)), 'an entry from before this version');
});
