# Scripture Atlas (경전 지도)

An interactive map for following the places and journeys of the scriptures — the Old and New Testaments, the Book of Mormon, the Doctrine and Covenants, and the Pearl of Great Price — together with Church history and the chapters of *Saints*, and the history of the hymns. The interface is in Korean.

The filters and colours follow seven collections: 구약전서, 신약전서, 몰몬경, 값진 진주, 교회 역사 (Church history), 성도들 (*Saints*) and 찬송가 (hymns). Doctrine and Covenants events and journeys are part of 교회 역사: their 교성 references still link to the section, and a search for "교성 76" or "교리와 성약 76편" finds them. The Pearl of Great Price holds only the events its own text records. When two items tell the same occurrence, they are merged into one, and the old id still opens it in a link (`MERGED_IDS` in js/core/hash.js).

It is a static website with no build step, written in plain ES modules and rendered with MapLibre GL JS.

- Live site: https://trustspirit.github.io/scripture-atlas/
- Repository: https://github.com/trustspirit/scripture-atlas

> **This is not an official website of The Church of Jesus Christ of Latter-day Saints.** It is a personal study aid.

## Sources

- Scripture text references (chapter and verse), the Guide to the Scriptures, and the Bible Dictionary
- Church Bible maps and photographs, Church History materials, *Saints*, and BYU resources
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
| [Pretendard](https://github.com/orioncactus/pretendard) | Font | SIL OFL 1.1 |
| [MapLibre GL JS](https://maplibre.org) 5.24.1 | Map rendering | BSD-3-Clause |
| [Ancient World Mapping Center (AWMC) geodata](https://github.com/AWMC/geodata) | Era overlay: outlines of the Persian Empire and of Herod's kingdom | ODbL 1.0 (credited on the map) |
| [Natural Earth](https://www.naturalearthdata.com/) 1:10m land and lakes | Era overlay: coastlines the boundaries are clipped to | Public domain |
| W. R. Shepherd, *Historical Atlas* (1911), plates 5–8 and 20, via [Wikimedia Commons](https://commons.wikimedia.org/wiki/Category:Historical_Atlas_by_William_R._Shepherd) | Era overlay: reference for the hand-traced, simplified boundaries | Public domain |

The era overlay (시대 경계, in the layers panel) shows approximate ancient boundaries for eight periods, from the division of the twelve tribes to the Roman provinces of Paul's day. Which kingdoms and provinces appear, and their Korean names, follow the Church's Bible Maps 3–8, 11 and 13; the lines are simplified by hand and are approximate. **`data/overlays/eras.json` is released as a whole under the [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/)**: it is a derived database of AWMC data, and the hand-traced shapes in it (all eras, not only the AWMC-based Persian and Herodian outlines) are released under the same licence, unlike the rest of this repository. `scripts/build-eras.py` rebuilds its geometry. It has no Book of Mormon geography.

## Running locally

    python3 -m http.server 8000

Then open http://localhost:8000. To check it under a sub-path the way GitHub Pages serves it, start the server from the parent folder and open `/scripture-atlas/`.

## Tests

    npm test

Validates the data in `data/` (ids, references, coordinates, sources, dates) and the core logic.

## License

Not yet decided (all rights reserved).
