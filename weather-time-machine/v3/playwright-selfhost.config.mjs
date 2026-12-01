import {defineConfig} from "@playwright/test";
export default defineConfig({
 testDir:".",testMatch:"browser-selfhost.spec.mjs",
 timeout:60000,expect:{timeout:20000},workers:1,retries:0,
 reporter:[["list"]],outputDir:"./test-results-selfhost",
 use:{
  baseURL:"http://127.0.0.1:4175",
  browserName:"chromium",
  viewport:{width:1600,height:1050},
  screenshot:"only-on-failure",
  trace:"retain-on-failure"
 },
 webServer:{
  command:"WTM_V3_MODE=selfhost WTM_V3_PORT=4175 node weather-time-machine/v3/server.mjs",
  url:"http://127.0.0.1:4175/v3/",
  reuseExistingServer:!process.env.CI,
  timeout:30000
 }
});