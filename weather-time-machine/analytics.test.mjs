import test from "node:test";
import assert from "node:assert/strict";
import {CLOUDFLARE_WEB_ANALYTICS_TOKEN} from "./analytics-config.mjs";
import {validCloudflareToken,configureCloudflareAnalytics} from "./analytics.mjs";

function fakeDocument(hostname="anagenisis-meteo-v2.onrender.com"){
 const scripts=[];
 return {
   scripts,
   location:{hostname},
   body:{appendChild(node){scripts.push(node)}},
   getElementById(id){return scripts.find(x=>x.id===id)||null},
   createElement(tag){
     assert.equal(tag,"script");
     return {setAttribute(name,value){this[name]=value}};
   }
 };
}
test("V2 analytics is enabled with the owner-provided public site token",()=>{
 assert.equal(CLOUDFLARE_WEB_ANALYTICS_TOKEN,"c1530104e71d4a478232e68bdf526cc3");
 const doc=fakeDocument();
 assert.equal(configureCloudflareAnalytics(doc),true);
 assert.equal(doc.scripts.length,1);
 assert.equal(doc.scripts[0].type,"module");
 assert.equal(doc.scripts[0].src,"https://static.cloudflareinsights.com/beacon.min.js");
 assert.equal(JSON.parse(doc.scripts[0]["data-cf-beacon"]).token,CLOUDFLARE_WEB_ANALYTICS_TOKEN);
});
test("only Cloudflare's UUID-shaped site tokens can activate the beacon",()=>{
 for(const token of ["","YOUR_TOKEN","<script>alert(1)</script>",
  "../unsafe", "a".repeat(36)]){
   assert.equal(validCloudflareToken(token),false);
   const d=fakeDocument();assert.equal(configureCloudflareAnalytics(d,token),false);
   assert.equal(d.scripts.length,0);
 }
 const token="c1530104e71d4a478232e68bdf526cc3";
 assert.equal(validCloudflareToken("12345678-1234-1234-abcd-1234567890ab"),true);
 const doc=fakeDocument();
 assert.equal(configureCloudflareAnalytics(doc,token),true);
 assert.equal(doc.scripts.length,1);
 assert.equal(doc.scripts[0].src,"https://static.cloudflareinsights.com/beacon.min.js");
 assert.deepEqual(JSON.parse(doc.scripts[0]["data-cf-beacon"]),{token,spa:false});
 assert.equal(configureCloudflareAnalytics(doc,token),false);
 assert.equal(doc.scripts.length,1);
});

test("analytics never counts localhost, CI browser or other production domains",()=>{
 const token=CLOUDFLARE_WEB_ANALYTICS_TOKEN;
 for(const host of ["127.0.0.1","localhost","[::1]",
   "anagenisis-meteo.onrender.com","savaris85-hue.github.io",
   "anagenisis-meteo-v2.onrender.com.evil.example",""]){
   const doc=fakeDocument(host);
   assert.equal(configureCloudflareAnalytics(doc,token),false,host);
   assert.equal(doc.scripts.length,0,host);
 }
 const real=fakeDocument("anagenisis-meteo-v2.onrender.com");
 assert.equal(configureCloudflareAnalytics(real,token),true);
 assert.equal(real.scripts.length,1);
});
