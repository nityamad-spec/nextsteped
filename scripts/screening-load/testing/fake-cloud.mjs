/** Local-only transport fixture. Never deploy; refuses every host except mock-cloud.invalid. */
import {readFileSync,writeFileSync} from 'node:fs';
import {randomUUID,randomBytes} from 'node:crypto';
import {screeningQuestionScore} from '../../../supabase/functions/_shared/screening-scoring.ts';
const file=process.env.SCREENING_FAKE_CLOUD_FILE;
if(!file)throw new Error('Local test state required');
let state;try{state=JSON.parse(readFileSync(file,'utf8'));}catch{state={tables:{},calls:[]};}
const table=n=>state.tables[n]??=[];
// Local state is written once when the process ends; rewriting it on every request was quadratic at 200 workers.
const save=()=>{};process.on('exit',()=>writeFileSync(file,JSON.stringify(state)));
const NativeDate=Date;let now=NativeDate.now();
globalThis.Date=class extends NativeDate{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}};
globalThis.setTimeout=(callback,ms,...args)=>{now+=Math.max(0,ms);queueMicrotask(()=>callback(...args));return 0;};
function matches(row,params){for(const [k,v]of params){if(['select','order','offset','limit'].includes(k))continue;if(v.startsWith('eq.')&&String(row[k])!==v.slice(3))return false;if(v.startsWith('in.(')&&!v.slice(4,-1).split(',').includes(String(row[k])))return false;}return true;}
function snapshot(a){return {status:a.status,attempt_id:a.id,server_now:new Date().toISOString(),closed_reason:a.closed_reason??null};}
function candidateFor(token){return table('screening_attempts').find(a=>a.token===token);}
function results(testId){return table('screening_attempts').filter(a=>a.test_id===testId&&a.status==='submitted').map(a=>{let composite=0;for(const s of table('screening_sections').filter(s=>s.test_id===testId)){const qs=table('screening_questions').filter(q=>q.section_id===s.id);composite+=qs.reduce((n,q)=>n+Number(table('screening_evaluations').find(e=>e.attempt_id===a.id&&e.question_id===q.id)?.score??0),0)/qs.length*s.weight_percent/100;}return {candidate_id:a.candidate_id,evaluation_status:'completed',composite_score:composite,rank:1};});}
globalThis.fetch=async(input,options={})=>{
 const url=new URL(input);if(url.hostname!=='mock-cloud.invalid')throw new Error('Local fixture refuses live destinations');
 const b=options.body?JSON.parse(options.body):undefined;const method=options.method??'GET';state.calls.push({path:url.pathname,action:b?.action,method});
 if(url.pathname==='/functions/v1/screening-runner' && ['sync','leave'].includes(b?.action) && b.page_id && !/^[a-f0-9]{32}$/.test(b.page_id)){save();return new Response(JSON.stringify({error:'Invalid request',details:{page_id:['Invalid']}}),{status:400});}
 if(url.pathname==='/rest/v1/screening_tests' && method==='POST' && [b].flat().some(r=>r.hall_code!=null && !/^[A-Z0-9]{4,12}$/.test(r.hall_code))){save();return new Response(JSON.stringify({code:'23514',message:'violates check constraint "screening_tests_hall_code_format"'}),{status:400});}
 let out;
 if(url.pathname==='/auth/v1/user')out={id:'fake-admin'};
 else if(url.pathname.startsWith('/rest/v1/rpc/')){
  const rpc=url.pathname.split('/').at(-1);
  if(rpc==='is_admin')out=true;
  else if(rpc==='import_screening_candidates'){out=b._rows.map(r=>({candidate_id:randomUUID(),...r,access_code:'1234'}));table('screening_candidates').push(...out.map(c=>({...c,id:c.candidate_id,test_id:b._test_id,status:'invited'})));}
  else if(rpc==='publish_screening_test'){table('screening_tests').find(t=>t.id===b._test_id).status='published';out=true;}
  else if(rpc==='revert_screening_test_to_draft'){table('screening_tests').find(t=>t.id===b._test_id).status='draft';out=true;}
  else if(rpc==='screening_results')out=results(b._test_id);
  else throw new Error(`Unexpected fake RPC ${rpc}`);
 }else if(url.pathname.startsWith('/rest/v1/')){
  const n=url.pathname.split('/').at(-1),rows=table(n);
  if(method==='POST'){out=(Array.isArray(b)?b:[b]).map(r=>({...r,id:r.id??randomUUID()}));rows.push(...out);}
  else if(method==='DELETE'){const gone=rows.filter(r=>matches(r,url.searchParams));state.tables[n]=rows.filter(r=>!matches(r,url.searchParams));
   if(n==='screening_candidates'){const ids=gone.map(c=>c.id);const attempts=table('screening_attempts').filter(a=>ids.includes(a.candidate_id)).map(a=>a.id);state.tables.screening_attempts=table('screening_attempts').filter(a=>!attempts.includes(a.id));for(const child of ['screening_answers','screening_evaluations'])state.tables[child]=table(child).filter(r=>!attempts.includes(r.attempt_id));}out=gone;
  }else out=rows.filter(r=>matches(r,url.searchParams)).sort((a,b)=>a.id.localeCompare(b.id)).slice(Number(url.searchParams.get('offset')??0),Number(url.searchParams.get('offset')??0)+Number(url.searchParams.get('limit')??500));
 }else if(url.pathname==='/functions/v1/judge0-handshake')out={status:'connected'};
 else if(url.pathname==='/functions/v1/screening-runner'){
  if(b.action==='verify'){const c=table('screening_candidates').find(c=>c.email===b.email);const t=table('screening_tests').find(t=>t.id===c.test_id);
   if(!b.hall_code)out={status:'hall_code_required'};else{const a={id:randomUUID(),candidate_id:c.id,test_id:t.id,status:'active',token:randomBytes(32).toString('hex'),warning_count:0};table('screening_attempts').push(a);out={token:a.token};}
  }else{const a=candidateFor(b.token);if(!a)throw new Error('Unknown fake candidate token');
   if(b.action==='sync'){for(const e of b.events){if(e.type==='answer'){const answer={...e,id:randomUUID(),attempt_id:a.id};delete answer.type;table('screening_answers').push(answer);}else if(e.type==='finish_section'&&e.section_position===2)a.status='submitted';}out={...snapshot(a),acked_seq:b.events.at(-1)?.seq??0};}
   else if(b.action==='bundle')out={attempt_id:a.id,sections:table('screening_sections').filter(s=>s.test_id===a.test_id).sort((a,b)=>a.position-b.position).map(s=>({...s,questions:table('screening_questions').filter(q=>q.section_id===s.id).sort((a,b)=>a.position-b.position)}))};
   else if(b.action==='run_samples')out={results:[{verdict:b.code==='print(42)'?'passed':'wrong_answer'}]};else throw new Error(`Unexpected fake runner action ${b.action}`);
  }
 }else if(url.pathname==='/functions/v1/grade-screening-attempt'){
  const q=table('screening_questions').find(q=>q.id===b.question_id),answer=table('screening_answers').find(a=>a.attempt_id===b.attempt_id&&a.question_id===q.id);let e=table('screening_evaluations').find(e=>e.attempt_id===b.attempt_id&&e.question_id===q.id);
  if(e?.status==='completed')out={skipped:true};else{
   if(!e){e={id:randomUUID(),attempt_id:b.attempt_id,question_id:q.id,evidence:{cases:[]}};table('screening_evaluations').push(e);}
   let accuracy=q.format==='mcq'?(answer.selected_option_id==='opt_1'?100:0):q.format==='coding'?(answer.code==='print(42)'?100:0):100;
   if(q.format==='coding'){e.evidence.cases.push(...Array.from({length:Math.min(2,3-e.evidence.cases.length)},()=>({verdict:accuracy===100?'passed':'wrong_answer'})));}
   const done=q.format!=='coding'||e.evidence.cases.length===3;e.status=done?'completed':'pending';if(done){const score=screeningQuestionScore({format:q.format,accuracy,difficultyEstimate:q.difficulty_estimate,bloomLevel:q.bloom_level,expectedTimeSeconds:q.expected_time_seconds,timeSpentSeconds:answer.time_spent_seconds});e.score=score.score;e.accuracy_score=accuracy;}
   out={status:e.status,score:e.score};
  }
 }else throw new Error(`Unexpected fake destination ${url.pathname}`);
 save();return new Response(JSON.stringify(out),{status:200,headers:{'Content-Type':'application/json'}});
};
