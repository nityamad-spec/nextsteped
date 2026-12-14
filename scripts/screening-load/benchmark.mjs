/** Opt-in live load test. Credentials and candidate codes stay only under /tmp. */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { randomBytes } from 'node:crypto';
import { summarize, burst } from './metrics.mjs';
const dir='/tmp/screening-load';await mkdir(dir,{recursive:true});
const session=JSON.parse(await readFile(`${homedir()}/.cache/lovable-auth/session.json`,'utf8'));
const base=process.env.VITE_SUPABASE_URL;const key=process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
if(!base||!key||!session.access_token)throw new Error('Cloud configuration and a disposable admin session are required.');
const adminHeaders={apikey:key,Authorization:`Bearer ${session.access_token}`,'Content-Type':'application/json',Prefer:'return=representation'};
const rows=[];
async function request(path,body,{method='POST',admin=true,phase='setup',measure=false}={}) {
 const t=performance.now();let status=0;let data;
 try {const r=await fetch(`${base}${path}`,{method,headers:admin?adminHeaders:{apikey:key,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(60000)});status=r.status;const text=await r.text();try{data=text?JSON.parse(text):null;}catch{data={error:'Non-JSON response'};}
 const ok=r.ok&&!data?.error;
 if(measure)rows.push({phase,status,ok,ms:Math.round((performance.now()-t)*100)/100});
 if(!ok)throw new Error(`HTTP ${status}: ${String(data?.error??data?.message??'Request failed').slice(0,200)}`);
 return data;
 }catch(e){if(measure&&status===0)rows.push({phase,status:0,ok:false,ms:performance.now()-t});throw e;}
}
const rest=(table,body,opts={})=>request(`/rest/v1/${table}`,body,opts);
const rpc=(name,body,opts={})=>rest(`rpc/${name}`,body,opts);
const call=(fn,body,phase,admin=false)=>request(`/functions/v1/${fn}`,{...body,v:3},{phase,admin,measure:true});
let fixtures=[];
const saveFixtures=()=>writeFile(`${dir}/fixtures.json`,JSON.stringify(fixtures),{mode:0o600});
const action=process.argv[2];
if(action==='setup') {
 for(const n of [25,200]) {
  const [test]=await rest('screening_tests',{title:`[Benchmark] ${n}-candidate technical pressure test`,description:'Disposable load test; simulated Judge0; no invitations or admissions.',ranking_criteria:{type:'top_n',count:10}});
  const fixture={id:test.id,n,sections:[],questions:[],candidates:[]};fixtures.push(fixture);await saveFixtures();
  fixture.sections=await rest('screening_sections',[{test_id:test.id,title:'Technical aptitude',kind:'aptitude',position:1,duration_minutes:5,weight_percent:40},{test_id:test.id,title:'Coding',kind:'coding',position:2,duration_minutes:5,weight_percent:60}]);
  const aptitude=fixture.sections.find(s=>s.kind==='aptitude');const coding=fixture.sections.find(s=>s.kind==='coding');
  const authoredQuestions=[
   ...[1,2,3].map(position=>({section_id:aptitude.id,set_id:'set_1',position,prompt:`Benchmark objective ${position}: choose 42`,format:'mcq',options:['42','0','1','2'],correct_option_id:'opt_1'})),
   {section_id:aptitude.id,set_id:'set_1',position:4,prompt:'Benchmark: write 42',format:'short_answer',correct_answer:'42'},
   {section_id:coding.id,set_id:'set_1',position:1,prompt:'Benchmark: print 42',format:'coding',language:'python',starter_code:'print(42)'}];
  for(const question of authoredQuestions) fixture.questions.push(...await rest('screening_questions',question));
  const cq=fixture.questions.find(q=>q.format==='coding');
  await rest('screening_coding_tests',[1,2,3].map(position=>({question_id:cq.id,position,label:`Case ${position}`,input:'',expected_output:'42',is_sample:position===1,points:1})));
  fixture.candidates=await rpc('import_screening_candidates',{_test_id:test.id,_rows:Array.from({length:n},(_,i)=>({full_name:`Synthetic candidate ${i+1}`,email:`benchmark-${test.id}-${i+1}@example.invalid`,candidate_ref:`load-${i+1}`}))});
  await saveFixtures();await rpc('publish_screening_test',{_test_id:test.id});
  console.log(`Created isolated ${n}-candidate fixture.`);
 }
 await writeFile(`${dir}/scope.json`,JSON.stringify({ids:fixtures.map(f=>f.id),expiresAt:new Date(Date.now()+45*60000).toISOString()}));
} else {
 fixtures=JSON.parse(await readFile(`${dir}/fixtures.json`,'utf8'));
 if(action==='run') {
  const reports=[];
  for(const f of fixtures) {
   const start=performance.now();const errors=[];const candidates=f.candidates.map((c,i)=>({...c,index:i}));
   async function stage(name,work,subset=candidates){const spread=await burst(subset,async(c,i)=>{if(c.failed)return;try{await work(c,i);}catch(e){c.failed=true;errors.push({candidate:i+1,stage:name,error:e.message});}});console.log(`${f.n}: ${name} completed; launch spread ${spread.toFixed(1)} ms; failures ${errors.length}`);return spread;}
   await stage('verify',async c=>{const r=await call('screening-runner',{action:'verify',email:c.email,code:c.access_code,device:c.device??=randomBytes(32).toString('hex')},`${f.n}:verify`);if(!r.token)throw new Error('No candidate token');c.token=r.token;});
   await stage('start_aptitude',async c=>{c.state=await call('screening-runner',{action:'start_section',token:c.token},`${f.n}:start_aptitude`);c.attempt=c.state.attempt_id;if(!c.state.section?.started)throw new Error('Section did not start');});
   await stage('save_aptitude',async c=>{/* Forward-only: one open question at a time; answer it, then move on. */for(let i=1;i<=c.state.section.question_count;i++){const q=c.state.section.questions[0];const body=q.format==='mcq'?{selected_option_id:q.position===1&&c.index%2?'opt_2':'opt_1'}:{answer_text:'42'};await call('screening-runner',{action:'save_answer',token:c.token,question_id:q.id,...body},`${f.n}:save_aptitude`);if(i<c.state.section.question_count)c.state=await call('screening-runner',{action:'next_question',token:c.token,question_id:q.id},`${f.n}:next_question`);}});
   await stage('finish_aptitude',c=>call('screening-runner',{action:'finish_section',token:c.token},`${f.n}:finish_aptitude`));
   await stage('start_coding',async c=>{c.state=await call('screening-runner',{action:'start_section',token:c.token},`${f.n}:start_coding`);if(c.state.section?.kind!=='coding'||!c.state.section?.started)throw new Error('Wrong next section');});
   await stage('save_code',c=>call('screening-runner',{action:'save_answer',token:c.token,question_id:c.state.section.questions[0].id,code:'print(42)',language:'python'},`${f.n}:save_code`));
   await stage('mock_samples',async c=>{const r=await call('screening-load-samples',{action:'run_samples',token:c.token,question_id:c.state.section.questions[0].id,code:'print(42)',language:'python'},`${f.n}:mock_samples`);if(r.results?.[0]?.verdict!=='passed')throw new Error('Mock sample failed');});
   const submissionSpread=await stage('submit',async c=>{const r=await call('screening-runner',{action:'finish_section',token:c.token},`${f.n}:submit`);if(r.status!=='submitted')throw new Error('Attempt was not submitted');});
   await stage('grade',async c=>{for(const q of f.questions){let done=false;for(let retry=0;retry<4&&!done;retry++){const r=await call('screening-load-grader',{action:'grade',attempt_id:c.attempt,question_id:q.id},`${f.n}:grade_${q.format}`,true);done=r.status==='completed';if(r.error)throw new Error(r.error);}if(!done)throw new Error('Evaluation incomplete');}});
   const result=await rpc('screening_results',{_test_id:f.id},{phase:`${f.n}:rank`,measure:true});
   const attempts=await rest(`screening_attempts?test_id=eq.${f.id}&select=id,status,warning_count`,undefined,{method:'GET'});
   const answers=await rest(`screening_answers?attempt_id=in.(${attempts.map(a=>a.id).join(',')})&select=attempt_id,question_id`,undefined,{method:'GET'});
   const evaluations=await rest(`screening_evaluations?attempt_id=in.(${attempts.map(a=>a.id).join(',')})&select=attempt_id,question_id,status,score`,undefined,{method:'GET'});
   const correct=result.filter(r=>{const c=candidates.find(c=>c.candidate_id===r.candidate_id);return c&&!c.failed&&Number(r.composite_score)===(c.index%2?90:100)&&r.evaluation_status==='completed';}).length;
   const metrics=Object.fromEntries([...new Set(rows.filter(r=>r.phase.startsWith(`${f.n}:`)).map(r=>r.phase))].map(p=>[p,summarize(rows.filter(r=>r.phase===p))]));
   const report={candidates:f.n,duration_ms:performance.now()-start,submission_launch_spread_ms:submissionSpread,metrics,errors,integrity:{attempts:attempts.length,submitted:attempts.filter(a=>a.status==='submitted').length,answers:answers.length,evaluations:evaluations.length,completed_evaluations:evaluations.filter(e=>e.status==='completed').length,correct_composite_scores:correct,ranked:result.filter(r=>r.rank!==null).length,warnings:attempts.reduce((s,a)=>s+a.warning_count,0)}};
   reports.push(report);await writeFile(`${dir}/report.json`,JSON.stringify({startedAt:new Date().toISOString(),mode:'Real Cloud runner and database; temporary copied grader/sample functions with simulated Judge0; API workers, not browsers',reports},null,2));
   if(errors.length||correct!==f.n){console.log('STOP: baseline/integrity failure; no further pressure added.');break;}
  }
 } else if(action==='cleanup') {
  for(const f of fixtures){await rest(`screening_candidates?test_id=eq.${f.id}`,undefined,{method:'DELETE'});const existing=await rest(`screening_tests?id=eq.${f.id}&select=status`,undefined,{method:'GET'});if(existing[0]?.status==='published')await rpc('revert_screening_test_to_draft',{_test_id:f.id});const sections=await rest(`screening_sections?test_id=eq.${f.id}&select=id`,undefined,{method:'GET'});for(const section of sections){const questions=await rest(`screening_questions?section_id=eq.${section.id}&select=id`,undefined,{method:'GET'});for(const question of questions)await rest(`screening_coding_tests?question_id=eq.${question.id}`,undefined,{method:'DELETE'});await rest(`screening_questions?section_id=eq.${section.id}`,undefined,{method:'DELETE'});}await rest(`screening_sections?test_id=eq.${f.id}`,undefined,{method:'DELETE'});await rest(`screening_tests?id=eq.${f.id}`,undefined,{method:'DELETE'});const read=await rest(`screening_tests?id=eq.${f.id}&select=id`,undefined,{method:'GET'});if(read.length)throw new Error('Fixture cleanup failed');console.log(`Removed ${f.n}-candidate fixture and all cascading submission data.`);}
 } else throw new Error('Use setup, run, or cleanup.');
}
