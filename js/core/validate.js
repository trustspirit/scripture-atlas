const isYear = y => Number.isInteger(y) && y !== 0;

function checkYears(errs, label, year) {
  if (!Array.isArray(year) || year.length !== 2 || !year.every(isYear)) {
    errs.push(`invalid year in ${label}`);
  } else if (year[0] > year[1]) {
    errs.push(`year start after end in ${label}`);
  }
}

export function validate(ds) {
  const errs = [];
  const collectionIds = new Set(ds.collections.map(c => c.id));
  const placeIds = new Set(ds.places.map(p => p.id));
  const seen = new Set();

  const checkId = id => {
    if (seen.has(id)) errs.push(`duplicate id: ${id}`);
    seen.add(id);
  };
  const checkSources = (id, sources) => {
    if (!Array.isArray(sources) || sources.length === 0) errs.push(`no sources: ${id}`);
  };
  const checkPlace = (pid, kind, id) => {
    if (!placeIds.has(pid)) errs.push(`unknown place: ${pid} in ${kind} ${id}`);
  };
  const checkCollection = (cid, kind, id) => {
    if (!collectionIds.has(cid)) errs.push(`unknown collection: ${cid} in ${kind} ${id}`);
  };

  for (const c of ds.collections) checkId(c.id);

  for (const p of ds.places) {
    checkId(p.id);
    checkSources(p.id, p.sources);
    if (p.coord !== null) {
      const ok = Array.isArray(p.coord) && p.coord.length === 2 && p.coord.every(Number.isFinite)
        && Math.abs(p.coord[0]) <= 180 && Math.abs(p.coord[1]) <= 90;
      if (!ok) errs.push(`invalid coord in place ${p.id}`);
    }
    if (p.certainty === 'unknown' && p.coord !== null) errs.push(`unknown certainty must have null coord: ${p.id}`);
    if (p.certainty !== 'unknown' && p.coord === null) errs.push(`null coord requires unknown certainty: ${p.id}`);
  }

  for (const e of ds.events) {
    checkId(e.id);
    checkSources(e.id, e.sources);
    checkPlace(e.placeId, 'event', e.id);
    checkCollection(e.collection, 'event', e.id);
    checkYears(errs, `event ${e.id}`, e.year);
  }

  for (const j of ds.journeys) {
    checkId(j.id);
    checkSources(j.id, j.sources);
    checkCollection(j.collection, 'journey', j.id);
    checkYears(errs, `journey ${j.id}`, j.year);
    for (const s of j.stops || []) checkPlace(s.placeId, 'journey', j.id);
  }

  for (const h of ds.hymns) {
    checkId(h.id);
    checkSources(h.id, h.sources);
    for (const hp of h.places || []) checkPlace(hp.placeId, 'hymn', h.id);
  }

  for (const c of ds.saints) {
    checkId(c.id);
    checkSources(c.id, c.sources);
    checkYears(errs, `saints ${c.id}`, c.year);
    for (const pid of c.placeIds || []) checkPlace(pid, 'saints', c.id);
  }

  return errs;
}
