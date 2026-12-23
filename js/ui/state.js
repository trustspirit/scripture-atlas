// The app's store: state, its subscribers and its actions, and nothing else. Its writer is private —
// what createStore returns is a read-only view (`get`, `subscribe`) and `act`, the one dispatcher
// (js/core/actions.js), so the flow is one way by construction: UI → act.* → store → subscribers.
// The state handed out is frozen (its Sets read-only views, its arrays frozen), and so is the patch each
// subscriber is handed: a view can read them, never change them.
// `normalize(next, patch, prev)` may return an extra patch that is merged before anyone is notified
// (used for rules such as "a schematic journey shows the schematic view").
import { bindActions } from '../core/actions.js';

/**
 * A read-only view of a Set (the store's collections): has, size and iteration, nothing else. It is not a
 * Set and holds its Set in a private field, so not even Set.prototype.add.call(view, x) can reach it (that
 * throws: the view is no Set). `new Set(view)` makes a changeable copy, as an action does.
 */
export class ReadonlySet {
  #set;
  /** @param {Iterable<any>} [values] */
  constructor(values = []) {
    this.#set = new Set(values);
    Object.freeze(this);
  }
  get size() { return this.#set.size; }
  /** @param {any} value */
  has(value) { return this.#set.has(value); }
  keys() { return this.#set.keys(); }
  values() { return this.#set.values(); }
  entries() { return this.#set.entries(); }
  /** @param {(value: any, key: any, set: ReadonlySet) => void} fn @param {any} [thisArg] */
  forEach(fn, thisArg) { for (const v of this.#set) fn.call(thisArg, v, v, this); }
  [Symbol.iterator]() { return this.#set.values(); }
  get [Symbol.toStringTag]() { return 'ReadonlySet'; }
}

/** A patch's values made read-only: Sets become ReadonlySets, arrays are frozen. */
function seal(patch) {
  const out = {};
  for (const [k, v] of Object.entries(patch)) {
    out[k] = v instanceof Set ? new ReadonlySet(v)
      : Array.isArray(v) ? Object.freeze(v) : v;
  }
  return out;
}

/**
 * @param {object} initial
 * @param {{ normalize?: (next: any, patch: any, prev: any) => (object | null) }} [opts]
 */
export function createStore(initial, { normalize } = {}) {
  let state = Object.freeze(seal(initial));
  const subs = new Set();
  const set = (patch) => {
    const prev = state;
    const own = seal(patch);
    let next = { ...state, ...own };
    let full = own;
    const extra = normalize ? normalize(next, own, prev) : null;
    if (extra) { const more = seal(extra); next = { ...next, ...more }; full = { ...own, ...more }; }
    state = Object.freeze(next);
    // every subscriber is handed the same patch: frozen, so none can change what the next one reads
    Object.freeze(full);
    for (const fn of [...subs]) fn(state, full);
  };
  return Object.freeze({
    get: () => state,
    subscribe(fn) {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    act: bindActions({ get: () => state, set }),
  });
}

export function initialState(ds) {
  return {
    collections: new Set(ds.collections.map(c => c.id)),
    yearRange: null,
    query: '',
    // the search is in use (typed, not yet picked from): its results show, over an open journey too, and it
    // filters the map's markers; after a pick the text stays and filters only the list (UI audit, UX 4–5)
    queryLive: false,
    queryKind: null, // the one kind of result shown: 'journeys' | 'places' | 'people' (a tab pressed during a search); null: every kind
    selectedPlaceId: null,
    selectedJourneyId: null,
    step: 0,
    view: 'journeys', // index panel tab: 'journeys' | 'places' | 'people'
    player: false, // journey player open (index collapses to a rail, ruler becomes the player)
    satellite: false,
    eras: false, // era overlay (ancient boundaries) on the map (Task 32)
    eraChoice: 'auto', // 'auto' (follow the journey / ruler) or an era id from data/overlays/eras.json
    dwellByText: false, // autoplay stays longer on a stop with a longer text (js/core/journey.js stayMs)
    surface: 'map', // 'map' | 'schematic' (Book of Mormon text-derived schematic)
    bridge: null, // journey id while the Lehi sea crossing continues on the schematic
    playerHold: false, // open the player paused (returning over the bridge)
    intro: false, // first-visit start panel in the index (what you can do here)
    detail: 0, // bumped whenever card-only detail arrives (js/core/load.js createDetailLoader)
    cardFocus: null, // {kind: 'hymn' | 'saints' | 'event', id}: the card section a search pick or an old link scrolls to
    temples: false, // F4 「성전」 layer on the map; js/ui/prefs.js starts it on (owner 12-18) unless the reader turned it off
    selectedTempleId: null, // F4 the open temple card (data/temples.json id)
    selectedPersonId: null, // F3 the open person (data/people.json id): their card in the index, their events on the map
    personStep: 0, // F3 the person's event shown (index into core/people.js personStops)
    stacked: 0, // F3 the open person or journey was opened over what it replaced (a name in a card, a journey on a person card): the depth it sits on (core/backstack.js snapOf), so it is a Back entry of its own and Back returns there
    personFilters: null, // F3 the eras and year range set aside while a person is open ({collections, yearRange})
  };
}
