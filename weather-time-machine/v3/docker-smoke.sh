#!/usr/bin/env bash
# EXPERIMENT ONLY: bounded one-shot Docker boot and remote public data read.
set -euo pipefail
image="ghcr.io/open-meteo/open-meteo:latest"
echo "Checking official self-hosted Open-Meteo image (no paid API calls)."
docker pull "$image"
docker run -d --rm --name wtm-v3-oss-api \
  -p 127.0.0.1:8080:8080 \
  -e REMOTE_DATA_DIRECTORY=https://openmeteo.s3.amazonaws.com/data/ \
  -e CACHE_SIZE=1GB \
  "$image"
cleanup(){ docker logs --tail 70 wtm-v3-oss-api || true; docker stop wtm-v3-oss-api || true; }
trap cleanup EXIT
ready=0
for attempt in $(seq 1 25); do
  if curl --silent --fail --max-time 3 'http://127.0.0.1:8080/v1/forecast?latitude=37.89&longitude=23.74&models=ncep_gfs_seamless&hourly=temperature_2m&forecast_days=1' -o /tmp/v3-oss-forecast.json; then
    ready=1
    break
  fi
  echo "Forecast / weather data not ready yet ($attempt / 25)"
  sleep 5
done
if [ "$ready" -eq 0 ]; then
  echo "Self-host backend did not produce forecast response in bounded retry window"
  exit 1
fi
node -e 'const fs=require("fs");const d=JSON.parse(fs.readFileSync("/tmp/v3-oss-forecast.json"));if(!d.hourly?.time?.length||!d.hourly?.temperature_2m?.some(Number.isFinite))process.exit(1);console.log("Self-host GFS forecast OK:",d.hourly.time.length,"hours")'
echo "Testing historical ERA5 query; a missing remote dataset may fail independently."
curl --fail --silent --show-error --max-time 70 \
  'http://127.0.0.1:8080/v1/archive?latitude=37.89&longitude=23.74&models=era5&hourly=temperature_2m&start_date=2024-06-01&end_date=2024-06-02' \
  -o /tmp/v3-oss-archive.json
node -e 'const fs=require("fs");const d=JSON.parse(fs.readFileSync("/tmp/v3-oss-archive.json"));if(!d.hourly?.time?.length||!d.hourly?.temperature_2m?.some(Number.isFinite))process.exit(1);console.log("Self-host ERA5 historical OK:",d.hourly.time.length,"hours")'

echo "Checking additional GFS-alternative model availability on self-hosted instance."
for model in ecmwf_ifs025 icon_seamless; do
  if curl --silent --fail --max-time 50 \
    "http://127.0.0.1:8080/v1/forecast?latitude=37.89&longitude=23.74&models=$model&hourly=temperature_2m&forecast_days=1" \
    -o "/tmp/v3-oss-$model.json"; then
    MODEL="$model" node -e 'const fs=require("fs");const d=JSON.parse(fs.readFileSync("/tmp/v3-oss-"+process.env.MODEL+".json"));const n=(d.hourly?.temperature_2m||[]).filter(Number.isFinite).length;console.log("Self-host",process.env.MODEL,"hours with data:",n);'
  else
    echo "NOTE: $model was not immediately available in the limited test cache. This is a parity limitation, not an invented model forecast."
  fi
done

echo "Checking V3 local proxy against the real Docker backend (not a mock)."
WTM_V3_MODE=selfhost node weather-time-machine/v3/server.mjs >/tmp/v3-local-proxy.log 2>&1 &
proxy_pid=$!
trap 'kill "$proxy_pid" 2>/dev/null || true; cleanup' EXIT
sleep 2
curl --fail --silent --show-error --max-time 70 \
  'http://127.0.0.1:4174/api/forecast?latitude=37.89&longitude=23.74&models=ncep_gfs_seamless&hourly=temperature_2m&forecast_days=1' \
  -o /tmp/v3-proxy-forecast.json
curl --fail --silent --show-error --max-time 70 \
  'http://127.0.0.1:4174/api/archive?latitude=37.89&longitude=23.74&models=era5&hourly=temperature_2m&start_date=2024-06-01&end_date=2024-06-02' \
  -o /tmp/v3-proxy-archive.json
node -e 'const fs=require("fs");for(const type of ["forecast","archive"]){const d=JSON.parse(fs.readFileSync("/tmp/v3-proxy-"+type+".json"));if(!d.hourly?.time?.length||!d.hourly?.temperature_2m?.some(Number.isFinite))process.exit(1);console.log("V3 real self-host proxy",type,"OK:",d.hourly.time.length,"hours")}'

echo "Checking weather variables required by the V2 chart; missing values will be reported."
forecast_fields='temperature_2m,relative_humidity_2m,precipitation,pressure_msl,cloud_cover,wind_speed_10m,wind_direction_10m,weather_code,dew_point_2m,wind_gusts_10m,shortwave_radiation,precipitation_probability,uv_index'
history_fields='temperature_2m,relative_humidity_2m,precipitation,pressure_msl,cloud_cover,wind_speed_10m,wind_direction_10m,weather_code,dew_point_2m,wind_gusts_10m,shortwave_radiation'
if curl --fail --silent --show-error --max-time 95 \
  "http://127.0.0.1:4174/api/forecast?latitude=37.89&longitude=23.74&models=ncep_gfs_seamless&hourly=$forecast_fields&forecast_days=1" \
  -o /tmp/v3-all-fields-forecast.json; then
  node -e 'const d=require("/tmp/v3-all-fields-forecast.json");for(const [field,values] of Object.entries(d.hourly||{})){if(field==="time")continue;console.log("Full forecast coverage",field,values.filter(Number.isFinite).length+"/"+values.length)}'
else
  echo "WARNING: V3 full forecast field parity was not verified in this bounded Docker smoke."
fi
if curl --fail --silent --show-error --max-time 95 \
  "http://127.0.0.1:4174/api/archive?latitude=37.89&longitude=23.74&models=era5&hourly=$history_fields&start_date=2024-06-01&end_date=2024-06-02" \
  -o /tmp/v3-all-fields-history.json; then
  node -e 'const d=require("/tmp/v3-all-fields-history.json");for(const [field,values] of Object.entries(d.hourly||{})){if(field==="time")continue;console.log("Full ERA5 coverage",field,values.filter(Number.isFinite).length+"/"+values.length)}'
else
  echo "WARNING: V3 full ERA5 field parity was not verified in this bounded Docker smoke."
fi
if curl --fail --silent --show-error --max-time 95 \
  'http://127.0.0.1:4174/api/archive?latitude=37.89&longitude=23.74&models=era5&hourly=temperature_2m&start_date=1940-06-01&end_date=1940-06-02' \
  -o /tmp/v3-era5-1940.json; then
  node -e 'const d=require("/tmp/v3-era5-1940.json");console.log("ERA5 1940 coverage:",(d.hourly?.temperature_2m||[]).filter(Number.isFinite).length,"actual hourly values")'
else
  echo "WARNING: historical ERA5 1940 coverage not yet verified by real data."
fi
