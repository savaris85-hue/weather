// Version 3: independent sources available for commercial reuse.
// These adapters NEVER manufacture missing weather observations or hours.
export const SOURCE_CREDITS={
 forecast:"MET Norway Locationforecast 2.0 (CC BY 4.0)",
 history:"NASA POWER / MERRA-2 (US Government open data)"
};
const EMPTY_FIELDS=[
 "temperature_2m","relative_humidity_2m","precipitation","pressure_msl",
 "cloud_cover","wind_speed_10m","wind_direction_10m","weather_code",
 "dew_point_2m","wind_gusts_10m","shortwave_radiation",
 "precipitation_probability","uv_index"
];
function valid(value){
 return Number.isFinite(value)&&value!==-999&&value!==-9999?value:null;
}
function num(value){
 return typeof value==="number"&&Number.isFinite(value)?value:null;
}
export function asOpenMeteoHourly(rows,latitude,longitude){
 const hourly={time:[]};
 for(const field of EMPTY_FIELDS)hourly[field]=[];
 for(const row of rows){
   hourly.time.push(row.time);
   for(const field of EMPTY_FIELDS)hourly[field].push(valid(row[field]));
 }
 return {latitude,longitude,timezone:"GMT",hourly_units:{},hourly};
}
// Weather codes reflect MET.no's actual symbol categories, not fabricated observations.
const SYMBOLS={
 clearsky:0,fair:1,partlycloudy:2,cloudy:3,fog:45,
 lightrain:61,rain:63,heavyrain:65,
 lightsleet:66,sleet:67,heavysleet:67,
 lightsnow:71,snow:73,heavysnow:75,
 lightrainshowers:80,rainshowers:81,heavyrainshowers:82,
 lightsnowshowers:85,snowshowers:86,heavysnowshowers:86,
 rainandthunder:95,heavyrainandthunder:95,heavyrainshowersandthunder:95,
 snowandthunder:95,rainshowersandthunder:95
};
export function metSymbolToWeatherCode(symbol){
 const key=String(symbol||"").replace(/_(day|night|polartwilight)$/,"");
 return SYMBOLS[key]??null;
}
export function adaptMetNorway(json,latitude,longitude){
 const points=json?.properties?.timeseries;
 if(!Array.isArray(points))throw Error("Invalid MET Norway forecast response");
 const rows=points.flatMap(point=>{
   const d=point.data?.instant?.details||{};
   const next=point.data?.next_1_hours;
   const symbol=next?.summary?.symbol_code ??
     point.data?.next_6_hours?.summary?.symbol_code ??
     point.data?.next_12_hours?.summary?.symbol_code;
   const timestamp=Date.parse(point.time);
   if(!Number.isFinite(timestamp))return [];
   return [{
     time:new Date(timestamp).toISOString(),
     temperature_2m:num(d.air_temperature),
     relative_humidity_2m:num(d.relative_humidity),
     precipitation:num(next?.details?.precipitation_amount),
     precipitation_probability:num(next?.details?.probability_of_precipitation),
     pressure_msl:num(d.air_pressure_at_sea_level),
     cloud_cover:num(d.cloud_area_fraction),
     dew_point_2m:num(d.dew_point_temperature),
     wind_speed_10m:num(d.wind_speed)===null?null:d.wind_speed*3.6,
     wind_gusts_10m:num(d.wind_speed_of_gust)===null?null:d.wind_speed_of_gust*3.6,
     wind_direction_10m:num(d.wind_from_direction),
     weather_code:metSymbolToWeatherCode(symbol),
     // The API does not include global actual UV/radiation in this data model.
     uv_index:null,shortwave_radiation:null
   }];
 });
 return asOpenMeteoHourly(rows,latitude,longitude);
}
const NASA_FIELDS={
 T2M:"temperature_2m",RH2M:"relative_humidity_2m",
 T2MDEW:"dew_point_2m",WS10M:"wind_speed_10m",
 WD10M:"wind_direction_10m",PRECTOTCORR:"precipitation",
 PS:"pressure_msl"
};
export const NASA_POWER_PARAMS=Object.keys(NASA_FIELDS);
export function adaptNasaPower(json,latitude,longitude){
 const p=json?.properties?.parameter;
 if(!p||typeof p!=="object")throw Error("Invalid NASA POWER historical response");
 const keys=[...new Set(Object.values(p).flatMap(values=>Object.keys(values||{})))].sort();
 const rows=[];
 for(const key of keys){
   if(!/^\d{10}$/.test(key))continue;
   const iso=key.slice(0,4)+"-"+key.slice(4,6)+"-"+key.slice(6,8)+"T"+key.slice(8,10)+":00:00Z";
   if(!Number.isFinite(Date.parse(iso)))continue;
   const row={time:iso};
   for(const [source,field] of Object.entries(NASA_FIELDS)){
     const input=valid(p[source]?.[key]);
     if(input===null)row[field]=null;
     else if(field==="pressure_msl")row[field]=null; // NASA PS is surface pressure, not sea-level pressure.
     else if(field==="wind_speed_10m")row[field]=input*3.6;
     else row[field]=input;
   }
   // Source lacks cloud, WMO code and probability. These must stay missing.
   rows.push(row);
 }
 return asOpenMeteoHourly(rows,latitude,longitude);
}
export function verifyV3Parity(){
 return {
   forecastSource:"MET Norway",
   historicalSource:"NASA POWER (MERRA-2)",
   commercialReusePermitted:true,
   historyStarts:"2001-01-01",
   forecastDays:9,
   selectableForecastModels:1,
   preservesWeatherUI:true,
   supportsHistoryBackTo1940:false,
   supportsAllPreviousModels:false,
   safeToReplaceVersion2:false,
   gapsAreNull:true
 };
}
