# Builds data/overlays/eras.json: approximate ancient boundaries for the era overlay (Task 32).
#
# Inputs (downloaded once, not committed):
#   AWMC geodata (ODbL 1.0) https://github.com/AWMC/geodata — Cultural-Data/political_shading:
#     persian_extent/extent_of_the_persian_empire.geojson, herod/herods_kingdom.geojson
#   Natural Earth 1:10m land + lakes (public domain) https://www.naturalearthdata.com/
# Hand-traced outlines below (lng, lat) follow public-domain plates of William R. Shepherd,
# Historical Atlas (1911; scans courtesy of the University of Texas Libraries, Wikimedia Commons):
#   pl. 5 (Assyrian Empire 750–625 B.C.), pl. 6–7 insets B–D (tribes, David and Solomon, later kings) and
#   main map (Palestine in New Testament times), pl. 8 (Oriental empires about 600 B.C.), pl. 20 (Asia Minor
#   under the Greeks and Romans); which entities to show and their Korean names follow the Church's
#   Bible Maps 3–8, 11 and 13 (?lang=kor). Outlines are drawn loosely over the sea and clipped to land.
#
# usage (needs shapely 2): python3 scripts/build-eras.py <awmc-dir> <natural-earth-dir> data/overlays/eras.json
# The file's other keys (eras, license, attribution) are kept; only `features` is rewritten.
import json, sys
from shapely.geometry import shape, mapping, Polygon, MultiPolygon, box, Point
from shapely.geometry.polygon import orient
from shapely.ops import unary_union, polylabel

AWMC, NE, OUT = sys.argv[1], sys.argv[2], sys.argv[3]

def load(path):
    return [shape(f['geometry']) for f in json.load(open(path))['features']]

LAND = unary_union([g for g in load(f'{NE}/land10.geojson') if g.intersects(box(-12, 10, 90, 50))]).intersection(box(-12, 10, 90, 50))
# Only the two lakes the Holy Land maps show are cut out; other lake holes would ring the washes with noise.
LAKES = unary_union([shape(f['geometry']) for f in json.load(open(f'{NE}/lakes10.geojson'))['features']
                     if f['properties'].get('name') in ('Dead Sea', 'Sea of Galilee')])
EARTH = LAND.difference(LAKES)

def P(*pts):
    return Polygon(pts)

# ---- hand-traced outlines -------------------------------------------------------------------------
# Each era: list of (name, outline, options). Earlier entries win where outlines overlap.
TRIBES = [
    ('아셀', P((34.8, 32.9), (34.9, 32.83), (35.1, 32.72), (35.2, 32.85), (35.25, 33.0), (35.35, 33.2), (35.45, 33.45), (35.5, 33.62), (35.3, 33.7), (35.0, 33.3))),
    ('납달리', P((35.25, 33.0), (35.2, 32.85), (35.35, 32.78), (35.5, 32.72), (35.53, 32.8), (35.62, 32.9), (35.64, 33.1), (35.62, 33.22), (35.55, 33.35), (35.45, 33.45), (35.35, 33.2))),
    ('스불론', P((35.1, 32.72), (35.18, 32.65), (35.3, 32.65), (35.42, 32.7), (35.5, 32.72), (35.35, 32.78), (35.2, 32.85))),
    ('잇사갈', P((35.18, 32.65), (35.25, 32.52), (35.4, 32.45), (35.57, 32.45), (35.58, 32.71), (35.5, 32.72), (35.42, 32.7), (35.3, 32.65))),
    ('므낫세', P((34.6, 32.85), (34.9, 32.83), (35.1, 32.72), (35.18, 32.65), (35.25, 32.52), (35.4, 32.45), (35.57, 32.45), (35.56, 32.15), (35.35, 32.12), (35.15, 32.15), (34.95, 32.2), (34.6, 32.2))),
    ('에브라임', P((34.6, 32.2), (34.95, 32.2), (35.15, 32.15), (35.35, 32.12), (35.56, 32.15), (35.55, 31.98), (35.35, 31.95), (35.2, 31.93), (35.0, 31.98), (34.85, 32.05), (34.6, 32.05))),
    ('베냐민', P((35.0, 31.98), (35.2, 31.93), (35.35, 31.95), (35.55, 31.98), (35.56, 31.78), (35.4, 31.78), (35.23, 31.765), (35.1, 31.8), (35.05, 31.88))),
    ('단', P((34.5, 32.05), (34.85, 32.05), (35.0, 31.98), (35.05, 31.88), (35.1, 31.8), (34.95, 31.75), (34.75, 31.75), (34.4, 31.95))),
    ('시므온', P((34.2, 31.3), (34.6, 31.4), (34.95, 31.35), (35.1, 31.2), (35.0, 30.9), (34.7, 30.75), (34.35, 30.95))),
    ('유다', P((34.4, 31.95), (34.75, 31.75), (34.95, 31.75), (35.1, 31.8), (35.23, 31.765), (35.4, 31.78), (35.58, 31.78), (35.55, 31.4), (35.45, 31.0), (35.3, 30.6), (35.0, 30.5), (34.6, 30.65), (34.25, 31.2), (34.1, 31.4))),
    ('르우벤', P((35.5, 31.45), (35.95, 31.45), (36.05, 31.8), (35.85, 31.88), (35.6, 31.9), (35.57, 31.78))),
    ('갓', P((35.55, 31.9), (35.85, 31.88), (36.05, 31.8), (36.15, 32.05), (36.0, 32.3), (35.6, 32.35))),
    ('므낫세', P((35.6, 32.35), (36.0, 32.3), (36.15, 32.05), (36.4, 32.4), (36.45, 32.9), (36.1, 33.2), (35.85, 33.2), (35.68, 32.95), (35.66, 32.85), (35.62, 32.65))),
    ('단', P((35.55, 33.36), (35.62, 33.22), (35.75, 33.2), (35.8, 33.33), (35.66, 33.43))),
]

