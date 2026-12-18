// The map as the rest of the app sees it: the one module js/ui and js/main.js import from js/map. Everything
// here takes the MapLibre map first and is safe to call before its style has loaded (updates queue until
// then). The modules behind it (map.js, places.js, events.js, journey.js, camera.js, bridge.js, eras.js,
// chrome.js, tiles.js, temples.js, person.js) are the map's own.
export { createMap, setSatellite } from './map.js';
export { setPlaces, setSelectedPlace, setPlaceFocus } from './places.js';
export { onJourneyStopClick } from './events.js';
export { setJourney, setJourneyBadges, setJourneyCurrent, setJourneyProgress, setJourneyTravel } from './journey.js';
export { fitTo, relativePadding } from './camera.js';
export { setCrossing, setPortal } from './bridge.js';
export { setEraOverlay } from './eras.js';
export { setTemples, setSelectedTemple } from './temples.js';
export { setPersonMarks } from './person.js';
export { mountChrome } from './chrome.js';
export { watchTiles } from './tiles.js';
