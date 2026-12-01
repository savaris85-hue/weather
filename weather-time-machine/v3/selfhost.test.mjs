import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import {createV3Server} from "./server.mjs";

async function start(server){
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
 return "http://127.0.0.1:"+server.address().port;
}
async function stop(...servers){
 for(const server of servers)await new Promise((resolve,reject)=>
  server.close(error=>error?reject(error):resolve()));
}
test("optional Open-Meteo server mode only contacts a locally self-hosted backend",async()=>{
 const paths=[];
 const backend=http.createServer((req,res)=>{
  paths.push(req.url);
  res.writeHead(200,{"content-type":"application/json"});
  res.end(JSON.stringify({hourly:{time:["2026-12-01T10:00"],temperature_2m:[18]}}));
 });
 const local=await start(backend);
 const frontend=createV3Server({mode:"selfhost",upstreamOrigin:local});
 const base=await start(frontend);
 try{
  const page=await fetch(base+"/v3/");
  assert.equal(page.status,200);
  const html=await page.text();
  assert.match(html,/__V3_SELFHOST__=true/);
  assert.match(html,/ecmwf_ifs025/);
  assert.match(html,/NOAA GFS/);
  assert.doesNotMatch(html,/<option value="met_norway">/);
  const weather=await fetch(base+"/api/forecast?latitude=37.9&longitude=23.7&models=ecmwf_ifs025&hourly=temperature_2m");
  assert.equal(weather.status,200);
  const payload=await weather.json();
  assert.deepEqual(payload.hourly.temperature_2m,[18]);
  assert.ok(paths[0].startsWith("/v1/forecast?"));
  assert.ok(paths[0].includes("models=ecmwf_ifs025"));
  const history=await fetch(base+"/api/archive?latitude=37.9&longitude=23.7&start_date=1940-01-01&end_date=1940-01-04&hourly=temperature_2m");
  assert.equal(history.status,200);
  assert.ok(paths[1].startsWith("/v1/archive?"));
  assert.equal((await fetch(base+"/api/archive?latitude=37.9&longitude=23.7&start_date=1939-01-01&end_date=1939-01-04")).status,422);
  assert.equal((await fetch(base+"/api/archive?latitude=37.9&longitude=23.7&start_date=2020-01-01&end_date=2021-01-01")).status,422);
 }finally{await stop(frontend,backend)}
});
test("local self-host development proxy never redirects to untrusted or public API hosts",()=>{
 for(const bad of ["https://api.open-meteo.com","http://example.org",
  "file:///tmp/","http://127.0.0.1.evil.example:8080"]){
  assert.throws(()=>createV3Server({mode:"selfhost",upstreamOrigin:bad}),/loopback/);
 }
});