UNITED = [
    ('다윗과 솔로몬 제국', P((34.2, 31.6), (34.1, 31.2), (34.25, 31.0), (34.4, 30.5), (34.5, 30.2), (34.85, 29.7), (34.95, 29.45), (35.1, 29.4), (35.4, 29.9), (35.8, 30.4), (36.3, 31.0), (36.9, 31.6), (37.7, 32.3), (38.2, 32.9), (38.5, 33.6), (39.0, 34.2), (39.4, 34.6), (39.3, 35.3), (38.7, 35.85), (38.1, 36.05), (37.6, 35.8), (37.0, 35.3), (36.7, 35.0), (36.4, 34.6), (36.1, 34.1), (35.8, 33.6), (35.6, 33.3), (35.35, 33.12), (35.1, 33.1), (34.8, 33.1), (34.6, 32.4))),
]

ISRAEL_N = P((34.95, 32.85), (35.2, 32.95), (35.35, 33.2), (35.55, 33.35), (35.72, 33.32), (35.95, 33.1), (36.1, 32.7), (36.05, 32.2), (35.98, 31.7), (35.95, 31.45), (35.55, 31.45), (35.6, 31.76), (35.45, 31.85), (35.3, 31.88), (35.1, 31.9), (34.95, 32.0), (34.75, 32.05), (34.5, 32.1), (34.7, 32.6), (34.8, 32.9))
JUDAH = P((34.95, 32.0), (34.86, 31.78), (34.83, 31.5), (34.73, 31.3), (34.55, 31.05), (34.45, 30.6), (34.9, 30.35), (35.2, 30.3), (35.42, 30.75), (35.45, 31.05), (35.62, 31.5), (35.6, 31.76), (35.45, 31.85), (35.3, 31.88), (35.1, 31.9))
# Philistia (블레셋, Bible Map 4): the coast from Joppa to Gaza, independent of Judah after the division
PHILISTIA = P((34.75, 32.05), (34.95, 32.0), (34.86, 31.78), (34.83, 31.5), (34.73, 31.3), (34.55, 31.05), (34.3, 31.1), (34.0, 31.3), (34.4, 32.1))
DIVIDED = [
    ('북이스라엘', ISRAEL_N),
    ('블레셋', PHILISTIA, {'kind': 'other'}),
    ('유다', JUDAH),
]

ASSYRIA = [
    ('유다', JUDAH, {'kind': 'other'}),
    ('앗수르 제국', P((34.7, 36.75), (34.9, 37.2), (35.8, 37.6), (36.8, 38.1), (38.3, 38.6), (39.6, 38.9), (41.0, 38.9), (42.5, 38.6), (43.6, 38.0), (44.8, 37.4), (45.6, 36.6), (46.3, 35.6), (46.6, 34.6), (47.2, 33.7), (47.6, 32.6), (48.2, 31.4), (48.5, 30.2), (48.8, 29.7), (47.8, 29.6), (46.8, 30.3), (45.5, 31.0), (44.2, 31.6), (43.2, 32.2), (41.8, 33.2), (40.3, 33.9), (39.0, 33.6), (38.0, 32.8), (37.4, 31.9), (36.6, 30.9), (35.9, 30.0), (35.2, 29.4), (34.9, 29.45), (34.6, 30.2), (34.3, 30.8), (34.1, 31.3), (34.3, 31.9), (34.7, 32.8), (35.0, 33.8), (35.6, 34.8), (35.7, 35.8), (35.6, 36.5), (35.0, 36.6)), {'at': (41.2, 36.0)}),
]

