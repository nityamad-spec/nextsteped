import {describe,it,expect} from 'vitest';
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync,mkdirSync,rmSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
const script='scripts/screening-load/pipeline.mjs';
const mock='./scripts/screening-load/testing/fake-cloud.mjs';
describe('load pipeline command wiring without live services',()=>{
 it('initializes locally, blocks unapproved live commands, and generates an honest unrun report',()=>{
  const id=`cli-${randomUUID()}`,dir=`/tmp/screening-load/${id}`;
  try{
   execFileSync('bun',[script,'init',id]);const m=JSON.parse(readFileSync(`${dir}/manifest.json`,'utf8'));expect(m.waves).toHaveLength(4);expect(m.config.maxExecutions).toBe(2000);expect(m.measurements).toEqual([]);
   expect(()=>execFileSync('bun',[script,'preflight',id],{env:{...process.env,SCREENING_LOAD_OPT_IN:'no'},stdio:'pipe'})).toThrow();
   execFileSync('bun',[script,'report',id]);expect(readFileSync(`${dir}/REPORT.md`,'utf8')).toContain('not passed/not run');
  }finally{rmSync(dir,{recursive:true,force:true});}
 });
 it('exercises setup, two-step sign-in, real-path sample/grading calls, pending resume, repeat claim, inspect and cleanup using local transport only',()=>{
  const id=`mock-${randomUUID()}`,dir=`/tmp/screening-load/${id}`;mkdirSync(dir,{recursive:true});
  try{
   execFileSync('bun',[script,'init',id]);const m=JSON.parse(readFileSync(`${dir}/manifest.json`,'utf8'));Object.assign(m.config,{serialCanary:true,judge0Concurrency:null,judge0RequestsPerMinute:null,maxExecutions:2000,limitsConfirmed:false,safeWindowConfirmed:false});writeFileSync(`${dir}/manifest.json`,JSON.stringify(m));writeFileSync(`${dir}/admin.json`,JSON.stringify({access_token:'local-only-not-a-real-key'}));
   const env={...process.env,VITE_SUPABASE_URL:'https://mock-cloud.invalid',VITE_SUPABASE_PUBLISHABLE_KEY:'local-only',SCREENING_LOAD_OPT_IN:'yes',SCREENING_ADMIN_SESSION_FILE:`${dir}/admin.json`,SCREENING_FAKE_CLOUD_FILE:`${dir}/fake.json`};
   const run=(command:string)=>execFileSync('bun',['--preload',mock,script,command,id],{env,stdio:'pipe'}).toString();
   expect(run('canary')).toContain('integrity passed for 2 candidates');
   const done=JSON.parse(readFileSync(`${dir}/manifest.json`,'utf8'));expect(done.canary.integrity.ok).toBe(true);expect(done.canary.hall).toMatch(/^[A-Z0-9]{4,12}$/);for(const c of done.canary.candidates){expect(c.pageId).toMatch(/^[a-f0-9]{32}$/);expect(c.token).toMatch(/^[a-f0-9]{64}$/);}expect(done.reservedExecutions).toBe(8);expect(done.providerPeak).toBe(1);expect(done.canary.integrity.answers).toBe(10);expect(done.canary.integrity.completedEvaluations).toBe(10);
   run('inspect');const fake=JSON.parse(readFileSync(`${dir}/fake.json`,'utf8'));expect(fake.calls.filter((c:any)=>c.action==='run_samples')).toHaveLength(2);expect(fake.calls.filter((c:any)=>c.path==='/functions/v1/grade-screening-attempt')).toHaveLength(13);
   run('cleanup');const clean=JSON.parse(readFileSync(`${dir}/fake.json`,'utf8'));for(const t of ['screening_tests','screening_candidates','screening_attempts','screening_questions','screening_sections','screening_coding_tests','screening_answers','screening_evaluations'])expect(clean.tables[t]??[]).toHaveLength(0);
   const report=JSON.parse(readFileSync(`${dir}/report.json`,'utf8'));expect(report.cleanup.allFixturesRemoved).toBe(true);expect(JSON.stringify(report)).not.toContain('local-only-not-a-real-key');
  }finally{rmSync(dir,{recursive:true,force:true});}
 },30000);
});
