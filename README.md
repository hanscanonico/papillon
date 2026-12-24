# Papillon

Which butterfly will bring the weather you want? <https://papillon.vantage-ledger.com>

Pick a town, a day in the coming weeks and the weather you would like there. The site finds, among a hundred real butterflies photographed around the world at this time of year, those whose wingbeat brings it. Then your own computer runs the world's atmosphere twice, from this morning's real weather, once with that wingbeat and once without, and shows the two worlds come apart, printed one over the other in two inks.

## How it works

- **A model of the atmosphere** (`model/`, Rust): the primitive equations on a sphere, spectral (T63, squares of about 200 km), ten layers, twenty-minute steps, with moisture, rain, convection, sunshine by season, friction and sea ice. It compiles to one 115 KB WebAssembly file that gives the same numbers, to the last bit, in every browser and on the server. `tools/jw.mjs` runs the Jablonowski and Williamson test on it.
- **What the model gets wrong on average** is learned from 2,100 real midnights, from 2021 to 2026 (`tools/learn.mjs`): for each half-month of the year, a hundred days are run for one day and compared with what really happened, three times over. The mean error is then taken away as the model runs.
- **Every morning** (`server/nightly.mjs`, then `server/night.mjs`) the server reads NOAA's midnight analysis (`server/grib.mjs` decodes it), and runs 101 worlds of 35 days: one left alone, and one for each of a hundred butterflies (`server/butterflies.mjs`). What the weather is, every day, in every square of every world, is kept in one table. The computer at home has other work to do: `server/calm.mjs` keeps this work out of the hours that belong to it, and makes way when the machine gets busy.
- **A town's weather** (`public/place.mjs`): the model's squares are large and it has its own habits, so each of its days is turned into the equally rare day of the real place, from thirty years of ERA5.
- **This morning's culprit** (`server/fault.mjs`): among the hundred worlds let go a month earlier, the one whose pressure looks the most like the real morning around the visitor's town.
- **The page** (`public/`): no framework and nothing to build. Two workers run the two worlds, WebGL draws the globe. An address such as `/en/2026-12-23/17/2996944/2027-01-16` is a world: the same day, the same butterfly and the same version of the model give the same weather on any computer, so the starts and every version of the model are kept for good. The large tables go after eight nights, the small ones after forty.

The page itself says how coarse all this is, how good or bad its forecasts are, and what scientists dispute about butterflies.

## Running it

Node 24, no packages.

```sh
node --test tests/unit.test.mjs     # the parts
node tests/page.mjs chromium        # the site in a browser (needs playwright-core), which must find the server's weather exactly
node tests/state.mjs work/state     # a small state to look at the site with: a few worlds of three days, a made-up climate
STATE=work/state node server/serve.mjs 8080
tools/build.sh                      # the model, from Rust to public/air.wasm
```

On a real machine the state folder also needs `climate/`: `climate.bin` and `heights.bin` from `tools/climate-maps.mjs`, `habits.bin` from `tools/model-worlds.mjs`, then `tools/model-climate.mjs`. `host/setup` installs the site and the timer that keeps it up to date.

## Where things come from

- Analyses of the atmosphere: [NOAA Global Forecast System](https://www.ncei.noaa.gov/products/weather-climate-models/global-forecast), public domain.
- Usual weather: contains modified Copernicus Climate Change Service information (ERA5, 1990 to 2019), read from [WeatherBench 2](https://sites.research.google/weatherbench/). Neither the European Commission nor ECMWF is responsible for any use made of it.
- Butterflies: observations shared on [iNaturalist](https://www.inaturalist.org/), found through [GBIF](https://www.gbif.org/), only those under CC0 or CC BY 4.0; author, licence and link are shown with each photograph.
- Towns: [GeoNames](https://www.geonames.org/), CC BY 4.0. Coasts, countries and seas: [Natural Earth](https://www.naturalearthdata.com/), public domain.
- Letters: [Averia](http://iotic.com/averia/) by Dan Sayers, SIL Open Font License.
