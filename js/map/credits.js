// Map credits: one slim line that folds behind an "i" button (a MapLibre control).
import { isMobile } from '../env.js';

// Esri credit lines, shortened from each MapServer's "Copyright Text" (World_Hillshade: "Sources: Esri, Vantor,
// Airbus DS, USGS, NGA, NASA, CGIAR, ..."; World_Imagery: the string below, verbatim). Checked 2026-12.
const ESRI_HILLSHADE = 'Esri, Vantor, USGS';
const ESRI_IMAGERY = 'Source: Esri, Vantor, Earthstar Geographics, and the GIS User Community';

const CREDITS = [
  ['© OpenFreeMap', 'https://openfreemap.org'],
  ['© OpenMapTiles', 'https://www.openmaptiles.org/'],
  ['© OpenStreetMap contributors', 'https://www.openstreetmap.org/copyright'],
  ['Coordinates: OpenBible.info (CC BY 4.0)', 'https://www.openbible.info/geo/'],
  // the era overlay's ancient boundaries (data/overlays/eras.json, ODbL; README "Third-party data")
  ['Ancient boundaries: AWMC (ODbL)', 'https://github.com/AWMC/geodata'],
  ['Natural Earth', 'https://www.naturalearthdata.com/'],
];

const attribs = new WeakMap();

/**
 * Credits (d1: one slim line). All of them show at load; they fold behind the "i" button on the first
 * interaction with the map (pan, zoom, click) and, on phones, after FOLD_MS as well — whichever comes
 * first — leaving "i" + "© OpenStreetMap" in view. "i" always reopens the full list. (The OSMF attribution
 * guidelines allow credits to collapse or fade after they have been shown at load; see the Task 24 report.)
 */
const FOLD_MS = 5000;
export class AttributionToggle {
  onAdd(map) {
    const box = document.createElement('div');
    box.className = 'maplibregl-ctrl atl-attrib is-open';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'atl-attrib__btn';
    btn.setAttribute('aria-expanded', 'true');
    btn.setAttribute('aria-label', '지도 출처 모두 보기');
    btn.textContent = 'i';
    const short = document.createElement('a');
    short.className = 'atl-attrib__short';
    short.href = 'https://www.openstreetmap.org/copyright'; short.target = '_blank'; short.rel = 'noopener';
    short.textContent = '© OpenStreetMap · Esri'; // Esri's hillshade (terrain) or imagery (satellite) is always on
    const panel = document.createElement('p');
    panel.className = 'atl-attrib__text';
    panel.id = 'map-credits';
    btn.setAttribute('aria-controls', panel.id);
    CREDITS.forEach(([label, url], i) => {
      if (i) panel.append(' · ');
      const a = document.createElement('a');
      a.href = url; a.target = '_blank'; a.rel = 'noopener'; a.textContent = label;
      panel.append(a);
    });
    const esri = document.createElement('a');
    esri.href = 'https://server.arcgisonline.com/arcgis/rest/services/Elevation/World_Hillshade/MapServer'; esri.target = '_blank'; esri.rel = 'noopener';
    esri.textContent = ESRI_HILLSHADE;
    panel.append(' · ', esri);
    const show = (open) => {
      panel.hidden = !open;
      short.hidden = open;
      btn.setAttribute('aria-expanded', String(open));
      box.classList.toggle('is-open', open);
    };
    btn.addEventListener('click', () => show(panel.hidden));
    let folded = false;
    const fold = () => {
      if (folded) return;
      folded = true;
      clearTimeout(timer);
      // keep it open while the reader is in it (keyboard focus on a credit link); fold once they leave
      if (!box.contains(document.activeElement) || document.activeElement === btn) { show(false); return; }
      const leave = (e) => {
        if (box.contains(e.relatedTarget)) return;
        box.removeEventListener('focusout', leave);
        show(false);
      };
      box.addEventListener('focusout', leave);
    };
    const timer = isMobile() ? setTimeout(fold, FOLD_MS) : 0;
    map.on('movestart', (e) => { if (e.originalEvent) fold(); });
    map.on('click', fold);
    // the first interaction anywhere in the app counts too (a list click, a key)
    const first = (e) => {
      if (box.contains(e.target)) return;
      document.removeEventListener('pointerdown', first, true);
      document.removeEventListener('keydown', first, true);
      fold();
    };
    document.addEventListener('pointerdown', first, true);
    document.addEventListener('keydown', first, true);
    attribs.set(map, { setSatellite: (on) => {
      esri.textContent = on ? ESRI_IMAGERY : ESRI_HILLSHADE;
    } });
    short.hidden = true;
    box.append(btn, short, panel);
    // wide screens opened on a link (a place, a journey, a person, a temple): the reader came for that view, and the open credits
    // would lie across the cartouche (UI audit, finding 9 / UX 14) — they start folded behind "i"
    if (!isMobile() && /[#&](place|journey|person|temple)=/.test(location.hash)) { folded = true; clearTimeout(timer); show(false); }
    this.box = box;
    return box;
  }
  onRemove() { this.box.remove(); }
}

/** The Esri credit follows the basemap: hillshade (terrain) or imagery (satellite). */
export function setCreditsSatellite(map, on) {
  const at = attribs.get(map);
  if (at) at.setSatellite(on);
}