BABYLON = [
    ('신바빌로니아 제국', P((48.6, 30.0), (47.8, 31.5), (46.6, 32.8), (45.6, 33.8), (44.6, 35.0), (43.6, 36.0), (43.2, 36.4), (42.2, 37.0), (40.5, 37.3), (39.0, 37.4), (37.8, 37.4), (36.7, 37.0), (36.2, 36.6), (35.8, 36.4), (35.5, 35.5), (35.0, 34.0), (34.6, 33.0), (34.2, 31.8), (33.9, 31.3), (33.8, 31.0), (34.3, 30.5), (34.9, 29.4), (35.6, 30.0), (36.5, 30.8), (37.6, 31.6), (38.8, 32.6), (40.2, 33.4), (41.6, 32.9), (43.0, 31.9), (44.3, 31.0), (45.6, 30.3), (46.6, 29.9), (47.6, 29.6), (48.8, 29.6)), {'at': (44.5, 32.3)}),
]

# Herod's kingdom (AWMC) bounds the Roman-era regions of the Holy Land; the Decapolis lies partly outside it.
HEROD = unary_union(load(f'{AWMC}/herods_kingdom.geojson')).buffer(0.01).buffer(-0.01)
CHRIST = [
    ('갈릴리', P((35.08, 32.98), (35.25, 33.1), (35.45, 33.25), (35.6, 33.2), (35.62, 33.0), (35.55, 32.88), (35.52, 32.72), (35.5, 32.62), (35.3, 32.6), (35.15, 32.65), (35.05, 32.75)), {'clip': 'herod'}),
    ('사마리아', P((34.6, 32.75), (34.9, 32.72), (35.05, 32.75), (35.15, 32.65), (35.3, 32.6), (35.5, 32.6), (35.45, 32.45), (35.55, 32.2), (35.53, 32.05), (35.35, 32.05), (35.15, 32.07), (34.95, 32.12), (34.8, 32.2), (34.5, 32.25)), {'clip': 'herod'}),
    ('유대', P((34.5, 32.25), (34.8, 32.2), (34.95, 32.12), (35.15, 32.07), (35.35, 32.05), (35.53, 32.05), (35.56, 31.76), (35.47, 31.5), (35.4, 31.4), (35.0, 31.42), (34.7, 31.48), (34.5, 31.45), (34.2, 31.55)), {'clip': 'herod'}),
    ('이두매', P((34.2, 31.55), (34.5, 31.45), (34.7, 31.48), (35.0, 31.42), (35.4, 31.4), (35.48, 31.0), (35.3, 30.8), (35.0, 30.75), (34.7, 30.85), (34.4, 31.1), (34.1, 31.35)), {'clip': 'herod'}),
    ('베레아', P((35.55, 32.42), (35.7, 32.4), (35.75, 32.2), (35.85, 32.0), (35.9, 31.75), (35.8, 31.5), (35.56, 31.5), (35.56, 31.76), (35.55, 32.05)), {'clip': 'herod'}),
    ('데가볼리', P((35.45, 32.45), (35.55, 32.62), (35.65, 32.72), (35.75, 32.85), (36.1, 32.75), (36.3, 32.45), (36.1, 32.0), (35.98, 31.8), (35.88, 31.9), (35.75, 32.2), (35.7, 32.4), (35.55, 32.42))),
    ('이두래와 드라고닛', P((35.62, 33.2), (35.65, 33.05), (35.65, 32.88), (35.75, 32.85), (36.1, 32.75), (36.3, 32.6), (36.7, 32.75), (36.9, 33.1), (36.5, 33.35), (36.0, 33.4), (35.85, 33.45), (35.7, 33.35)), {'clip': 'herod'}),
]

