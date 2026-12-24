# Scripture Atlas (경전 지도)

An interactive map for following the places and journeys of the scriptures — the Old and New Testaments, the Book of Mormon, the Doctrine and Covenants, and the Pearl of Great Price — together with Church history and the chapters of *Saints*, and the history of the hymns. The interface is in Korean.

The filters and colours follow four collections, classified by era: 구약 (Old Testament), 신약 (New Testament), 몰몬경 and 교회 역사 (Church history). Hymns and the chapters of *Saints* are shown on the cards of their places and events. The Pearl of Great Price has no collection of its own: Moses, Enoch and Abraham are in 구약, Joseph Smith—Matthew is in 신약, and Joseph Smith—History is in 교회 역사. Doctrine and Covenants events and journeys are part of 교회 역사 too. Their references still link to the book, and a search for "교성 76", "교리와 성약 76편", "아브라함서", "모세서", "조마" or "값진 진주" finds them. When two items tell the same occurrence, they are merged into one, and the old id still opens it in a link (`MERGED_IDS` in js/core/hash.js).

It is a static website written in plain ES modules and rendered with MapLibre GL JS. The repository runs as it is, with no build step; only the deployed copy is bundled and made smaller (see [Deploying](#deploying)).

- Live site: https://trustspirit.github.io/scripture-atlas/
- Repository: https://github.com/trustspirit/scripture-atlas

> **This is not an official website of The Church of Jesus Christ of Latter-day Saints.** It is a personal study aid.

## Sources

- Scripture text references (chapter and verse), the Guide to the Scriptures, and the Bible Dictionary
- Church Bible maps and photographs, Church History materials, *Saints*, and BYU resources
- The Church's official temple pages ([churchofjesuschrist.org/temples](https://www.churchofjesuschrist.org/temples/list?lang=kor), `lang=kor` and `lang=eng`): temple names, status, dedication and rededication dates and the page each temple links to (`data/temples.json`); the Korean names of dedicators come from General Conference speaker pages (`lang=kor`) and *Saints*
- The Church takes no official position on Book of Mormon geography. The Book of Mormon view in this site is a schematic of the relative positions described in the text; it does not claim any location on a real-world map.

## Third-party data and licenses

| Source | Used for | License / attribution |
| --- | --- | --- |
| [OpenFreeMap](https://openfreemap.org) | Vector map tiles | Public service |
| © [OpenMapTiles](https://www.openmaptiles.org/) | Tile schema | CC BY 4.0 |
| © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) | Map data | ODbL |
| Esri | Hillshade and satellite imagery | Esri terms of use (credited on the map) |
| [OpenBible.info](https://www.openbible.info/geo/) Bible Geocoding Data | Coordinates of biblical places | CC BY 4.0 |
| Wikimedia Commons | Place photos | Author and license shown on each card |
| YouTube embeds | Related videos | Videos from official Church channels; the Beit Lehi Foundation video is the one exception and is labeled as such |
| [Pretendard](https://github.com/orioncactus/pretendard) 1.3.9 | Font, served as **Atlas Sans**: a fixed subset in `fonts/atlas-sans.woff2` (weights 400–800; every character of the data and the UI, and the 2,350 KS X 1001 Hangul syllables), made by `npm run font` (`scripts/build-font.mjs`, needs Python fontTools) | SIL OFL 1.1 (`fonts/OFL.txt`). Renamed because "Pretendard" is a Reserved Font Name and a subset is a modified version |
| [MapLibre GL JS](https://maplibre.org) 5.24.1 | Map rendering (served with the site, `vendor/maplibre-gl/`) | BSD-3-Clause |
| [Ancient World Mapping Center (AWMC) geodata](https://github.com/AWMC/geodata) | Era overlay: outlines of the Persian Empire and of Herod's kingdom | ODbL 1.0 (credited on the map) |
| [Natural Earth](https://www.naturalearthdata.com/) 1:10m land and lakes | Era overlay: coastlines the boundaries are clipped to | Public domain |
| W. R. Shepherd, *Historical Atlas* (1911), plates 5–8 and 20, via [Wikimedia Commons](https://commons.wikimedia.org/wiki/Category:Historical_Atlas_by_William_R._Shepherd) | Era overlay: reference for the hand-traced, simplified boundaries | Public domain |
| [AWS Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) (terrarium, zoom 10) | Journey elevation profiles, ascent and descent in `data/journey-metrics.json` (built offline by `scripts/build-journey-metrics.mjs`; no tiles are loaded at run time) | Mapzen / AWS Open Data. Attribution: Terrain Tiles by Mapzen and Amazon Web Services; data from SRTM (NASA), GMTED2010 (USGS), ETOPO1 (NOAA) and [others](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) |
| [Church News almanac](https://www.thechurchnews.com/almanac/temples/) | Who dedicated each temple and the temple coordinates in `data/temples.json` (dates are from the official temple pages) | Church News (Deseret News); facts cited with a link per temple |

The era overlay (시대 경계, in the layers panel) shows approximate ancient boundaries for eight periods, from the division of the twelve tribes to the Roman provinces of Paul's day. Which kingdoms and provinces appear, and their Korean names, follow the Church's Bible Maps 3–8, 11 and 13; the lines are simplified by hand and are approximate. **`data/overlays/eras.json` is released as a whole under the [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/)**: it is a derived database of AWMC data, and the hand-traced shapes in it (all eras, not only the AWMC-based Persian and Herodian outlines) are released under the same licence, unlike the rest of this repository. `scripts/build-eras.py` rebuilds its geometry. It has no Book of Mormon geography.

A journey's card shows its approximate total distance (총 약 n km), the climb and an elevation profile, and each stop the distance and climb to the next one; legs with no drawn route are measured stop to stop and say so (직선 거리 기준). Elevations are estimates. Book of Mormon schematic journeys have none.

The 성전 switch in the layers panel shows today's dedicated temples (those closed for renovation included, marked 개보수 중 on their card). A temple appears once the era ruler's range reaches its dedication year, so none show in scripture-era views. Each card gives a photo (Wikimedia Commons, author and licence shown), the dedication date, who dedicated it, and a link to the temple's official page. Temples can be searched by name (「성전」 lists them all), and `#temple=<id>` links to a card.

Key people of the scriptures and Church history have a person view: choose one in the 인물 tab (grouped by collection, in time order), search a name (「인물」 results), or tap a name in an event's text. Every person is written once, in `data/people.json`; the 후기의 선지자 (`data/prophets.json`) and 여성들의 이야기 (`data/women.json`) lists only point at people (`personId`) and hold what belongs to the list (a President's number, presidency and birthplace). Old `prophet-…` / `woman-…` ids still open the person (`MERGED_IDS.person` in js/core/hash.js). Their card lists all their events in time order (see [Dates and order](#dates-and-order)), which you can step through like a journey; the events show as numbered marks on the map, and Book of Mormon events in the New World show on the schematic. The person view shows every event whatever the era and year filters are, and the filters come back when it closes. `#person=<id>` links to a person. A person who is also on the owner's timeline, [복음의 역사 개요](https://trustspirit.github.io/gospel-history/), has a link to their time and the world then (`js/core/timeline.js`); that site links back here, and `npm test` checks the two tables against each other when both repositories are cloned side by side.

Playing a journey holds every stop for the same 1.8 seconds after the way there is drawn, to show the whole of it. 글이 길수록 오래 머무르기, in the same menu (지도 설정·기호), holds each for as long as its text takes to read instead (`stayMs` in js/core/journey.js).

## Dates and order

`js/core/chrono.js` is the one rule for when an event happened and what comes first; the journey lists, place cards, person views, the 인물 tab and the year filter all use it, so lists such as `eventIds` need not be kept sorted.

- `year` is written only where a source gives one. Where none does (the Church's Bible Chronology calls the dates of the Judges "very uncertain"), the event has `year: null` and a `period` (`PERIODS`): its name is shown instead of a date, and its years serve the filter and the order only.
- Events that begin in one year follow their first reference (book, chapter, verse). `at: "출 4:17"` names another verse to stand at when that is not the event's place in the story.
- The four Gospels follow the Church's [Harmony of the Gospels](https://www.churchofjesuschrist.org/study/scriptures/harmony?lang=eng): `seq` is the part × 1000 + the row.
- Church history events of one year take `seq` = month × 100 + day where the order matters; on one person's or place's list, all events of that year have it or none.

## Study links

Under an event, 더 읽기 links the Church's study pages on its chapters (경전 도움말, 와서 나를 따르라, 계시를 받은 배경, 교리와 성약 역사 자료) and the topics the Topical Guide lists its verses under. A topic opens the Korean 경전 안내서; the Topical Guide and the Bible Dictionary are in English only. None of this is written on the events: `js/core/study.js` finds it by their `refs` in `data/study.json`, so a new event has its links at once.

`npm run study` rebuilds that file from churchofjesuschrist.org. Run it when a new year's 와서 나를 따르라 course replaces the one of its volume (`COURSES` in `scripts/build-study.mjs`), or after changing the topics (`scripts/lib/study-topics.mjs`).

## Search

One rule, `js/core/match.js`, says what a typed search matches; the results, the tabs' counts, the 위치 미상 list and the map all use it, and while a search is in use the map shows the places of its results.

- Spaces, hyphens and marks do not count (요단강 finds 요단 강), and other spellings and common names find the Church's (세례 요한 → 침례 요한). Add one to `ALIASES` in `js/core/aliases.js`.
- A scripture reference is read as a range of verses: 행17, 사도행전 17장, 창 12:3, D&C 76. 창 12:3 finds an event told in 창 12:1–5.
- Several words must all be found, across an event's title, its place and its people (모세 홍해).
- A topic of the Topical Guide by its name (침례) also lists the events whose verses are under it, marked 주제.
- `js/core/search.js` puts the results in order and counts those the chosen collections and years leave out.
- During a search each tab counts its kind of result; pressed, it shows only those (`queryKind`), and pressed again, or 모든 결과 보기, every kind.
- When none of the results is on screen the map goes to them, and comes back when the search is cleared (`js/ui/searchmap.js`).

## Narrowing

A collection pressed while all are shown is shown alone; the next ones join it, and with none left all come back. An era's name on the ruler narrows the years to it, and pressed again gives every year back; dragging the two ends sets any range. In the 장소 tab ㄱ–ㅎ go to a letter of the group on view, and ↑↓ walk any list.

## Links

The address names what is open: `#place=jerusalem`, `#journey=paul-journey-2`, `#person=paul`, `#temple=seoul-korea`, and `#view=schematic` for the Book of Mormon schematic. `&stop=10` opens a journey's player at its tenth stop, paused, or a person at their tenth event. A link to something the atlas does not have says so over the map. 링크 복사 (공유 on a phone) is on every place, temple, journey and person, and the browser tab names what is open.

A page that shows this site in a frame can keep the links to 복음의 역사 개요 for itself: it posts `{type: 'companion:hello'}` to the frame (which says `companion:ready` when it can listen) and gets `{type: 'companion:open', url}` for each one pressed (`js/host.js`). Everywhere else they open as usual. It is also told where the reader is, once they have come to rest there: `{type: 'companion:at', url}`, whose address opens the same place again in a frame, for browsers that forget everything a frame keeps between two visits (`js/core/resume.js`: beside the usual link the camera, the filters and the map switches).

## Running locally

    python3 -m http.server 8000

Then open http://localhost:8000. To check it under a sub-path the way GitHub Pages serves it, start the server from the parent folder and open `/scripture-atlas/`.

## Tests

    npm test

Validates the data in `data/` (ids, references, coordinates, sources, dates) and the core logic.

`npm run smoke` opens the app itself in the Chrome on your machine, with every other server blocked, and checks that it starts, opens links, searches, and works offline once installed. It needs `npm install` once.

## Deploying

A push to `main` runs `npm test`, builds the site into `_site/` (`npm run build`: the modules bundled, one stylesheet, smaller JSON, its own service worker), opens that copy in Chrome (`SMOKE_ROOT=_site npm run smoke`) and puts the same files live at https://trustspirit.github.io/scripture-atlas/, only if all of it passes (`.github/workflows/deploy.yml`); otherwise the site stays as it was. A returning reader's browser downloads only the files whose revision changed (`REVISIONS` in `sw.js`), and never installs a mix of two releases. After changing `index.html`, `js/`, `css/`, `data/` or `vendor/`, run `npm run sw` before committing, or the tests fail.

To update MapLibre: `npm pack maplibre-gl@<version>`, copy `dist/maplibre-gl.js`, `dist/maplibre-gl.css` and `LICENSE.txt` into `vendor/maplibre-gl/`, and put the new version and checksums in `tests/vendor.test.mjs` and the version in the table above.

## License

All rights reserved.
