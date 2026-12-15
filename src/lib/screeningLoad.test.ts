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

import { screeningHallCode, HALL_CODE_FORMAT, fixtureIssues, assertFixture, screeningPageId, allocationRows, DEFAULT_ALLOCATION, plannedReservations, schedule, assertNextWave, validateLimits, seeded, delayFor, batches, scenarioExpectation, integritySummary, ProviderGate, Checkpoints, durableStep, reconcileGrading } from '../../scripts/screening-load/workflow.mjs';
import { reportData, markdownReport } from '../../scripts/screening-load/report.mjs';
const limits = {seed:2004, allocation:DEFAULT_ALLOCATION, judge0Concurrency:2, judge0RequestsPerMinute:1200, maxExecutions:2000, limitsConfirmed:true, safeWindowConfirmed:true, pricePerSubmission:0.0017};
const singleAllocation={normal:200,offline:0,second_device:0,closed_window:0,retake:0};
const singleLimits={...limits,runShape:'single_burst',unthrottledBurst:true,allocation:singleAllocation,judge0Concurrency:null,judge0RequestsPerMinute:null,limitsConfirmed:false};
describe('approved single unthrottled burst rules',()=>{
 it('contains exactly one 200-candidate burst with 600 grading reservations and no repeated canary',()=>{
  expect(schedule('single_burst')).toEqual([{pass:'burst',wave:1,size:200}]);
  expect(allocationRows(singleAllocation)).toHaveLength(200);expect(allocationRows(singleAllocation).every(s=>s==='normal')).toBe(true);
  expect(plannedReservations(singleAllocation,'single_burst')).toBe(600);expect(()=>schedule('other')).toThrow(/Run shape/);
 });
 it('allows the explicit unthrottled mode only for the approved single-burst workload',()=>{
  expect(()=>validateLimits(singleLimits)).not.toThrow();expect(()=>validateLimits({...singleLimits,unthrottledBurst:false})).toThrow(/explicitly approved/);
  expect(()=>validateLimits({...limits,unthrottledBurst:true})).toThrow(/restricted/);expect(()=>validateLimits({...singleLimits,allocation:{...singleAllocation,normal:199,offline:1}})).toThrow(/200 normal/);
  expect(()=>validateLimits({...singleLimits,maxExecutions:599})).toThrow(/exceeds/);expect(()=>validateLimits({...singleLimits,maxExecutions:2001})).toThrow(/hard cap/);
 });
 it('releases all provider calls without pacing while retaining the hard execution accounting',async()=>{
  const waits:number[]=[],releases:(()=>void)[]=[];let active=0,startedResolve:()=>void=()=>{};
  const allStarted=new Promise<void>(r=>{startedResolve=r;});const gate=new ProviderGate({concurrency:1,requestsPerMinute:1,unthrottled:true},{clock:()=>0,wait:async(ms:number)=>{waits.push(ms);}});
  const jobs=Array.from({length:200},()=>gate.run(async()=>{active++;if(active===200)startedResolve();await new Promise<void>(r=>releases.push(r));active--;},1));
  await allStarted;expect(gate.peak).toBe(200);releases.forEach(r=>r());await Promise.all(jobs);expect(waits.every(ms=>ms===0)).toBe(true);
 });
 it('reports the selected workload and estimated cost instead of four-wave constants',()=>{
  const manifest={runId:'single',status:'completed',config:{...singleLimits,pricePerSubmission:0.0017},waves:[{pass:'burst',wave:1,status:'completed'}],canaryEvidence:{runId:'canary-20261214-2329',integrityPassed:true},reservedExecutions:600,failures:[]};
  const data=reportData(manifest,[]);expect(data.configured.waves).toBe(1);expect(data.configured.runShape).toBe('single_burst');expect(data.provider.expectedDefaultActualExecutions).toBe(600);expect(data.provider.expectedDefaultActualCostUsd).toBeCloseTo(1.02);expect(data.canary).toEqual(manifest.canaryEvidence);
 });
});
describe('four-wave real-provider pipeline rules',()=>{
 it('has four sequential waves of 200 with both pacing styles (800 total)',()=>{
  const waves=schedule();expect(waves.map(w=>[w.pass,w.wave,w.size])).toEqual([['realistic',1,200],['realistic',2,200],['burst',3,200],['burst',4,200]]);expect(waves.reduce((n,w)=>n+w.size,0)).toBe(800);
 });
 it('assigns 200 candidates to the explicit selected scenarios',()=>{
  const rows=allocationRows();expect(rows).toHaveLength(200);expect(Object.fromEntries(Object.keys(DEFAULT_ALLOCATION).map(k=>[k,rows.filter(s=>s===k).length]))).toEqual({normal:50,offline:50,second_device:25,closed_window:25,retake:50});
 });
 it('rejects invalid allocations rather than silently changing the candidate count',()=>{
  expect(()=>allocationRows({...DEFAULT_ALLOCATION,normal:49})).toThrow(/wave size/);expect(()=>allocationRows({...DEFAULT_ALLOCATION,voice:0})).toThrow();
 });
 it('does not overlap waves or continue after missing integrity',()=>{
  expect(()=>assertNextWave([{status:'running'}])).toThrow();expect(()=>assertNextWave([{status:'completed',integrity:{ok:false}}])).toThrow();expect(()=>assertNextWave([{status:'completed',integrity:{ok:true}}])).not.toThrow();
 });
 it('requires provider limits, execution budget and the operator safe-window confirmation',()=>{
  for(const key of ['judge0Concurrency','judge0RequestsPerMinute','maxExecutions'])expect(()=>validateLimits({...limits,[key]:null})).toThrow();
  expect(()=>validateLimits({...limits,safeWindowConfirmed:false})).toThrow();expect(()=>validateLimits({...limits,limitsConfirmed:false})).toThrow();expect(()=>validateLimits({...limits,maxExecutions:7},{full:false})).toThrow();expect(()=>validateLimits({...limits,maxExecutions:2001})).toThrow(/hard cap/);expect(()=>validateLimits(limits)).not.toThrow();
 });
 it('blocks the complete workload before spending when the approved cap is too small',()=>{expect(plannedReservations()).toBe(1808);expect(()=>validateLimits({...limits,maxExecutions:1807})).toThrow(/exceeds/);expect(()=>validateLimits({...limits,maxExecutions:2000})).not.toThrow();expect(()=>validateLimits({...limits,maxExecutions:2000},{full:false})).not.toThrow();});
 it('allows only an explicitly approved serial canary without claiming provider limits',()=>{const c={...limits,serialCanary:true,judge0Concurrency:null,judge0RequestsPerMinute:null,limitsConfirmed:false};expect(()=>validateLimits(c,{full:false})).not.toThrow();expect(()=>validateLimits(c,{full:true})).toThrow();expect(()=>validateLimits({...c,serialCanary:false},{full:false})).toThrow();});
 it('creates the exact 32-character lowercase-hex page identity required by the server',()=>{expect(screeningPageId(Uint8Array.from({length:16},(_,i)=>i))).toBe('000102030405060708090a0b0c0d0e0f');expect(()=>screeningPageId(new Uint8Array(15))).toThrow(/16 bytes/);});
 it('creates hall codes in the stored uppercase format',()=>{expect(screeningHallCode(Uint8Array.from([0xab,0xcd,0x0e,0xf1]))).toBe('ABCD0EF1');expect(screeningHallCode(Uint8Array.from([0xab,0xcd,0x0e,0xf1]))).toMatch(HALL_CODE_FORMAT);expect('abcd0ef1').not.toMatch(HALL_CODE_FORMAT);expect(()=>screeningHallCode(new Uint8Array(7))).toThrow(/2 to 6 bytes/);});
 it('refuses malformed test data before any write',()=>{
  const good={test:{id:'54a7de9f-0000-4000-8000-000000000001',title:'[Load x] canary wave 0',hall_code:'ABCD0EF1',ranking_criteria:{type:'top_n',count:10}},sections:[{title:'A',kind:'aptitude',position:1,duration_minutes:10,weight_percent:40},{title:'C',kind:'coding',position:2,duration_minutes:10,weight_percent:60}],questions:[{set_id:'set_1',position:1,prompt:'p',format:'mcq',options:['42','0'],correct_option_id:'opt_1',difficulty:'easy',difficulty_estimate:0.4,bloom_level:1,expected_time_seconds:120},{set_id:'set_1',position:1,prompt:'p',format:'coding',language:'python',difficulty:'easy',difficulty_estimate:0.4,bloom_level:1,expected_time_seconds:120}],cases:[{label:'Case 1',position:1,points:1}],candidates:[{full_name:'Synthetic 1',email:'load-1@example.invalid'}]};
  expect(fixtureIssues(good)).toEqual([]);
  expect(fixtureIssues({...good,test:{...good.test,hall_code:'abcd0ef1'}})).toEqual(['test.hall_code: 4-12 uppercase letters or digits']);
  expect(()=>assertFixture({...good,test:{...good.test,hall_code:'abcd0ef1'}})).toThrow(/refused before any write/);
  expect(fixtureIssues({...good,sections:[good.sections[0]]})).toContain('sections: weights must total 100');
  expect(fixtureIssues({...good,questions:[{...good.questions[0],correct_option_id:'opt_3'}]})).toContain('question 1.correct_option_id: must name one of the choices');
  expect(fixtureIssues({...good,questions:[{...good.questions[1],language:'java',bloom_level:7}]})).toEqual(['question 1.bloom_level: 1-6','question 1.language: python only']);
  expect(fixtureIssues({...good,candidates:[{full_name:' ',email:'nope'}]})).toEqual(['candidate 1.full_name: 1-200 characters','candidate 1.email: invalid']);
 });
 it('uses reproducible varied think times and no delays in burst mode',()=>{
  const a=seeded(123),b=seeded(123);expect(Array.from({length:5},()=>delayFor(a,'coding','realistic'))).toEqual(Array.from({length:5},()=>delayFor(b,'coding','realistic')));expect(delayFor(seeded(1),'coding','burst')).toBe(0);expect(delayFor(seeded(2),'coding','realistic')).toBeGreaterThanOrEqual(30000);
 });
 it('reconnects in ordered batches of no more than 40 and settles only the last batch',()=>{
  const events=Array.from({length:85},(_,i)=>({seq:i+1}));const out=batches(events);expect(out.map(b=>b.events.length)).toEqual([40,40,5]);expect(out.map(b=>b.more)).toEqual([true,true,false]);expect(out.flatMap(b=>b.events)).toEqual(events);
 });
 it('distinguishes normal submissions, device closures and archived retakes',()=>{
  expect(scenarioExpectation('normal')).toEqual({status:'submitted',closedReason:null,answers:5,archived:0});expect(scenarioExpectation('second_device').closedReason).toBe('other_device');expect(scenarioExpectation('closed_window').answers).toBe(1);expect(scenarioExpectation('retake').archived).toBe(1);
 });
 it('requires saved answers, completed evaluations and current ranking after a retake',()=>{
  const expectedAnswers=Object.fromEntries(Array.from({length:5},(_,i)=>[`q${i}`,{answer_text:'42'}]));
  const c={candidate_id:'c',label:'candidate-1',scenario:'retake',expectedScore:100,expectedAnswers};
  const attempts=[{id:'old',candidate_id:'c',status:'archived',warning_count:2},{id:'now',candidate_id:'c',status:'submitted',closed_reason:null}];
  const answers=[{attempt_id:'old',question_id:'q0',answer_text:'42'},...Object.keys(expectedAnswers).map(question_id=>({attempt_id:'now',question_id,answer_text:'42'}))];
  const evaluations=Object.keys(expectedAnswers).map(question_id=>({attempt_id:'now',question_id,status:'completed'}));const results=[{candidate_id:'c',composite_score:100,evaluation_status:'completed',rank:1}];
  expect(integritySummary([c],attempts,answers,evaluations,results).ok).toBe(true);
  expect(integritySummary([c],attempts,answers.slice(1),evaluations,results).ok).toBe(false);
  expect(integritySummary([c],attempts,answers,evaluations.slice(1),results).ok).toBe(false);
  expect(integritySummary([c],attempts,answers,evaluations,[{...results[0],composite_score:90}]).ok).toBe(false);
 });
 it('records a write intent first and never resends a completed mutation',async()=>{
  const state:any={};const seen:any[]=[];let calls=0;
  const flush=async()=>{seen.push(JSON.parse(JSON.stringify(state)));};
  expect(await durableStep(state,'submit',async()=>{calls++;return {status:'submitted'};},flush)).toEqual({status:'submitted'});
  expect(seen[0].steps.submit).toEqual({started:true});expect(seen[1].steps.submit.done).toBe(true);
  await durableStep(state,'submit',async()=>{calls++;},flush);expect(calls).toBe(1);
 });
 it('refuses an uncertain interrupted write instead of guessing its result',async()=>{
  let called=false;await expect(durableStep({steps:{submit:{started:true}}},'submit',async()=>{called=true;},async()=>{})).rejects.toThrow(/Uncertain operation/);expect(called).toBe(false);
 });
 it('serializes checkpoint writes and groups concurrent workers into shared writes',async()=>{
  let active=0,peak=0,saves=0;const cp=new Checkpoints(async()=>{active++;peak=Math.max(peak,active);await Promise.resolve();saves++;active--;});await Promise.all(Array.from({length:200},()=>cp.flush()));expect(peak).toBe(1);expect(saves).toBeGreaterThanOrEqual(1);expect(saves).toBeLessThanOrEqual(2);
 });
 it('never resolves a checkpoint before the caller\'s own change is written',async()=>{
  const state:number[]=[];let written:number[]=[];
  const cp=new Checkpoints(async()=>{const snapshot=[...state];await new Promise(r=>setTimeout(r,2));written=snapshot;});
  await Promise.all(Array.from({length:50},async(_,n)=>{await new Promise(r=>setTimeout(r,n%7));state.push(n);await cp.flush();expect(written).toContain(n);}));
  expect(written).toHaveLength(50);
 });
 it('reports a failed checkpoint write to every waiting worker and recovers on the next write',async()=>{
  let fail=true,saves=0;const cp=new Checkpoints(async()=>{if(fail)throw new Error('disk full');saves++;});
  const results=await Promise.allSettled([cp.flush(),cp.flush(),cp.flush()]);expect(results.every(r=>r.status==='rejected')).toBe(true);
  fail=false;await cp.flush();expect(saves).toBe(1);
 });
 it('reconciles only interrupted grading steps from stored evaluation states',()=>{
  const q=(n:number)=>`00000000-0000-4000-8000-00000000000${n}`;
  const c:any={label:'candidate-1',steps:{personal_signin:{done:true,value:1},[`grade-${q(1)}-0`]:{done:true,value:{status:'pending'}},[`grade-${q(1)}-1`]:{started:true},[`grade-${q(2)}-1`]:{started:true},[`grade-${q(3)}-0`]:{started:true},[`grade-${q(4)}-0`]:{started:true},leave:{started:true}}};
  const actions=reconcileGrading(c,{[q(1)]:'pending',[q(2)]:'failed',[q(3)]:'completed'});
  expect(actions.map((a:any)=>a.status).sort()).toEqual(['absent','completed','failed','pending']);
  expect(c.steps[`grade-${q(1)}-0`].done).toBe(true);expect(c.steps[`grade-${q(1)}-1`]).toBeUndefined();expect(c.steps[`grade-${q(2)}-1`]).toBeUndefined();expect(c.steps[`grade-${q(4)}-0`]).toBeUndefined();
  expect(c.steps[`grade-${q(3)}-0`]).toEqual({done:true,value:{status:'completed',reconciled:true}});expect(c.gradeRetry).toEqual({[q(2)]:true});
  expect(c.steps.leave).toEqual({started:true});
  expect(()=>reconcileGrading({label:'x',steps:{[`grade-${q(5)}-0`]:{started:true}}},{[q(5)]:'running'})).toThrow(/still being processed/);
 });
 it('bounds provider workers and reserves 21 HTTP requests per possible execution',async()=>{
  const waits:number[]=[];const gate=new ProviderGate({concurrency:1,requestsPerMinute:1260},{clock:()=>0,wait:async(ms:number)=>{waits.push(ms);}});
  let active=0,peak=0;await Promise.all([2,1,1].map(jobs=>gate.run(async()=>{active++;peak=Math.max(peak,active);await Promise.resolve();active--;},jobs)));
  expect(peak).toBe(1);expect(waits).toEqual([0,2000,3000]);expect(gate.peak).toBe(1);
 });
 it('refuses new provider jobs after a safety stop',async()=>{const gate=new ProviderGate({concurrency:1,requestsPerMinute:60});gate.stop();await expect(gate.run(async()=>{})).rejects.toThrow(/safety stop/);});
 it('reports failures and supplied price without exposing candidate credentials',()=>{
  const manifest={runId:'safe',status:'stopped',config:limits,waves:[{pass:'burst',wave:1,status:'not_started'}],reservedExecutions:10,candidates:[{email:'secret@example.invalid',access_code:'1234',token:'private-token'}],failures:[{message:'Provider limit failure'}]};
  const data=reportData(manifest,[{pass:'burst',wave:1,scenario:'normal',operation:'sample',status:429,ok:false,ms:300,started:1,finished:301,providerFailure:true}]);
  expect(data.provider.reservationCostUpperBoundUsd).toBeCloseTo(0.017);expect(data.provider.expectedDefaultActualCostUsd).toBeCloseTo(3.0736);expect(data.operations['burst/1/normal/sample'].failures).toBe(1);
  const text=JSON.stringify(data)+markdownReport(data);expect(text).not.toContain('private-token');expect(text).not.toContain('secret@example.invalid');expect(text).not.toContain('1234');expect(text).toContain('not passed/not run');
 });
});