PAUL = [
    ('이달리야', P((6.6, 44.1), (7.0, 45.9), (10.5, 46.7), (13.9, 46.6), (13.9, 45.4), (12.4, 44.6), (13.6, 43.4), (16.2, 41.9), (18.8, 40.2), (18.2, 39.6), (16.6, 38.6), (16.0, 37.85), (15.64, 38.0), (15.62, 38.3), (15.55, 38.6), (15.6, 40.0), (12.0, 41.6), (10.0, 43.3), (8.5, 44.0)), {'keep': [(12.5, 41.9)]}),
    ('아시아', P((25.8, 40.4), (27.2, 40.45), (28.5, 40.3), (29.6, 39.9), (30.3, 39.3), (30.0, 38.6), (30.0, 37.8), (29.5, 37.3), (28.9, 36.9), (28.2, 36.5), (27.2, 36.6), (25.8, 37.5), (25.8, 39.0)), {'keep': [(27.35, 37.95)]}),
    ('비두니아·본도', P((28.9, 41.3), (29.4, 40.6), (29.6, 39.9), (30.4, 40.2), (31.6, 40.4), (32.6, 40.8), (33.8, 41.3), (35.2, 41.4), (36.4, 41.15), (36.5, 41.9), (33.0, 42.4), (29.0, 42.0)), {'keep': [(30.0, 40.7)]}),
    ('루기아·밤빌리아', P((28.9, 36.9), (29.5, 37.3), (30.6, 37.4), (31.6, 37.4), (32.4, 37.0), (32.3, 36.4), (31.0, 35.9), (29.5, 35.8), (28.6, 36.6)), {'keep': [(30.7, 36.9)]}),
    ('길리기아', P((32.3, 36.4), (32.4, 37.0), (33.5, 37.2), (34.6, 37.4), (35.8, 37.4), (36.3, 37.0), (36.2, 36.5), (35.9, 36.1), (35.0, 35.8), (33.0, 35.9)), {'keep': [(34.9, 36.9)]}),
    ('갈라디아', P((29.6, 39.9), (30.4, 40.2), (31.6, 40.4), (32.6, 40.8), (33.8, 41.3), (35.2, 41.4), (36.4, 41.15), (37.3, 40.6), (37.5, 39.8), (36.5, 39.0), (35.0, 38.4), (34.0, 37.6), (33.5, 37.2), (32.4, 37.0), (31.6, 37.4), (30.6, 37.4), (30.0, 37.8), (30.0, 38.6), (30.3, 39.3))),
    ('갑바도기아', P((35.0, 38.4), (36.5, 39.0), (37.5, 39.8), (37.3, 40.5), (38.6, 40.2), (39.4, 39.5), (38.8, 38.6), (38.0, 38.0), (36.6, 37.7), (35.8, 37.4), (34.6, 37.4), (34.0, 37.6))),
    ('유대', None, {'union': ['갈릴리', '사마리아', '유대', '이두매', '베레아']}),
    ('수리아', P((36.2, 36.5), (36.3, 37.0), (37.5, 37.3), (38.2, 36.9), (38.3, 36.0), (38.5, 35.0), (38.0, 34.0), (37.2, 33.2), (36.6, 32.6), (35.9, 33.0), (35.6, 33.3), (35.25, 33.1), (35.05, 32.95), (34.7, 32.9), (34.9, 33.6), (35.4, 35.0), (35.6, 36.0), (35.9, 36.4)), {'keep': [(36.2, 36.2)]}),
    ('구브로', box(32.0, 34.4, 34.8, 35.8), {'keep': [(33.36, 35.17)]}),
    ('그레데', box(23.3, 34.7, 26.5, 35.8), {'keep': [(24.9, 35.25)]}),
    ('애굽', P((29.2, 30.9), (30.0, 31.8), (32.4, 31.7), (33.9, 31.35), (32.6, 30.0), (32.4, 29.4), (31.6, 28.0), (31.2, 27.2), (32.2, 26.0), (33.0, 24.0), (32.6, 23.9), (31.6, 26.0), (30.6, 27.8), (30.6, 29.0), (29.2, 29.5)), {'keep': [(31.24, 30.05)]}),
    ('마게도냐', P((19.2, 42.0), (21.5, 42.3), (23.5, 41.8), (24.7, 41.4), (25.0, 40.6), (24.6, 40.0), (23.0, 39.2), (22.6, 38.9), (21.4, 39.0), (20.3, 39.6), (19.3, 40.0), (19.2, 41.0)), {'keep': [(22.95, 40.64)]}),
    ('아가야', P((20.3, 39.6), (21.4, 39.0), (22.6, 38.9), (23.0, 39.2), (24.6, 38.8), (24.5, 38.3), (23.2, 36.2), (21.5, 36.6), (20.8, 37.8), (20.0, 38.8)), {'keep': [(22.88, 37.9), (23.73, 37.98)]}),
    # Sicily (the province Sicilia; Paul landed at 수라구사, Acts 28:12) and Malta (멜리데, Acts 28:1; Bible
    # Map 13 "멜리데 (말다)"). The Church maps give Sicily no Korean name: 시칠리아 is the usual spelling.
    ('시칠리아', box(12.2, 36.5, 15.7, 38.4), {'keep': [(14.0, 37.5)]}),
    ('멜리데', box(14.1, 35.7, 14.7, 36.1), {'keep': [(14.43, 35.88)]}),
]

