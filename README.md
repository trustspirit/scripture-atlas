# Scripture Atlas (경전 지도)

Static site (no build step) that maps scripture places and journeys on MapLibre GL JS.

## Run

    python3 -m http.server 8000

Open http://localhost:8000.

## Test

    npm test

Validates the data files in `data/` (ids, references, coordinates, sources, years).

## Data

See `data/`. Coordinates come from OpenBible.info (CC BY 4.0). Scripture is referenced by chapter and verse only.
