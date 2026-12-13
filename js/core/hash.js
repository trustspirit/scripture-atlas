// URL hash deep links: "#view=schematic&place=zarahemla", "#view=schematic&journey=bom-alma-flight",
// "#journey=paul-journey-1" (map is the default view and is left out). Pure, no DOM.

const SURFACES = ['map', 'schematic'];

/** {surface, placeId, journeyId} from a location hash; anything unknown falls back to the map. */
export function parseHash(hash) {
  const params = new URLSearchParams(String(hash || '').replace(/^#/, ''));
  const view = params.get('view');
  return {
    surface: SURFACES.includes(view) ? view : 'map',
    placeId: params.get('place') || null,
    journeyId: params.get('journey') || null,
  };
}

/** Hash for the parts of `state` worth linking to ('' for the plain map). */
export function hashFor(state) {
  const parts = [];
  if (state.surface === 'schematic') parts.push(['view', 'schematic']);
  if (state.selectedJourneyId) parts.push(['journey', state.selectedJourneyId]);
  if (state.selectedPlaceId) parts.push(['place', state.selectedPlaceId]);
  if (!parts.length) return '';
  return `#${parts.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&')}`;
}