# Persian empire: AWMC "Extent of the Persian Empire" (ODbL), its largest feature (the mainland with the
# Cyprus and Thrace pieces), cut at 75.5°E: the AWMC outline runs on into the Tarim; the empire's east
# ended at the Indus and Gandhara (Bible Map 7 reaches the Indus).
PERSIA_SRC = max(load(f'{AWMC}/extent_of_the_persian_empire.geojson'), key=lambda g: g.area).intersection(box(0, 0, 75.5, 60))
PERSIA = [('바사 제국', PERSIA_SRC, {'tol': 0.03, 'at': (53.0, 32.5)})]

ERAS = [
    # id, outlines, simplify tolerance (deg)
    ('tribes', TRIBES, 0.004),
    ('united', UNITED, 0.01),
    ('divided', DIVIDED, 0.005),
    ('assyria', ASSYRIA, 0.02),
    ('babylon', BABYLON, 0.02),
    ('persia', PERSIA, 0.03),
    ('christ', CHRIST, 0.004),
    ('paul', PAUL, 0.012),
]

def polys(g):
    if g.is_empty: return []
    if g.geom_type == 'Polygon': return [g]
    if hasattr(g, 'geoms'): return [p for x in g.geoms for p in polys(x)]
    return []

def rnd(geom, nd=3):
    def r(ring):
        out = []
        for x, y in ring.coords:
            pt = [round(x, nd), round(y, nd)]
            if not out or out[-1] != pt: out.append(pt)
        return out
    res = []
    for p in polys(geom):
        p = orient(p, 1.0)  # exterior counter-clockwise (RFC 7946)
        ext = r(p.exterior)
        if len(ext) < 4: continue
        res.append([ext] + [r(i) for i in p.interiors if len(i.coords) >= 4])
    if not res: return None
    return {'type': 'Polygon', 'coordinates': res[0]} if len(res) == 1 else {'type': 'MultiPolygon', 'coordinates': res}

features = []
named = {}
for era, items, tol in ERAS:
    taken = None
    for i, item in enumerate(items):
        name, outline, opt = (item + ({},))[:3]
        if 'union' in opt:
            g = unary_union([named[('christ', n)] for n in opt['union']])
            if taken is not None:
                g = g.difference(taken)
        else:
            g = outline.buffer(0)
            if opt.get('clip') == 'herod':
                g = g.intersection(HEROD)
            g = g.intersection(EARTH)
            if taken is not None:
                g = g.difference(taken)
            if 'keep' in opt:
                g = unary_union([p for p in polys(g) if any(p.buffer(0.05).contains(Point(k)) for k in opt['keep'])])
        g = unary_union([p for p in polys(g) if p.area > 0.002 or era in ('tribes', 'christ', 'divided')])
        taken = g if taken is None else unary_union([taken, g])
        named[(era, name)] = g
        s = g.simplify(opt.get('tol', tol), preserve_topology=True)
        geom = rnd(s)
        if not geom: raise SystemExit(f'{era}/{name}: empty')
        kind = opt.get('kind', 'region')
        features.append({'type': 'Feature', 'properties': {'era': era, 'name': name, 'kind': kind, 'tint': i % 4}, 'geometry': geom})
        # label at the pole of inaccessibility of the largest part
        big = max(polys(s), key=lambda p: p.area)
        lp = Point(opt['at']) if 'at' in opt else polylabel(big, tolerance=0.01)
        features.append({'type': 'Feature', 'properties': {'era': era, 'name': name, 'kind': kind, 'label': True, 'size': 'l' if big.area > 20 else 'm' if big.area > 0.5 else 's'},
                         'geometry': {'type': 'Point', 'coordinates': [round(lp.x, 3), round(lp.y, 3)]}})

import os
doc = json.load(open(OUT)) if os.path.exists(OUT) else {}
doc['type'] = 'FeatureCollection'
doc['features'] = features
text = json.dumps(doc, ensure_ascii=False, separators=(',', ':'))
# one feature per line keeps diffs readable
text = text.replace(',{"type":"Feature"', ',\n{"type":"Feature"')
open(OUT, 'w').write(text + '\n')
print(OUT, sum(len(json.dumps(f['geometry'])) for f in features), 'bytes of geometry,', len(features), 'features')
