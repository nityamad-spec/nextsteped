/** Opt-in live pipeline. Never imported by the app; no mock or bypass endpoint. Run with bun. */
import {readFile,writeFile,mkdir,rename,statfs,chmod,readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {homedir} from 'node:os';
import {randomUUID,randomBytes} from 'node:crypto';
import {screeningPageId,screeningHallCode,assertFixture,allocationRows,DEFAULT_ALLOCATION,schedule,assertNextWave,validateLimits,seeded,delayFor,batches,ProviderGate,Checkpoints,durableStep,integritySummary,reconcileGrading} from './workflow.mjs';
import {reportData,markdownReport} from './report.mjs';
import {screeningQuestionScore,screeningQuestionWeight} from '../../supabase/functions/_shared/screening-scoring.ts';
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const [command,runId,shape='four_wave']=process.argv.slice(2);
if(!['init','preflight','setup','canary','run','inspect','reconcile','report','cleanup','health'].includes(command) || !/^[a-zA-Z0-9_-]{1,64}$/.test(runId??'')) throw new Error('Use bun scripts/screening-load/pipeline.mjs init|preflight|setup|canary|run|inspect|reconcile|report|cleanup|health <run-id> [four_wave|single_burst].');
const dir=join('/tmp/screening-load',runId);await mkdir(dir,{recursive:true,mode:0o700});await chmod(dir,0o700);
const file=join(dir,'manifest.json');
async function atomic(path,value){const temp=path+'.new';await writeFile(temp,JSON.stringify(value,null,2),{mode:0o600});await rename(temp,path);}
if(command==='init') {
  let exists=false;try{await readFile(file);exists=true;}catch(e){if(e.code!=='ENOENT')throw e;}if(exists)throw new Error('Run already exists; choose a new ID.');
  if(!['four_wave','single_burst'].includes(shape))throw new Error('Run shape must be four_wave or single_burst.');
  const single=shape==='single_burst';let canaryEvidence=null;
  if(single){
    const source=process.env.SCREENING_CANARY_EVIDENCE_FILE??'/mnt/documents/screening-canary-2026-12-14-passed.md',text=await readFile(source,'utf8');
    if(!text.includes('Run `canary-20261214-2329`')||!text.includes('0 failed')||!text.includes('2 of 2'))throw new Error('The passed canary evidence is missing or incomplete.');
    canaryEvidence={runId:'canary-20261214-2329',integrityPassed:true,source:source.split('/').at(-1)};
  }
  const allocation=single?{normal:200,offline:0,second_device:0,closed_window:0,retake:0}:DEFAULT_ALLOCATION;
  const config={seed:2004,runShape:shape,unthrottledBurst:single,allocation,judge0Concurrency:null,judge0RequestsPerMinute:null,maxExecutions:2000,limitsConfirmed:false,safeWindowConfirmed:false,pricePerSubmission:0.0017};
  const manifest={version:1,runId,createdAt:new Date().toISOString(),status:'configured-not-run',config,waves:schedule(shape).map(w=>({...w,status:'not_started'})),canary:{pass:'canary',wave:0,size:2,status:single?'external-evidence':'not_started'},canaryEvidence,reservedExecutions:0,measurements:[],failures:[]};
  await atomic(file,manifest);console.log(`Created protected ${shape} configuration at ${file}. No Cloud or Judge0 requests made.`);process.exit(0);
}
const m=JSON.parse(await readFile(file,'utf8'));
if(m.runId!==runId||m.version!==1)throw new Error('Invalid run manifest.');
const checkpoints=new Checkpoints(()=>atomic(file,m));const flush=()=>checkpoints.flush();
async function reports(){const health=[];for(const name of await readdir(dir)){if(name.startsWith('health-')&&name.endsWith('.json'))health.push(JSON.parse(await readFile(join(dir,name),'utf8')));}const copy={...m,waves:m.waves.map(w=>({...w,health:health.filter(h=>h.pass===w.pass&&h.wave===w.wave)}))};const data=reportData(copy,m.measurements);await atomic(join(dir,'report.json'),data);await writeFile(join(dir,'REPORT.md'),markdownReport(data),{mode:0o600});}
if(command==='report'){await reports();console.log(`Report written to ${join(dir,'REPORT.md')}.`);process.exit(0);}
if(command==='health'){
 const snapshot=JSON.parse(await readFile(process.env.SCREENING_HEALTH_FILE??'','utf8'));
 if(!['before','during','after'].includes(snapshot.phase)||!snapshot.source||!snapshot.observedAt||!snapshot.metrics||Object.keys(snapshot).some(k=>!['pass','wave','phase','source','observedAt','metrics'].includes(k)))throw new Error('Supply an aggregate health snapshot: pass, wave, phase, source, observedAt, metrics. Never include private logs or keys.');
 const w=[m.canary,...m.waves].find(w=>w.pass===snapshot.pass&&w.wave===snapshot.wave);if(!w)throw new Error('Unknown wave');await atomic(join(dir,`health-${snapshot.pass}-${snapshot.wave}-${snapshot.phase}-${randomUUID()}.json`),snapshot);console.log('Health snapshot stored separately; next report will include it without overwriting running checkpoints.');process.exit(0);
}
if(process.env.SCREENING_LOAD_OPT_IN!=='yes')throw new Error('Live commands require SCREENING_LOAD_OPT_IN=yes. No requests made.');
const base=process.env.VITE_SUPABASE_URL,key=process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
if(!base||!key)throw new Error('Existing publishable Cloud configuration is required.');
const sessionPath=process.env.SCREENING_ADMIN_SESSION_FILE??join(homedir(),'.cache/lovable-auth/session.json');
let token;try{token=JSON.parse(await readFile(sessionPath,'utf8')).access_token;}catch{throw new Error('A disposable signed-in app administrator session is required. No fixture or provider request made.');}
if(!token)throw new Error('Missing administrator access token.');
const serialCanary=command==='canary'&&m.config.serialCanary===true;
// This is deliberately conservative canary dispatch, not a claim about provider account capacity.
const gate=new ProviderGate({concurrency:serialCanary?1:m.config.judge0Concurrency??1,requestsPerMinute:serialCanary?21:m.config.judge0RequestsPerMinute??21,unthrottled:m.config.runShape==='single_burst'});
let stopped=false;
const context=(w,c,operation)=>({pass:w?.pass??'preflight',wave:w?.wave??0,scenario:c?.scenario??'admin',operation});
async function http(path,body,{admin=true,method='POST',ctx=context(null,null,'preflight')}={}){
 const started=Date.now(),t=performance.now();let status=0,providerFailure=false,applicationFailure=false,timeout=false,parseFailure=false;
 try{
  const r=await fetch(`${base}${path}`,{method,headers:{apikey:key,'Content-Type':'application/json',...(admin?{Authorization:`Bearer ${token}`,Prefer:'return=representation'}:{})},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(60000)});status=r.status;
  const text=await r.text();let d;try{d=text?JSON.parse(text):null;}catch{parseFailure=true;throw new Error('Non-JSON response');}
  applicationFailure=!!d?.error;providerFailure=status===429||/quota|code execution|Judge0|execution timed out/i.test(d?.error??'');
  if(!r.ok||applicationFailure)throw new Error(providerFailure?'Provider limit, connectivity or execution failure':`HTTP/application failure ${status}`);
  return d;
 }catch(e){timeout=e.name==='TimeoutError'||e.name==='AbortError';if(providerFailure){stopped=true;gate.stop();}throw new Error(`${ctx.operation}: ${timeout?'Request timeout (outcome uncertain)':e.message}`);}
 finally{m.measurements.push({...ctx,status,ok:status>=200&&status<300&&!applicationFailure&&!timeout&&!parseFailure,ms:performance.now()-t,started,finished:Date.now(),providerFailure,applicationFailure,timeout});await flush();}
}
const rpc=(name,body,ctx)=>http(`/rest/v1/rpc/${name}`,body,{ctx});
async function all(table,filter,ctx){const out=[];for(let offset=0;;){const rows=await http(`/rest/v1/${table}?${filter}&order=id.asc&offset=${offset}&limit=500`,undefined,{method:'GET',ctx});if(!Array.isArray(rows))throw new Error('Expected row list');if(!rows.length)return out;out.push(...rows);offset+=rows.length;}}
const scoped=new Set();
async function scope(w){
 if(!w?.id||!w.title?.startsWith(`[Load ${runId}] `))throw new Error('Exact fixture ID and title required.');
 const rows=await all('screening_tests',`id=eq.${w.id}&select=id,title`,context(w,null,'scope'));
 if(rows.length!==1||rows[0].title!==w.title)throw new Error('Fixture scope mismatch. Refusing writes.');scoped.add(w.id);
}
const call=(w,c,body,op)=>http('/functions/v1/screening-runner',{v:3,...body},{admin:false,ctx:context(w,c,op)});
async function preflight(full){
 validateLimits(m.config,{full});
 if((await statfs(dir)).bavail*(await statfs(dir)).bsize<50*1024*1024)throw new Error('Insufficient checkpoint/report disk space.');
 const user=await http('/auth/v1/user',undefined,{method:'GET'});
 if(!user?.id || !(await rpc('is_admin',{_user_id:user.id},context(null,null,'admin_check'))))throw new Error('Signed-in app administrator required.');
 // Read-only check on real activity: do not retrieve candidate identities or alter them.
 const active=await all('screening_attempts','status=eq.active&select=id,test_id',context(null,null,'activity_check'));
 const fixtures=new Set([m.canary,...m.waves].map(w=>w.id).filter(Boolean));
 if(active.some(a=>!fixtures.has(a.test_id)))throw new Error('Non-fixture screening attempts are active. Schedule another window.');
 const result=await http('/functions/v1/judge0-handshake',{}, {ctx:context(null,null,'judge0_connectivity')});
 if(result.status!=='connected')throw new Error('Judge0 connectivity failed.');
 m.preflight={at:new Date().toISOString(),adminVerified:true,judge0Connected:true,nonFixtureActiveScreenings:0,academicActivity:'Operator must confirm an assessment-free window; no broad academic data exported.'};await flush();
}
async function tableWrite(w,table,body,{method='POST',filter=''}={}){await scope(w);return http(`/rest/v1/${table}${filter?'?'+filter:''}`,body,{method,ctx:context(w,null,`fixture_${table}_${method}`)});}
async function setup(w){
 if(w.id){await scope(w);if(!w.candidates)throw new Error('Incomplete setup; cleanup this exact fixture before starting a new run.');return;}
 w.id=randomUUID();w.title=`[Load ${runId}] ${w.pass} wave ${w.wave}`;w.steps={};
 const testRow={id:w.id,title:w.title,description:'Disposable real-Judge0 load fixture; no emails, admissions or voice.',hall_code:screeningHallCode(randomBytes(4)),ranking_criteria:{type:'top_n',count:10}};
 const sectionRows=[{test_id:w.id,title:'Technical aptitude',kind:'aptitude',position:1,duration_minutes:10,weight_percent:40},{test_id:w.id,title:'Coding',kind:'coding',position:2,duration_minutes:10,weight_percent:60}];
 const questionRows=[...[1,2,3].map(position=>({kind:'aptitude',set_id:'set_1',position,prompt:`Load objective ${position}: choose 42`,format:'mcq',options:['42','0','1','2'],correct_option_id:'opt_1'})),{kind:'aptitude',set_id:'set_1',position:4,prompt:'Write 42',format:'short_answer',correct_answer:'42'},{kind:'coding',set_id:'set_1',position:1,prompt:'Print 42',format:'coding',language:'python',starter_code:'print(0)'}].map(q=>({...q,difficulty:'easy',difficulty_estimate:0.4,bloom_level:1,expected_time_seconds:120}));
 const caseRows=[1,2,3].map(position=>({position,label:`Case ${position}`,input:'',expected_output:'42',is_sample:position===1,points:1}));
 const scenarios=w.pass==='canary'?['normal','normal']:allocationRows(m.config.allocation);
 const rows=scenarios.map((scenario,i)=>({full_name:`Synthetic ${i+1}`,email:`load-${w.id}-${i+1}@example.invalid`,candidate_ref:`load-${i+1}`}));
 // Refuse malformed test data locally; nothing has been written or checkpointed as created yet.
 try{assertFixture({test:testRow,sections:sectionRows,questions:questionRows,cases:caseRows,candidates:rows});}catch(e){w.id=null;w.title=null;throw e;}
 await flush();
 // ID is checkpointed before creation, so an interrupted setup can always be inspected/cleaned.
 await http('/rest/v1/screening_tests',testRow,{ctx:context(w,null,'fixture_create')});
 const [test]=await all('screening_tests',`id=eq.${w.id}&select=id,hall_code`,context(w,null,'fixture_read'));w.hall=test.hall_code;await flush();
 w.sections=await tableWrite(w,'screening_sections',sectionRows);
 const aptitude=w.sections.find(s=>s.kind==='aptitude'),coding=w.sections.find(s=>s.kind==='coding');
 const qs=questionRows.map(({kind,...q})=>({...q,section_id:(kind==='coding'?coding:aptitude).id}));
 w.questions=[];for(const q of qs)w.questions.push(...await tableWrite(w,'screening_questions',q));
 const q=w.questions.find(q=>q.format==='coding');await tableWrite(w,'screening_coding_tests',caseRows.map(c=>({...c,question_id:q.id})));
 await scope(w);const imported=await rpc('import_screening_candidates',{_test_id:w.id,_rows:rows},context(w,null,'fixture_import'));
 w.candidates=rows.map((r,i)=>{const c=imported.find(c=>c.email===r.email);if(!c?.candidate_id||!c.access_code)throw new Error('Incomplete candidate import');return {...c,label:`candidate-${i+1}`,index:i,scenario:scenarios[i],device:randomBytes(32).toString('hex'),pageId:screeningPageId(randomBytes(16)),steps:{},expectedAnswers:{},times:{},seq:0};});await flush();
 await scope(w);await rpc('publish_screening_test',{_test_id:w.id},context(w,null,'fixture_publish'));w.status='ready';await flush();
}
async function step(w,c,key,work){if(!w.candidates.some(row=>row===c)||!scoped.has(w.id))throw new Error('Candidate must belong to a verified fixture.');return durableStep(c,key,work,flush);}
function fields(c,q,w){const wrong=w.pass==='canary'?c.index===1:c.index%2===1;if(q.format==='mcq')return {selected_option_id:wrong&&q.position===1?'opt_2':'opt_1'};if(q.format==='short_answer')return {answer_text:'42'};return {code:wrong&&w.pass==='canary'?'print(0)':'print(42)',language:'python'};}
async function event(w,c,e,op,barrier){const key=[e.type,e.section_position??e.question_id??e.n].join('-');c.events??={};if(!c.events[key]){c.events[key]={...e,seq:++c.seq,at:new Date(Date.now()+(c.offset??0)).toISOString()};await flush();}const ev=c.events[key];return step(w,c,`event-${key}`,async()=>{if(barrier)await barrier.arrive();return call(w,c,{action:'sync',token:c.token,attempt_id:c.attempt,events:[ev]},op);});}
async function signIn(w,c,signin){
 const first=await step(w,c,'personal_signin',async()=>{if(signin)await signin.personal.arrive();return call(w,c,{action:'verify',email:c.email,code:c.access_code,device:c.device},'personal_signin');});
 if(first.status!=='hall_code_required')throw new Error('Hall-code second step not returned.');
 const r=await step(w,c,'hall_signin',async()=>{if(signin)await signin.hall.arrive();return call(w,c,{action:'verify',email:c.email,code:c.access_code,device:c.device,hall_code:w.hall},'hall_signin');});if(!r.token)throw new Error('Missing candidate session');c.token=r.token;
 const s=await step(w,c,'open_page',()=>call(w,c,{action:'sync',token:c.token,resume:true,page_id:c.pageId,events:[]},'open_page'));c.attempt=s.attempt_id;if(!Number.isFinite(c.offset))c.offset=Date.parse(s.server_now)-Date.now();if(!Number.isFinite(c.offset))throw new Error('Missing server clock');
 c.bundle=await step(w,c,'bundle',()=>call(w,c,{action:'bundle',token:c.token},'bundle'));await flush();
}
async function provider(w,c,op,jobs,work){
 if(stopped)throw new Error('Provider safety stop');
 if((m.reservedExecutions??0)+jobs>(serialCanary?Math.min(8,m.config.maxExecutions):m.config.maxExecutions)){stopped=true;gate.stop();throw new Error('Approved execution budget exhausted; no further provider calls.');}
 m.reservedExecutions+=jobs;await flush();
 // One worker slot per possible execution, even when the grader processes two cases in one call.
 // The grader executes cases serially, so hold one active call slot and reserve calendar spacing for both possible jobs.
 return gate.run(async()=>{const r=await work();m.providerPeak=gate.peak;await flush();return r;},jobs);
}
function finalBarrier(total){let count=0,resolve,reject;const promise=new Promise((r,j)=>{resolve=r;reject=j;});promise.catch(()=>{});return {async arrive(){if(++count===total)resolve();await promise;},abort(){reject(new Error('Submission barrier aborted after a candidate failure'));}};}
async function perform(w,c,barrier,signin){
 const random=seeded(m.config.seed+c.index+w.wave*1000+(w.pass==='burst'?9000:0));
 // A completed candidate is safe to skip after a checkpointed wave interruption.
 if(c.complete)return;
 await signIn(w,c,signin);
 if(c.scenario==='offline'){
   if(!c.offlinePrepared){
    c.offlineEvents=[];let at=Date.now()+c.offset;
    const push=e=>c.offlineEvents.push({...e,seq:++c.seq,at:new Date(at).toISOString()});
    for(const s of c.bundle.sections){push({type:'start_section',section_position:s.position});
      for(const q of s.questions){const ms=delayFor(random,q.format,w.pass);at+=ms;const answer=fields(c,q,w);c.expectedAnswers[q.id]=answer;c.times[q.id]=Math.floor(ms/1000);push({type:'answer',question_id:q.id,...answer,time_spent_seconds:c.times[q.id]});if(q.id!==s.questions.at(-1).id)push({type:'next',question_id:q.id,time_spent_seconds:c.times[q.id]});}
      push({type:'finish_section',section_position:s.position});}
    c.offlinePrepared=true;await flush();
   }
   // Planned events are held locally until their real elapsed time has passed; never replay future timestamps.
   await wait(Math.max(0,Date.parse(c.offlineEvents.at(-1).at)-c.offset-Date.now()));
   for(const [i,b]of batches(c.offlineEvents).entries()){const r=await step(w,c,`offline-batch-${i}`,async()=>{if(barrier&&!b.more)await barrier.arrive();return call(w,c,{action:'sync',token:c.token,attempt_id:c.attempt,...b},'offline_reconnect');});if(r.acked_seq!==b.events.at(-1).seq)throw new Error('Offline replay acknowledgement mismatch');if(!b.more&&r.status!=='submitted')throw new Error('Offline test did not submit');}
 }else{
   for(const s of c.bundle.sections){await event(w,c,{type:'start_section',section_position:s.position},'start_section');
    for(const q of s.questions){const ms=delayFor(random,q.format,w.pass);await wait(ms);const answer=fields(c,q,w);c.expectedAnswers[q.id]=answer;c.times[q.id]=Math.floor(ms/1000);await event(w,c,{type:'answer',question_id:q.id,...answer,time_spent_seconds:c.times[q.id]},'save_answer');
      if(c.scenario==='second_device'){const r=await step(w,c,'second_device',()=>call(w,c,{action:'verify',email:c.email,code:c.access_code,hall_code:w.hall,device:randomBytes(32).toString('hex')},'second_device'));if(r.status!=='submitted'||r.closed_reason!=='other_device')throw new Error('Second-device submission failed');c.complete=true;await flush();return;}
      if(c.scenario==='closed_window'){await step(w,c,'leave',()=>call(w,c,{action:'leave',token:c.token,page_id:c.pageId},'leave'));await wait(55000);const r=await call(w,c,{action:'state',token:c.token},'closed_window_state');if(r.status!=='submitted'||r.closed_reason!=='left_window')throw new Error('Closed window did not auto-submit');c.complete=true;await flush();return;}
      if(c.scenario==='retake'&&!c.retaken){for(let n=1;n<=2;n++){const r=await event(w,c,{type:'violation',kind:n===1?'window_blur':'window_resize',n},'violation');if(n===2&&r.status!=='voided')throw new Error('Second strike did not lock test');}
        await step(w,c,'allow_retake',()=>rpc('allow_screening_retake',{_candidate_ids:[c.candidate_id]},context(w,c,'allow_retake')));c.retaken=true;c.steps={};c.events={};c.seq=0;c.expectedAnswers={};c.times={};c.token=null;c.pageId=screeningPageId(randomBytes(16));await flush();return perform(w,c,barrier);}
      if(q.format==='coding'&&w.pass==='canary') {const r=await step(w,c,'sample',()=>provider(w,c,'sample',1,()=>call(w,c,{action:'run_samples',token:c.token,question_id:q.id,...answer},'sample')));const expected=answer.code==='print(42)'?'passed':'wrong_answer';if(r.results?.[0]?.verdict!==expected)throw new Error('Real Judge0 sample verdict mismatch');}
      if(q.id!==s.questions.at(-1).id)await event(w,c,{type:'next',question_id:q.id,time_spent_seconds:c.times[q.id]},'next_question');
    }
    const r=await event(w,c,{type:'finish_section',section_position:s.position},s.position===2?'submit':'finish_section',s.position===2?barrier:null);if(s.position===2&&r.status!=='submitted')throw new Error('Final submission failed');
   }
 }
 c.complete=true;await flush();
}
async function readWave(w){await scope(w);const ctx=context(w,null,'integrity_read');const attempts=await all('screening_attempts',`test_id=eq.${w.id}&select=id,candidate_id,status,warning_count,closed_reason`,ctx);let answers=[],evaluations=[];
 for(let i=0;i<attempts.length;i+=100){const ids=attempts.slice(i,i+100).map(a=>a.id).join(',');answers.push(...await all('screening_answers',`attempt_id=in.(${ids})&select=id,attempt_id,question_id,selected_option_id,answer_text,code,language,time_spent_seconds`,ctx));evaluations.push(...await all('screening_evaluations',`attempt_id=in.(${ids})&select=id,attempt_id,question_id,status,score,accuracy_score,pace_adjustment,evidence`,ctx));}
 const results=await rpc('screening_results',{_test_id:w.id},context(w,null,'ranking'));return {attempts,answers,evaluations,results};}
const gradeBody=(c,q)=>({action:'grade',attempt_id:c.attempt,question_id:q.id,...(c.gradeRetry?.[q.id]?{retry:true}:{})});
async function grade(w,c){
 for(const q of w.questions){let complete=false;
  for(let n=0;n<6&&!complete;n++){
   const r=await step(w,c,`grade-${q.id}-${n}`,()=>q.format==='coding'&&c.expectedAnswers[q.id]?.code?provider(w,c,'grade_coding',Math.max(1,Math.min(2,3-2*n)),()=>http('/functions/v1/grade-screening-attempt',gradeBody(c,q),{ctx:context(w,c,'grade_coding')})):http('/functions/v1/grade-screening-attempt',gradeBody(c,q),{ctx:context(w,c,`grade_${q.format}`)}));
   complete=r.status==='completed';if(!complete&&!['pending'].includes(r.status)&&!r.skipped)throw new Error('Unexpected evaluation response');if(r.skipped&&!complete)await wait(2000);
  }
  if(!complete)throw new Error('Evaluation remains incomplete; no further pressure added');
 }
}
async function inspect(w){const data=await readWave(w);
 for(const c of w.candidates){let composite=0;
  for(const s of w.sections){let sum=0,weights=0;
   for(const q of w.questions.filter(q=>q.section_id===s.id)){const a=data.answers.find(a=>a.attempt_id===c.attempt&&a.question_id===q.id),expected=c.expectedAnswers[q.id];let accuracy=0;if(expected)accuracy=q.format==='mcq'?(expected.selected_option_id==='opt_1'?100:0):q.format==='short_answer'?100:expected.code==='print(42)'?100:0;
    const scored=screeningQuestionScore({format:q.format,accuracy,difficultyEstimate:Number(q.difficulty_estimate),bloomLevel:q.bloom_level,expectedTimeSeconds:q.expected_time_seconds,timeSpentSeconds:a?.time_spent_seconds??null});const weight=screeningQuestionWeight(Number(q.difficulty_estimate),q.bloom_level);sum+=scored.score*weight;weights+=weight;
    const evaluation=data.evaluations.find(e=>e.attempt_id===c.attempt&&e.question_id===q.id);if(evaluation&&(Number(evaluation.accuracy_score)!==accuracy||Math.abs(Number(evaluation.score)-scored.score)>0.011))throw new Error(`${c.label}: per-question accuracy/pace mismatch`);
   }composite+=(sum/weights)*s.weight_percent/100;
  }c.expectedScore=composite;
 }
 w.integrity=integritySummary(w.candidates,data.attempts,data.answers,data.evaluations,data.results);await flush();if(!w.integrity.ok)throw new Error(`Wave integrity failed: ${w.integrity.errors.slice(0,3).join('; ')}`);
 if(w.pass==='canary'){const cc=data.evaluations.filter(e=>w.questions.find(q=>q.id===e.question_id)?.format==='coding');if(cc.some(e=>e.evidence?.cases?.length!==3)||!m.measurements.some(r=>r.pass==='canary'&&r.operation==='grade_coding'))throw new Error('Canary missing persisted Judge0 evidence');}
}
async function wave(w){await scope(w);if(w.status==='completed')return;w.status='running';w.startedAt??=new Date().toISOString();await flush();
 const barrier=w.pass==='burst'?finalBarrier(w.candidates.filter(c=>!['second_device','closed_window'].includes(c.scenario)&&!c.complete).length):null;
 const pending=w.candidates.filter(c=>!c.complete);const signin=w.pass==='burst'?{personal:finalBarrier(pending.filter(c=>!c.steps?.personal_signin?.done).length),hall:finalBarrier(pending.filter(c=>!c.steps?.hall_signin?.done).length)}:null;
 const starts=[];const take=async c=>{if(c.complete)return;starts.push(performance.now());try{await perform(w,c,barrier,signin);}catch(e){barrier?.abort();signin?.personal.abort();signin?.hall.abort();stopped=true;gate.stop();m.failures.push({pass:w.pass,wave:w.wave,label:c.label,message:e.message});}};
 if(serialCanary){for(const c of w.candidates){await take(c);if(stopped)break;}}else await Promise.all(w.candidates.map(take));
 w.bursts={worker_launch_spread_ms:starts.length?Math.max(...starts)-Math.min(...starts):0,signin_launch_spread_ms:(()=>{const r=m.measurements.filter(r=>r.pass===w.pass&&r.wave===w.wave&&r.operation==='personal_signin');return r.length?Math.max(...r.map(r=>r.started))-Math.min(...r.map(r=>r.started)):null;})(),hall_signin_launch_spread_ms:(()=>{const r=m.measurements.filter(r=>r.pass===w.pass&&r.wave===w.wave&&r.operation==='hall_signin');return r.length?Math.max(...r.map(r=>r.started))-Math.min(...r.map(r=>r.started)):null;})(),submission_launch_spread_ms:(()=>{const r=m.measurements.filter(r=>r.pass===w.pass&&r.wave===w.wave&&['submit','offline_reconnect'].includes(r.operation));return r.length?Math.max(...r.map(r=>r.started))-Math.min(...r.map(r=>r.started)):null;})(),submissionScope:'Normal/offline/retake completers only; early device/window closures are separate'};await flush();if(stopped)throw new Error('Candidate/provider failure stopped wave');
 const evaluate=async c=>{try{await grade(w,c);}catch(e){stopped=true;gate.stop();m.failures.push({pass:w.pass,wave:w.wave,label:c.label,message:e.message});}};if(serialCanary){for(const c of w.candidates){await evaluate(c);if(stopped)break;}}else await Promise.all(w.candidates.map(evaluate));if(stopped)throw new Error('Grading failure stopped wave');await inspect(w);
 if(w.pass==='canary'){
  const c=w.candidates[0],q=w.questions.find(q=>q.format==='coding');await http('/functions/v1/grade-screening-attempt',{action:'grade',attempt_id:c.attempt,question_id:q.id},{ctx:context(w,c,'completed_claim_repeat')});await inspect(w);
 }
 w.status='completed';w.finishedAt=new Date().toISOString();await flush();await reports();console.log(`${w.pass} wave ${w.wave}: integrity passed for ${w.candidates.length} candidates.`);
}
async function cleanup(w){if(!w.id||w.cleaned)return;const existing=await all('screening_tests',`id=eq.${w.id}&select=id,title,status`,context(w,null,'cleanup_read'));if(!existing.length){w.cleaned=true;await flush();return;}await scope(w);
 await tableWrite(w,'screening_candidates',undefined,{method:'DELETE',filter:`test_id=eq.${w.id}`});if(existing[0].status==='published')await rpc('revert_screening_test_to_draft',{_test_id:w.id},context(w,null,'cleanup_unlock'));
 const sections=await all('screening_sections',`test_id=eq.${w.id}&select=id`,context(w,null,'cleanup_read'));
 for(const s of sections){const qs=await all('screening_questions',`section_id=eq.${s.id}&select=id`,context(w,null,'cleanup_read'));for(const q of qs)await tableWrite(w,'screening_coding_tests',undefined,{method:'DELETE',filter:`question_id=eq.${q.id}`});await tableWrite(w,'screening_questions',undefined,{method:'DELETE',filter:`section_id=eq.${s.id}`});}
 await tableWrite(w,'screening_sections',undefined,{method:'DELETE',filter:`test_id=eq.${w.id}`});await tableWrite(w,'screening_tests',undefined,{method:'DELETE',filter:`id=eq.${w.id}`});
 for(const table of ['screening_tests','screening_candidates','screening_attempts'])if((await all(table,`${table==='screening_tests'?'id':'test_id'}=eq.${w.id}&select=id`,context(w,null,'cleanup_verify'))).length)throw new Error('Fixture cleanup verification failed');w.cleaned=true;await flush();
}
try{
 if(command==='cleanup'){for(const w of [m.canary,...m.waves])await cleanup(w);m.cleanup={verifiedAt:new Date().toISOString(),allFixturesRemoved:true};await flush();}
 else if(command==='reconcile'){
  // Read-only against the backend: aligns interrupted grading checkpoints with what the exact fixture stored.
  for(const w of m.waves.filter(w=>w.id&&w.candidates&&w.status==='running'&&w.candidates.every(c=>c.complete))){
   await scope(w);const ctx=context(w,null,'reconcile_read');const attempts=w.candidates.map(c=>c.attempt);const evaluations=[];
   for(let i=0;i<attempts.length;i+=100)evaluations.push(...await all('screening_evaluations',`attempt_id=in.(${attempts.slice(i,i+100).join(',')})&select=id,attempt_id,question_id,status`,ctx));
   const actions=[];for(const c of w.candidates){const mine=Object.fromEntries(evaluations.filter(e=>e.attempt_id===c.attempt).map(e=>[e.question_id,e.status]));actions.push(...reconcileGrading(c,mine));}
   (w.reconciliations??=[]).push({at:new Date().toISOString(),steps:actions.length,byStatus:actions.reduce((n,a)=>({...n,[a.status]:(n[a.status]??0)+1}),{})});
   console.log(`${w.pass} wave ${w.wave}: reconciled ${actions.length} interrupted grading steps.`);
  }
  m.status='reconciled';
 }
 else if(command==='inspect'){for(const w of [m.canary,...m.waves].filter(w=>w.candidates&&w.candidates.every(c=>c.complete)))await inspect(w);}
 else {await preflight(command!=='canary');if(command==='setup')await setup(m.canary);else if(command==='canary'){await setup(m.canary);await wave(m.canary);m.status='canary-passed';}else if(command==='run'){
   const canaryReady=m.config.runShape==='single_burst'?m.canaryEvidence?.runId==='canary-20261214-2329'&&m.canaryEvidence?.integrityPassed===true:m.canary.status==='completed'&&m.canary.integrity?.ok;
   if(!canaryReady)throw new Error('The selected run requires validated real-Judge0 canary evidence.');
   for(const [i,w]of m.waves.entries()){assertNextWave(m.waves.slice(0,i));await preflight(true);await setup(w);await wave(w);}m.status='completed';
 }}await flush();await reports();
}catch(e){m.status='stopped';m.failures.push({message:e.message});await flush();await reports();throw e;}
