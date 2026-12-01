// LOCAL-ONLY V3 development server. Never deploy this service to Render.
// Uses independently reusable MET Norway + NASA POWER source data, without
// touching Open-Meteo's hosted API or collecting analytics.
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {adaptMetNorway,adaptNasaPower,NASA_POWER_PARAMS} from "./providers.mjs";

const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const PORT=Number(process.env.WTM_V3_PORT||4174);
const cache=new Map();
const TIMEOUT=35000;
const UA="WeatherTimeMachine-V3-local-test/0.1 (https://github.com/savaris85-hue/weather/issues)";
let nextNominatimAt=0;

function json(res,status,body){
 res.writeHead(status,{"content-type":"application/json; charset=utf-8",
  "cache-control":"no-store","access-control-allow-origin":"http://127.0.0.1:"+PORT});
 res.end(JSON.stringify(body));
}
function coordinates(u){
 const lat=Number(u.searchParams.get("latitude")??u.searchParams.get("lat"));
 const lon=Number(u.searchParams.get("longitude")??u.searchParams.get("lon"));
 if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)
  throw Object.assign(Error("Invalid coordinates"),{status:400});
 return {lat,lon};
}
function date(value){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(value||"")||!Number.isFinite(Date.parse(value+"T00:00:00Z")))
  throw Object.assign(Error("Invalid date"),{status:400});
 return value;
}
async function providerJson(url,ttl){
 const key=url.toString();
 const item=cache.get(key);
 if(item&&Date.now()<item.until)return item.body;
 const ctrl=new AbortController();
 const timeout=setTimeout(()=>ctrl.abort(),TIMEOUT);
 try{
  const response=await fetch(key,{signal:ctrl.signal,headers:{
   "user-agent":process.env.WTM_V3_CONTACT?UA+" "+process.env.WTM_V3_CONTACT:UA,
   "accept":"application/json"
  }});
  if(!response.ok)throw Object.assign(Error("Provider HTTP "+response.status),{status:502});
  const body=await response.json();
  cache.set(key,{body,until:Date.now()+ttl});
  if(cache.size>100)cache.delete(cache.keys().next().value);
  return body;
 }finally{clearTimeout(timeout)}
}
async function api(url,res,mode,upstreamOrigin){
 const pathname=url.pathname;
 if(mode==="selfhost"&&(pathname==="/api/forecast"||pathname==="/api/archive")){
  // Forward only supported weather endpoints to an Open-Meteo instance
  // running on this same machine; never to the public hosted API.
  coordinates(url);
  if(pathname==="/api/archive"){
   const from=date(url.searchParams.get("start_date"));
   const to=date(url.searchParams.get("end_date"));
   if(from<"1940-01-01"||to<from||
      (Date.parse(to)-Date.parse(from))/86400000>93)
    throw Object.assign(Error("Invalid historical range"),{status:422});
  }
  const upstream=new URL(pathname.replace("/api/","/v1/"),upstreamOrigin);
  upstream.search=url.search;
  json(res,200,await providerJson(upstream,pathname==="/api/archive"?12*60*60*1000:20*60*1000));
  return;
 }
 if(pathname==="/api/forecast"){
  const {lat,lon}=coordinates(url);
  const model=url.searchParams.get("models")||"met_norway";
  if(model!=="met_norway")throw Object.assign(Error("Only MET Norway is implemented"),{status:422});
  const upstream=new URL("https://api.met.no/weatherapi/locationforecast/2.0/complete");
  upstream.searchParams.set("lat",lat.toFixed(4));
  upstream.searchParams.set("lon",lon.toFixed(4));
  const result=adaptMetNorway(await providerJson(upstream,60*60*1000),lat,lon);
  json(res,200,result);return;
 }
 if(pathname==="/api/archive"){
  const {lat,lon}=coordinates(url);
  const from=date(url.searchParams.get("start_date"));
  const to=date(url.searchParams.get("end_date"));
  const difference=(Date.parse(to)-Date.parse(from))/86400000;
  if(from<"2001-01-01"||difference<0||difference>7)
   throw Object.assign(Error("NASA POWER supports 2001+; max 8 days per request in V3"),{status:422});
  const upstream=new URL("https://power.larc.nasa.gov/api/temporal/hourly/point");
  upstream.searchParams.set("parameters",NASA_POWER_PARAMS.join(","));
  upstream.searchParams.set("community","SB");
  upstream.searchParams.set("latitude",String(lat));
  upstream.searchParams.set("longitude",String(lon));
  upstream.searchParams.set("start",from.replaceAll("-",""));
  upstream.searchParams.set("end",to.replaceAll("-",""));
  upstream.searchParams.set("format","JSON");
  upstream.searchParams.set("time-standard","UTC");
  const result=adaptNasaPower(await providerJson(upstream,12*60*60*1000),lat,lon);
  json(res,200,result);return;
 }
 if(pathname==="/api/search"){
  const name=String(url.searchParams.get("name")||"").trim().slice(0,100);
  if(name.length<2)throw Object.assign(Error("Search needs two characters"),{status:400});
  const language=url.searchParams.get("language")==="en"?"en":"el";
  const upstream=new URL("https://nominatim.openstreetmap.org/search");
  upstream.searchParams.set("q",name);
  upstream.searchParams.set("format","jsonv2");
  upstream.searchParams.set("addressdetails","1");
  upstream.searchParams.set("limit","7");
  upstream.searchParams.set("accept-language",language);
  const wait=Math.max(0,nextNominatimAt-Date.now());
  nextNominatimAt=Date.now()+wait+1100;
  if(wait)await new Promise(r=>setTimeout(r,wait));
  const locations=await providerJson(upstream,24*60*60*1000);
  json(res,200,{results:Array.isArray(locations)?locations.map(p=>({
   name:p.address?.city||p.address?.town||p.address?.village||p.address?.municipality||p.name||p.display_name?.split(",")[0]||name,
   country:p.address?.country||"",latitude:Number(p.lat),longitude:Number(p.lon),timezone:"GMT"
  })).filter(p=>Number.isFinite(p.latitude)&&Number.isFinite(p.longitude)):[]});return;
 }
 json(res,404,{error:"Not found"});
}
const TYPES={".html":"text/html; charset=utf-8",".mjs":"text/javascript; charset=utf-8",
 ".js":"text/javascript; charset=utf-8",".css":"text/css; charset=utf-8",
 ".png":"image/png",".svg":"image/svg+xml",".json":"application/json"};
