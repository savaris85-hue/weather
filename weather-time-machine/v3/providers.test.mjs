import test from "node:test";
import assert from "node:assert/strict";
import {adaptMetNorway,adaptNasaPower,metSymbolToWeatherCode,
  verifyV3Parity,NASA_POWER_PARAMS} from "./providers.mjs";

test("MET Norway maps temperature, winds, pressure, weather symbols and 1h rain without fake fields",()=>{
 const json={properties:{timeseries:[{
  time:"2026-12-01T10:00:00Z",
  data:{instant:{details:{
    air_temperature:19,relative_humidity:68,dew_point_temperature:11.2,
    air_pressure_at_sea_level:1012,cloud_area_fraction:30,
    wind_speed:5,wind_speed_of_gust:8,wind_from_direction:220
   }},next_1_hours:{details:{precipitation_amount:0.6,
    probability_of_precipitation:35},summary:{symbol_code:"lightrain_day"}}}
 }]}};
 const p=adaptMetNorway(json,37.9,23.75);
 assert.equal(p.hourly.time.length,1);
 assert.equal(p.hourly.temperature_2m[0],19);
 assert.equal(p.hourly.wind_speed_10m[0],18);
 assert.equal(p.hourly.wind_gusts_10m[0],28.8);
 assert.equal(p.hourly.pressure_msl[0],1012);
 assert.equal(p.hourly.precipitation[0],0.6);
 assert.equal(p.hourly.precipitation_probability[0],35);
 assert.equal(p.hourly.weather_code[0],61);
 assert.equal(p.hourly.shortwave_radiation[0],null);
 assert.equal(p.hourly.uv_index[0],null);
});
test("MET Norway 6-hour rainfall is not misrepresented as one-hour rain",()=>{
 const p=adaptMetNorway({properties:{timeseries:[{
  time:"2026-12-01T18:00:00Z",
  data:{instant:{details:{air_temperature:15}},
   next_6_hours:{details:{precipitation_amount:12},
    summary:{symbol_code:"rain_night"}}}
 }]}},40,21);
 assert.equal(p.hourly.precipitation[0],null);
 assert.equal(p.hourly.weather_code[0],63);
 assert.equal(p.hourly.wind_speed_10m[0],null);
 assert.equal(metSymbolToWeatherCode("unknown_symbol"),null);
 assert.throws(()=>adaptMetNorway({},0,0),/Invalid/);
});
test("NASA POWER returns true UTC hourly history with missing features preserved as null",()=>{
 const p=adaptNasaPower({properties:{parameter:{
  T2M:{"2020010100":12,"2020010101":-999},
  RH2M:{"2020010100":55},WS10M:{"2020010100":4},
  WD10M:{"2020010100":200},PRECTOTCORR:{"2020010100":0.5},
  PS:{"2020010100":100},T2MDEW:{"2020010100":8}
 }}},37.9,23.7);
 assert.deepEqual(p.hourly.time,["2020-01-01T00:00:00Z","2020-01-01T01:00:00Z"]);
 assert.equal(p.hourly.temperature_2m[0],12);
 assert.equal(p.hourly.temperature_2m[1],null);
 assert.equal(p.hourly.wind_speed_10m[0],14.4);
 assert.equal(p.hourly.precipitation[0],0.5);
 assert.equal(p.hourly.pressure_msl[0],null);
 assert.equal(p.hourly.cloud_cover[0],null);
 assert.equal(p.hourly.weather_code[0],null);
 assert.equal(p.hourly.precipitation_probability[0],null);
 assert.ok(NASA_POWER_PARAMS.includes("T2M"));
 assert.throws(()=>adaptNasaPower({},0,0),/Invalid/);
});
test("commercial-friendly free sources are explicit about V2 feature gaps",()=>{
 const p=verifyV3Parity();
 assert.equal(p.commercialReusePermitted,true);
 assert.equal(p.historyStarts,"2001-01-01");
 assert.equal(p.forecastDays,9);
 assert.equal(p.selectableForecastModels,1);
 assert.equal(p.supportsAllPreviousModels,false);
 assert.equal(p.supportsHistoryBackTo1940,false);
 assert.equal(p.safeToReplaceVersion2,false);
});
