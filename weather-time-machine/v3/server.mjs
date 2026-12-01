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
async function api(url,res){
 const pathname=url.pathname;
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
async function staticFile(requestUrl,res){
 let pathname=decodeURIComponent(requestUrl.split("?")[0]);
 if(pathname==="/"){res.writeHead(302,{location:"/v3/"});res.end();return}
 if(pathname.endsWith("/"))pathname+="index.html";
 const absolute=path.resolve(ROOT,"."+pathname);
 if(!absolute.startsWith(ROOT+path.sep))throw Object.assign(Error("Forbidden path"),{status:403});
 const file=await fs.readFile(absolute);
 res.writeHead(200,{"content-type":TYPES[path.extname(absolute)]||"application/octet-stream",
  "cache-control":"no-store","x-content-type-options":"nosniff"});
 res.end(file);
}
export function createV3Server(){
 return http.createServer(async(req,res)=>{
  try{
   if(req.method!=="GET")throw Object.assign(Error("Method not allowed"),{status:405});
   const url=new URL(req.url,"http://127.0.0.1:"+PORT);
   if(url.pathname.startsWith("/api/"))await api(url,res);
   else await staticFile(req.url,res);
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
