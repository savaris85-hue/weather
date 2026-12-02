import test from "node:test";
import assert from "node:assert/strict";
import {createV3Server} from "./server.mjs";

async function withServer(callback){
 const server=createV3Server();
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
 try{
  const {port}=server.address();
  await callback("http://127.0.0.1:"+port);
 }finally{await new Promise((resolve,reject)=>server.close(e=>e?reject(e):resolve()))}
}
test("V3 local dashboard is served independently, without an analytics beacon",async()=>{
 await withServer(async base=>{
  const response=await fetch(base+"/v3/");
  assert.equal(response.status,200);
  const html=await response.text();
  assert.match(html,/VERSION 3/);
  assert.match(html,/MET Norway/);
  assert.match(html,/NASA POWER/);
  assert.doesNotMatch(html,/analytics\.mjs|api\.open-meteo\.com/);
  assert.match(html,/src="\.\/app\.mjs"/);
 });
});
test("V3 proxy validates dates and model names without calling upstream",async()=>{
 await withServer(async base=>{
  for(const [path,status] of [
   ["/api/archive?latitude=999&longitude=0&start_date=2020-01-01&end_date=2020-01-02",400],
   ["/api/archive?latitude=37.9&longitude=23.7&start_date=1940-01-01&end_date=1940-01-03",422],
   ["/api/archive?latitude=37.9&longitude=23.7&start_date=2020-01-01&end_date=2020-02-01",422],
   ["/api/forecast?latitude=37.9&longitude=23.7&models=best_match",422],
   ["/api/search?name=x",400],
   ["/api/unknown",404],
   ["/../package.json",404]
  ]){
   const response=await fetch(base+path);
   assert.equal(response.status,status,path);
  }
 });
});
