# Weather Time Machine — Version 3 (LOCAL TEST ONLY)

**Status:** independent experiment, not deployed to Render, and not connected to V1/V2 production branches. Code lives only in `experiment/version-3-free-commercial-data-local-test`. No Cloudflare analytics or donation processing is used in this experiment.

There are **two separate modes** to compare without changing the existing interface:

## Mode A: independent, free-to-reuse upstream providers

**MET Norway Locationforecast 2.0** for global 9-day forecasts, and **NASA POWER** for hourly historical weather from 2001 onward. The V3 local Node server reads them, caches their results and adapts records to the existing Plotly charts. It also uses OpenStreetMap/Nominatim for the map and geocoding.

```bash
node weather-time-machine/v3/server.mjs
# Open http://127.0.0.1:4174/v3/
```

This mode is **NOT feature-parity equivalent to V2**: MET Norway does not provide the same choice of GFS/ICON/ECMWF forecast models or 16 forecast days; NASA POWER does not contain 1940–2000 weather, certain cloud and weather icon fields, nor full atmospheric pressure at sea level. Unavailable fields are deliberately null, never estimated. NASA POWER historical rain represents the provider's reanalysis variable; it must not be presented as precise station rain.

**Usage policy:** identify your app in the request user agent, cache calls and honour upstream rate limits; do not redistribute source data without proper attribution. NASA has its own citation guidance. A NASA POWER historical series is not the same grid/model as ERA5.

## Mode B: self-host Open-Meteo's open-source API (recommended for highest UI compatibility)

This uses **your own Docker Open-Meteo server**, not the hosted free `api.open-meteo.com` service. Open-Meteo officially allows commercial self-hosting, subject to AGPL-3.0 and data licenses. Its API URL formats remain the same, which best preserves the V2 charts, models and climate comparison behavior **if data are available and the local server performs adequately**.

1. Install Docker with Compose on a computer or an eligible Linux VM with enough RAM and storage.
2. Start the server (its network port is bound to the local machine, NOT publicly exposed):
   ```bash
   docker compose -f weather-time-machine/v3/docker-compose.selfhost.yml up -d
   ```
3. In a separate terminal, launch the V3 local frontend/proxy in self-host mode:
   ```bash
   WTM_V3_MODE=selfhost node weather-time-machine/v3/server.mjs
   ```
4. Open **http://127.0.0.1:4174/v3/** to check the graphs.
5. Stop the experiment with:
   ```bash
   docker compose -f weather-time-machine/v3/docker-compose.selfhost.yml down
   ```

The Docker environment enables remote reads from `https://openmeteo.s3.amazonaws.com/data/` and a bounded local block cache. You may instead run the `sync` command to download the datasets and variables actually needed; do not download hundreds of gigabytes without measuring storage or network budgets first.

**Data origin:** NOAA GFS, DWD ICON and ECMWF IFS forecasts; ERA5 historical climate reanalysis from Copernicus, obtained via the Open-Meteo public data distribution on AWS S3 where available. The map uses OpenStreetMap. This architecture is independent from the free public Open-Meteo *API endpoint*, not independent from all Open-Meteo code/data distribution.

### 0 EUR hosting objective — limitations

A free static page host (Cloudflare Pages, GitHub Pages or current Render) **cannot run this Docker backend**. You still need a working server/VM to answer visitors' forecasts, history and climate range requests. Oracle Always Free may offer an ARM VM with approximately 2 OCPU / 12 GB memory under current quotas. Actual availability depends on region, verification (may require card), allowed resources, idle reclamation, bandwidth/storage usage and future terms. There is **no contractual assurance of free hosting forever**. Local home-computer hosting has electricity and internet uptime costs and is not recommended as a public always-on weather API.

Open-Meteo's published self-hosting guide states *8 GB minimum / 16 GB recommended RAM*, with multi-model datasets capable of requiring tens to hundreds of gigabytes. The Docker remote data mode reduces disk needs but may trade disk for extra remote latency / traffic and availability dependencies. Query performance and complete model-variable coverage must be verified with a real self-hosted instance, not inferred solely from unit tests.

### Commercial terms

* Open-Meteo's server and Docker source are **AGPL-3.0**: keep notices, follow source-offer and derivative-work provisions, especially if modifying the software and exposing it over a network.
* Weather data are **CC BY 4.0**: proper source attribution and indication of modifications.
* Provider terms, API identification and fair use still apply (e.g. MET Norway / Nominatim for independent mode).
* A free data license does not make advertising or online income automatically tax-free or remove any required Google AdSense approvals.

### What was tested

* Deterministic unit tests for MET Norway and NASA mapping, unit conversion, hourly gaps and missing values.
* Local server validation for unsafe dates, unknown models and lack of analytics.
* Self-host proxy tests against a mocked **local** Open-Meteo backend, including historical API and multiple model selector.
* Chromium browser tests with simulated independent APIs, measuring chart rendering and switching languages/layers.

**Not yet proven:** live production-grade forecast/historical data throughput from a full Open-Meteo Docker instance, long-term cost of free VM, parity of all variables / model horizons, or availability of every S3 dataset. Do not launch the V3 publicly until these checks pass. No changes were made to V1 or V2.

Sources:
- https://github.com/open-meteo/open-meteo/blob/main/docs/getting-started.md
- https://github.com/open-meteo/open-meteo/blob/main/docs/remote-data.md
- https://github.com/open-meteo/open-meteo/blob/main/docs/downloading-datasets.md
- https://github.com/open-meteo/open-data/blob/main/tutorial_download_era5/README.md
- https://api.met.no/weatherapi/locationforecast/2.0/documentation
- https://power.larc.nasa.gov/
- https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm

## Recorded actual results — 1 December 2026 (Athens coordinates)

The one-shot GitHub Actions experiment confirmed the following **without calling Open-Meteo's hosted free API**:

* **Self-host Docker NOAA GFS:** 24 real forecast hours; all 13 requested chart variables had finite values at all 24 timestamps, including wind, pressure, precipitation probability, radiation and UV.
* **Self-host Docker ECMWF IFS:** 24 real hours of temperature.
* **Self-host Docker DWD ICON:** 24 real hours of temperature.
* **Self-host Docker ERA5:** 48 real historical hours in 2024; all 11 requested historical chart variables had finite values at all 48 timestamps.
* **Self-host Docker historical 1940:** 48 actual hours of temperature on 1–2 June 1940.
* **V3 local API proxy** forwarded requests to the real self-hosted Docker server and returned both GFS and ERA5 successfully.
* **Independent MET Norway:** 91 forecast points, with temperature/wind/pressure data, but no wind gusts, UV, radiation or precipitation probability in the sampled actual JSON. Only 65 points had one-hour precipitation.
* **Independent NASA POWER:** 48 hourly records for two days in 2025, including temperature, rain, wind and humidity, but not all V2 graph fields.
* **UI:** the V3 Plotly chart rendered with °C, Beaufort, history/forecast series, zoom, layers and Greek/English switching in Chromium tests. The self-host mode retained four model choices.

Evidence: https://github.com/savaris85-hue/weather/actions/runs/46664285633

These are **small actual-data sampling tests**, not a full soak/load test or a guarantee of feature parity across all locations, years, models or seasonal weather conditions. In particular, availability and cost under a real free VM tenancy have not been independently established. The V3 branch remains unmerged and unhosted as requested.
