import test from "node:test";
import assert from "node:assert/strict";
import {validateRange,splitDateChunks} from "./data.mjs";
import {historicalSamplesWindows,historicalSamplesCustomRange} from "./climate.mjs";
test("ERA5 permits 1940 but NASA starts in 2001",()=>{
 assert.doesNotThrow(()=>validateRange("1940-06-01","1940-06-02","1940-01-01"));
 assert.throws(()=>validateRange("1939-12-31","1940-01-01","1940-01-01"));
 assert.throws(()=>validateRange("1940-06-01","1940-06-02"));
 assert.doesNotThrow(()=>validateRange("2001-01-01","2001-01-02"));
});
test("climate baseline respects source year and NASA eight-day requests",()=>{
 assert.deepEqual(historicalSamplesWindows("2002-06-01","2002-06-02",44,2002,2001).map(w=>w.year),[2001]);
 assert.throws(()=>historicalSamplesCustomRange("2025-06-01","2025-06-02",2000,2001,2001));
 assert.equal(historicalSamplesCustomRange("1950-06-01","1950-06-02",1940,1941,1940).length,2);
 assert.deepEqual(splitDateChunks("2001-01-01","2001-01-17",8).map(c=>[c.start,c.end]),[["2001-01-01","2001-01-08"],["2001-01-09","2001-01-16"],["2001-01-17","2001-01-17"]]);
});