async function staticFile(requestUrl,res,mode){
 let pathname=decodeURIComponent(requestUrl.split("?")[0]);
 if(pathname==="/"){res.writeHead(302,{location:"/v3/"});res.end();return}
 if(pathname.endsWith("/"))pathname+="index.html";
 const absolute=path.resolve(ROOT,"."+pathname);
 if(!absolute.startsWith(ROOT+path.sep))throw Object.assign(Error("Forbidden path"),{status:403});
 let file=await fs.readFile(absolute);
 if(mode==="selfhost"&&pathname==="/v3/index.html"){
  // Same HTML and graph code as the independent V3 experiment; switch
  // the available model list at the local-only server boundary.
  let html=file.toString("utf8");
  html=html.replace(
   '<option value="met_norway">MET Norway · Global (9 days)</option>',
   '<option value="best_match">Best Match (self-hosted)</option><option value="ecmwf_ifs025">ECMWF IFS</option><option value="ncep_gfs_seamless">NOAA GFS</option><option value="icon_seamless">DWD ICON</option>'
  );
  html=html.replace(
   /<div class="v3-warning">[\s\S]*?<\/div>/,
   '<div class="v3-warning"><strong>VERSION 3 · LOCAL TEST ONLY</strong> — Experimental self-hosted Open-Meteo server (AGPLv3), using CC BY public weather data. Model and historical coverage depend on actually available datasets. Zero-cost 24/7 hosting is NOT guaranteed.</div>'
  );
  html=html.replace(
   'Πρόσφατο ιστορικό NASA POWER',
   'Πρόσφατο ιστορικό ERA5'
  );
  html=html.replace(
   'Τα ιστορικά στοιχεία NASA POWER είναι αναανάλυση MERRA-2 (2001–σήμερα, διαθέσιμη περίοδος)',
   'Τα ιστορικά στοιχεία ERA5 είναι αναανάλυση (1940–σήμερα, όπου έχουν φορτωθεί τα δεδομένα)'
  );
  html=html.replace(
   '<a href="https://api.met.no/" target="_blank" rel="noopener">MET Norway</a> · <a href="https://power.larc.nasa.gov/" target="_blank" rel="noopener">NASA POWER</a>',
   '<a href="https://github.com/open-meteo/open-meteo" target="_blank" rel="noopener">Self-hosted Open-Meteo</a> · <a href="https://cds.climate.copernicus.eu/" target="_blank" rel="noopener">Copernicus ERA5</a>'
  );
  html=html.replace(
   'Open data licences: MET Norway CC BY 4.0; NASA POWER (NASA open data).',
   'Server licence: AGPL-3.0; weather data: CC BY 4.0. Sources include NOAA, DWD, ECMWF and Copernicus.'
  );
  html=html.replace('<script type="module" src="./app.mjs"></script>',
   '<script>window.__V3_SELFHOST__=true;</script><script type="module" src="./app.mjs"></script>');
  file=Buffer.from(html);
 }
 res.writeHead(200,{"content-type":TYPES[path.extname(absolute)]||"application/octet-stream",
  "cache-control":"no-store","x-content-type-options":"nosniff"});
 res.end(file);
}
export function createV3Server(options={}){
 const mode=options.mode==="selfhost"||(!options.mode&&process.env.WTM_V3_MODE==="selfhost")
   ?"selfhost":"independent";
 const upstreamOrigin=options.upstreamOrigin||process.env.WTM_V3_API_URL||"http://127.0.0.1:8080";
 const backend=new URL(upstreamOrigin);
 // This is a local development helper, not a public proxy.
 if(mode==="selfhost"&&
   !(backend.protocol==="http:"&&["localhost","127.0.0.1","[::1]"].includes(backend.hostname)))
  throw Error("V3 self-host backend must use a loopback HTTP address");
 return http.createServer(async(req,res)=>{
  try{
   if(req.method!=="GET")throw Object.assign(Error("Method not allowed"),{status:405});
   const url=new URL(req.url,"http://127.0.0.1:"+PORT);
   if(url.pathname.startsWith("/api/"))await api(url,res,mode,upstreamOrigin);
   else await staticFile(req.url,res,mode);
  }catch(error){
   if(!res.headersSent)json(res,error.status|| (error.code==="ENOENT"?404:502),
     {error:error.message||"Unable to load source data"});
   else res.end();
  }
 });
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 createV3Server().listen(PORT,"127.0.0.1",()=>{
  console.log("Weather Time Machine V3 (LOCAL ONLY): http://127.0.0.1:"+PORT+"/v3/");
 });
}
