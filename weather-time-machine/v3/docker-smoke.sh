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
