// The app's store: state, its subscribers and its actions, and nothing else. Its writer is private —
// what createStore returns is a read-only view (`get`, `subscribe`) and `act`, the one dispatcher
// (js/core/actions.js), so the flow is one way by construction: UI → act.* → store → subscribers.
// The state handed out is frozen (its Sets read-only, its arrays frozen): a view can read it, never change it.
// `normalize(next, patch, prev)` may return an extra patch that is merged before anyone is notified
// (used for rules such as "a schematic journey shows the schematic view").
import { bindActions } from '../core/actions.js';

/** A Set that cannot change after it is made (the store's collections). */
export class ReadonlySet extends Set {
  /** @param {Iterable<any>} [values] */
  constructor(values = []) {
    super();
    for (const v of values) Set.prototype.add.call(this, v);
    Object.freeze(this);
  }
  /** @param {any} _value @returns {any} */
  add(_value) { throw new TypeError('read-only state: change it through an action'); }
  /** @param {any} _value @returns {any} */
  delete(_value) { throw new TypeError('read-only state: change it through an action'); }
  /** @returns {any} */
  clear() { throw new TypeError('read-only state: change it through an action'); }
}

/** A patch's values made read-only: Sets become ReadonlySets, arrays are frozen. */
function seal(patch) {
  const out = {};
  for (const [k, v] of Object.entries(patch)) {
    out[k] = v instanceof Set && !(v instanceof ReadonlySet) ? new ReadonlySet(v)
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
    selectedPlaceId: null,
    selectedJourneyId: null,
    step: 0,
    view: 'journeys', // index panel tab: 'journeys' | 'places'
    player: false, // journey player open (index collapses to a rail, ruler becomes the player)
    satellite: false,
    eras: false, // era overlay (ancient boundaries) on the map (Task 32)
    eraChoice: 'auto', // 'auto' (follow the journey / ruler) or an era id from data/overlays/eras.json
    surface: 'map', // 'map' | 'schematic' (Book of Mormon text-derived schematic)
    bridge: null, // journey id while the Lehi sea crossing continues on the schematic
    playerHold: false, // open the player paused (returning over the bridge)
    intro: false, // first-visit start panel in the index (what you can do here)
    detail: 0, // bumped whenever card-only detail arrives (js/core/load.js createDetailLoader)
  };
}
