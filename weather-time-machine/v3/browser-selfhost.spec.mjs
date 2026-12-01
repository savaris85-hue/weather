import {test,expect} from "@playwright/test";

function responseFor(url){
 const u=new URL(url);
 const start=u.searchParams.get("start_date")||new Date(Date.now()-6*86400000).toISOString().slice(0,10);
 const end=u.searchParams.get("end_date")||new Date(Date.now()+11*86400000).toISOString().slice(0,10);
 const days=Math.round((Date.parse(end)-Date.parse(start))/86400000);
 const time=Array.from({length:Math.max(1,(days+1)*24)},(_,i)=>
  new Date(Date.parse(start+"T00:00:00Z")+i*3600000).toISOString());
 const hourly={time};
 for(const field of (u.searchParams.get("hourly")||"").split(",").filter(Boolean)){
  hourly[field]=time.map((_,i)=>({
   temperature_2m:18,relative_humidity_2m:60,precipitation:0,
   pressure_msl:1012,cloud_cover:25,wind_speed_10m:14,wind_gusts_10m:24,
   wind_direction_10m:230,weather_code:3,dew_point_2m:9,
   shortwave_radiation:0,uv_index:0,precipitation_probability:10
  })[field]??null);
 }
 return {hourly};
}
test("V3 self-host mode retains four models, historical data, timeline and language UI",async({page},testInfo)=>{
 const requests=[];
 await page.route(/\/api\/(forecast|archive)\?/,async route=>{
  requests.push(new URL(route.request().url()));
  await route.fulfill({status:200,contentType:"application/json",
   body:JSON.stringify(responseFor(route.request().url()))});
 });
 const external=[];
 await page.route(/https:\/\/(?:api\.open-meteo\.com|archive-api\.open-meteo\.com|static\.cloudflareinsights\.com)/,route=>{
  external.push(route.request().url());return route.abort();
 });
 await page.goto("/v3/",{waitUntil:"domcontentloaded"});
 await expect(page.locator("#plot .main-svg").first()).toBeVisible({timeout:30000});
 await expect(page.locator("#model option")).toHaveCount(4);
 await expect(page.locator("#model")).toHaveValue("best_match");
 await expect(page.locator("#current-temp")).toContainText("°C");
 await expect(page.locator("#current-wind")).toContainText("Bft");
 expect(requests.some(r=>r.pathname==="/api/archive")).toBeTruthy();
 expect(requests.some(r=>r.pathname==="/api/forecast")).toBeTruthy();
 await page.locator("#model").selectOption("ncep_gfs_seamless");
 await expect(page.locator("#chart-title")).toContainText("NOAA GFS");
 expect(requests.some(r=>r.searchParams.get("models")==="ncep_gfs_seamless")).toBeTruthy();
 await page.locator('[data-lang="en"]').click();
 await expect(page.locator("html")).toHaveAttribute("lang","en");
 await expect(page.locator("#plot .main-svg").first()).toBeVisible();
 await expect(page.locator(".v3-warning")).toContainText("self-hosted");
 expect(external).toHaveLength(0);
 await page.screenshot({path:testInfo.outputPath("v3-selfhost-dashboard.png"),fullPage:true});
});

test("ERA5 dates before 2001 and climatology use only local endpoints",async({page})=>{
 const requests=[];
 const external=[];
 await page.route(/https:\/\/(?:api\.open-meteo\.com|archive-api\.open-meteo\.com)/,route=>{
  external.push(route.request().url());return route.abort();
 });
 await page.route(/\/api\/(forecast|archive)\?/,route=>{
  requests.push(new URL(route.request().url()));
  return route.fulfill({status:200,contentType:"application/json",body:JSON.stringify(responseFor(route.request().url()))});
 });
 await page.goto("/v3/",{waitUntil:"domcontentloaded"});
 await expect(page.locator("#load")).toBeEnabled({timeout:30000});
 await expect(page.locator("#start")).toHaveAttribute("min","1940-01-01");
 await page.locator("#start").fill("1940-06-01");
 await page.locator("#end").fill("1940-06-02");
 await page.locator("#load").click();
 await expect(page.locator("#status")).toContainText("✓",{timeout:30000});
 expect(requests.some(r=>r.pathname==="/api/archive"&&r.searchParams.get("start_date")<="1940-06-01"&&r.searchParams.get("end_date")>="1940-06-02")).toBeTruthy();
 await page.locator("#start").fill("1950-06-01");
 await page.locator("#end").fill("1950-06-02");
 await page.locator("#load").click();
 await expect(page.locator("#status")).toContainText("✓",{timeout:30000});
 await page.locator("#climate-years").evaluate(el=>{el.value="1";el.dispatchEvent(new Event("change",{bubbles:true}));});
 await expect.poll(()=>requests.some(r=>r.pathname==="/api/archive"&&r.searchParams.get("start_date")==="1949-06-01"),{timeout:30000}).toBeTruthy();
 expect(external).toHaveLength(0);
});
