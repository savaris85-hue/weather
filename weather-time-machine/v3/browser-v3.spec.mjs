import {test,expect} from "@playwright/test";

// These tests mock ONLY independent MET/NASA local endpoints. No public
// Open-Meteo API is contacted, and no analytics beacons may be emitted.
function fakeHourly(url){
 const query=new URL(url).searchParams;
 const start=query.get("start_date")||new Date(Date.now()-3*86400000).toISOString().slice(0,10);
 const end=query.get("end_date")||new Date(Date.now()+6*86400000).toISOString().slice(0,10);
 const from=Date.parse(start+"T00:00:00Z");
 const to=Date.parse(end+"T00:00:00Z");
 const time=[];
 for(let t=from;t<=to;t+=3600000)time.push(new Date(t).toISOString());
 const fields=["temperature_2m","relative_humidity_2m","pressure_msl","cloud_cover",
  "wind_speed_10m","wind_gusts_10m","wind_direction_10m","precipitation",
  "precipitation_probability","dew_point_2m","weather_code","shortwave_radiation","uv_index"];
 const hourly={time};
 for(const field of fields){
  hourly[field]=time.map((_,i)=>({
   temperature_2m:18+Math.sin(i/5)*5,relative_humidity_2m:60,pressure_msl:1012,
   cloud_cover:30,wind_speed_10m:14,wind_gusts_10m:24,
   wind_direction_10m:210,precipitation:0.1,precipitation_probability:20,
   dew_point_2m:11,weather_code:3,shortwave_radiation:0,uv_index:0
  })[field]);
 }
 return {hourly};
}
async function setup(page){
 const requests=[];
 await page.route(/\/api\/(forecast|archive)\?/,async route=>{
  const u=new URL(route.request().url());
  requests.push(u);
  await route.fulfill({status:200,contentType:"application/json",
   body:JSON.stringify(fakeHourly(u.href))});
 });
 await page.route(/\/api\/search\?/,route=>route.fulfill({status:200,contentType:"application/json",
  body:JSON.stringify({results:[]})}));
 const external=[];
 await page.route(/https:\/\/(?:api\.open-meteo\.com|archive-api\.open-meteo\.com|static\.cloudflareinsights\.com)/,route=>{
  external.push(route.request().url());return route.abort();
 });
 await page.goto("/v3/",{waitUntil:"domcontentloaded"});
 await expect(page.locator("#plot .main-svg").first()).toBeVisible({timeout:30000});
 return {requests,external};
}
test("V3: same chart UI, forecast and historical rows, wind Beaufort and Celsius",async({page},testInfo)=>{
 const {requests,external}=await setup(page);
 await expect(page.locator("#current-temp")).toContainText("°C");
 await expect(page.locator("#current-wind")).toContainText("Bft");
 await expect(page.locator(".v3-warning")).toContainText("LOCAL TEST ONLY");
 await expect(page.locator("#model")).toHaveValue("met_norway");
 const chart=await page.locator("#plot").evaluate(el=>({
  traces:el.data.length,annotations:el.layout?.annotations?.length,
  hasHistory:el.data.some(s=>s.name?.includes("NASA POWER")),
  hasForecast:el.data.some(s=>s.name?.includes("Forecast"))
 }));
 expect(chart.traces).toBeGreaterThan(10);
 expect(chart.annotations).toBeGreaterThan(5);
 expect(chart.hasHistory).toBeTruthy();
 expect(chart.hasForecast).toBeTruthy();
 expect(requests.some(r=>r.pathname==="/api/archive")).toBeTruthy();
 expect(requests.some(r=>r.pathname==="/api/forecast")).toBeTruthy();
 expect(external).toHaveLength(0);
 await page.screenshot({path:testInfo.outputPath("v3-first-render.png"),fullPage:true});
});
test("V3: selecting layers, zooming and changing language preserve charts",async({page})=>{
 const {external}=await setup(page);
 await page.locator("#layers-toggle").click();
 await expect(page.locator("#layer-options input[type=checkbox]")).toHaveCount(14);
 await page.locator("#layer-options input[data-layer=wind_direction_10m]").uncheck();
 await page.locator("#close-layers").click();
 await page.locator("#zoom-in").click();
 await expect(page.locator("#plot .main-svg").first()).toBeVisible();
 await page.locator('[data-lang="en"]').click();
 await expect(page.locator("html")).toHaveAttribute("lang","en");
 await expect(page.locator("#chart-title")).toContainText("History +");
 expect(external).toHaveLength(0);
});
