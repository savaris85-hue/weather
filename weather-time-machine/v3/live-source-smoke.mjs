// Optional one-shot external check on GitHub Actions. Never run as monitoring
// and do not send user information to upstream sources.
import {adaptMetNorway,adaptNasaPower,NASA_POWER_PARAMS} from "./providers.mjs";

async function check(label,url,adapter){
 const ctrl=new AbortController();
 const timeout=setTimeout(()=>ctrl.abort(),24000);
 try{
  const response=await fetch(url,{signal:ctrl.signal,headers:{
   "accept":"application/json",
   "user-agent":"WeatherTimeMachine-V3-data-compatibility-test/0.1 (https://github.com/savaris85-hue/weather/issues)"
  }});
  if(!response.ok)throw Error("HTTP "+response.status+" "+(await response.text()).slice(0,250));
  const result=adapter(await response.json(),37.89,23.74);
  const fields=result.hourly||{};
  const rowCount=fields.time?.length||0;
  if(rowCount<1)throw Error("Empty provider response");
  const coverage=Object.entries(fields)
   .filter(([name])=>name!=="time")
   .map(([name,values])=>[name,values.filter(Number.isFinite).length]);
  console.log("OK",label,"points=",rowCount,"finite values by field:",JSON.stringify(coverage));
  return true;
 }catch(error){
  console.error("PROVIDER CHECK FAILED",label,error.name+": "+error.message);
  return false;
 }finally{clearTimeout(timeout)}
}
const met=new URL("https://api.met.no/weatherapi/locationforecast/2.0/complete");
met.searchParams.set("lat","37.89");met.searchParams.set("lon","23.74");
const nasa=new URL("https://power.larc.nasa.gov/api/temporal/hourly/point");
for(const [k,v] of Object.entries({
 parameters:NASA_POWER_PARAMS.join(","),community:"SB",latitude:"37.89",
 longitude:"23.74",start:"20250601",end:"20250602",format:"JSON",
 "time-standard":"UTC"
}))nasa.searchParams.set(k,v);
const results=await Promise.all([
 check("MET Norway global forecast",met,adaptMetNorway),
 check("NASA POWER 2025 hourly history",nasa,adaptNasaPower)
]);
if(results.some(value=>!value))process.exitCode=1;
