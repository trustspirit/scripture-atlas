// Minimal observable store. set() shallow-merges a patch and notifies subscribers.
// `normalize(next, patch, prev)` may return an extra patch that is merged before anyone is notified
// (used for rules such as "a schematic journey shows the schematic view").
export function createStore(initial, { normalize } = {}) {
  let state = { ...initial };
  const subs = new Set();
  return {
    get: () => state,
    set(patch) {
      const prev = state;
      let next = { ...state, ...patch };
      let full = patch;
      const extra = normalize ? normalize(next, patch, prev) : null;
      if (extra) { next = { ...next, ...extra }; full = { ...patch, ...extra }; }
      state = next;
      for (const fn of [...subs]) fn(state, full);
    },
    subscribe(fn) {
      subs.add(fn);
      return () => subs.delete(fn);
    },
  };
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
