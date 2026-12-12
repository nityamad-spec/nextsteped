import { describe, expect, it } from 'vitest';
import { summarize, burst } from '../../scripts/screening-load/metrics.mjs';
describe('screening pressure test measurements',()=>{
 it('reports failed responses and nearest-rank percentiles for 200 candidates',()=>{
  const rows=Array.from({length:200},(_,i)=>({ms:i+1,ok:i!==199,status:i===199?500:200}));
  expect(summarize(rows)).toEqual({requests:200,failures:1,p50_ms:100,p95_ms:190,p99_ms:198,max_ms:200,statuses:{200:199,500:1}});
 });
 it('launches every one of the 200 workers before waiting for completion',async()=>{
  let launched=0;let release:()=>void=()=>{};
  const gate=new Promise<void>(resolve=>{release=resolve;});
  const task=burst(Array.from({length:200}),async()=>{launched++;await gate;});
  expect(launched).toBe(200);release();expect(await task).toBeGreaterThanOrEqual(0);
 });
});
