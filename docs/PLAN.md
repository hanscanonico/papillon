# Papillon: design of record

"Choose the weather. Find the butterfly."

A visitor asks for a kind of weather in a city, on a day of the coming weeks. The site finds the butterfly whose wingbeat, somewhere on Earth today, leads there, and the visitor's own computer proves it: it runs a model of the whole atmosphere from today's real weather twice, once with the wingbeat and once without, and shows the two worlds part.

The site stands alone: its own address, no link to any collection. English and French.

## What a visitor does
1. Sees the real weather of this morning on a globe, printed in two inks. Blue is the world without the butterfly, red the world with it. As long as they agree, the two inks fall on each other and read as one dark line. Where the worlds part, the line splits.
2. Fills one sentence: "I want snow in Lyon on Saturday 9 January."
3. Gets an answer from the worlds computed that night: which butterfly, where, and in how many worlds it happens. For the coming days the honest answer is often "no butterfly can change that any more".
4. Presses play. Both worlds run on the visitor's machine and the difference grows, day after day, until the chosen date.
5. Puts a butterfly anywhere, of any strength, and shares the address: the same wingbeat gives the same worlds on every computer.
6. Reads which of the worlds started ten or twenty days ago looks most like what really happened: the world we live in.

## What must be true
- The starting point is a real analysis of the atmosphere (NOAA GFS, public domain), renewed every day.
- The model is a real one: the primitive equations on a sphere, spectral, with moisture and simple physics. It is coarse, and the page says how coarse, and how good or bad its forecasts are, measured against reality every day.
- Same file (WebAssembly) in the browser, on the server and in the tests. No `Math.sin` or other function that differs between browsers: a result must be the same everywhere, to the last bit.
- The wingbeat is much stronger than a butterfly's, because the model's mesh is 200 km wide. The page says so, says what is disputed among scientists, and gives the sources.
- A date beyond about ten days is a possible world, never a forecast. Nobody should plan a trip with it.

## Look
Two spot colours on white, like a two-colour print slightly out of register. The overprint is the idea of the site, so it is used for everything that can differ between the two worlds: isobars, rain (halftone dots), and the words of the forecast themselves, printed twice on top of each other. Everything else is quiet.

## Parts
- `model/`: the atmosphere, in Rust, compiled to one small WebAssembly file.
- `data/`: climate, land, sea and the correction of the model's mean error, prepared once from ERA5 and other open data.
- `server/`: every morning, fetches the analysis, prepares the start, runs the night's worlds, answers questions about cities.
- `public/`: the page.
- `tools/`: checks.
