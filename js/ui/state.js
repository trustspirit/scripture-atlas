// Minimal observable store. set() shallow-merges a patch and notifies subscribers.
export function createStore(initial) {
  let state = { ...initial };
  const subs = new Set();
  return {
    get: () => state,
    set(patch) {
      state = { ...state, ...patch };
      for (const fn of [...subs]) fn(state, patch);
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
    selectedPlaceId: null,
    selectedJourneyId: null,
    step: 0,
    view: 'journeys', // index panel tab: 'journeys' | 'places'
    player: false, // journey player open (index collapses to a rail, ruler becomes the player)
    satellite: false,
  };
}
