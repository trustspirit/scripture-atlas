// The F3 / F4 map layers (js/map/person.js: a person's event badges; js/map/temples.js: the 「성전」 layer),
// fetched the first time one is drawn rather than with the app (review I2): a visitor who opens no person and
// no temple never loads them. The calls keep their order (each waits on its module's one import), and, like the
// rest of the facade, are safe before the style has loaded. sw.js precaches both, so this works offline.
const later = (load) => {
  let p = null;
  return (fn) => {
    if (!p) p = load().catch((err) => { p = null; throw err; });
    p.then(fn).catch((err) => console.error('map update failed', err));
  };
};
const withTemples = later(() => import('./temples.js'));
const withPerson = later(() => import('./person.js'));

/** js/map/temples.js setTemples, once that module is in. */
export function setTemples(map, temples, onClick = null) { withTemples(m => m.setTemples(map, temples, onClick)); }

/** js/map/temples.js setSelectedTemple, once that module is in. */
export function setSelectedTemple(map, id) { withTemples(m => m.setSelectedTemple(map, id)); }

/** js/map/person.js setPersonMarks, once that module is in. */
export function setPersonMarks(map, marks, color, onClick = null) { withPerson(m => m.setPersonMarks(map, marks, color, onClick)); }
