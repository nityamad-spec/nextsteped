/** Pure scheduling and safety rules for the opt-in real-provider pipeline. */
export const RUN_EXECUTION_CAP = 2000;
export const SCENARIOS = ['normal', 'offline', 'second_device', 'closed_window', 'retake'];
export const DEFAULT_ALLOCATION = { normal: 50, offline: 50, second_device: 25, closed_window: 25, retake: 50 };
export const PASSES = ['realistic', 'burst'];
export function allocationRows(allocation = DEFAULT_ALLOCATION, total = 200) {
  if (Object.keys(allocation).some(k => !SCENARIOS.includes(k)) || SCENARIOS.some(k => !Number.isInteger(allocation[k]) || allocation[k] < 0) || Object.values(allocation).reduce((a,b)=>a+b,0) !== total) throw new Error('Scenario allocations must be non-negative integers summing to the wave size.');
  return SCENARIOS.flatMap(scenario => Array.from({length:allocation[scenario]},()=>scenario));
}
export function schedule(shape='four_wave') {
  if(shape==='single_burst') return [{pass:'burst',wave:1,size:200}];
  if(shape!=='four_wave') throw new Error('Run shape must be four_wave or single_burst.');
  return Array.from({length:4},(_,i)=>({pass:i<2?'realistic':'burst',wave:i+1,size:200}));
}
export function assertNextWave(previous) {
  if (previous.some(w => w.status !== 'completed' || !w.integrity?.ok)) throw new Error('Earlier waves must finish grading and integrity checks before another starts.');
}
export function plannedReservations(allocation=DEFAULT_ALLOCATION, shape='four_wave') {
  const waves=schedule(shape).length;
  return (shape==='single_burst'?0:8) + waves * 3 * (allocation.normal+allocation.retake+allocation.offline);
}
export function validateLimits(config, {full = true} = {}) {
  const shape=config.runShape??'four_wave',single=shape==='single_burst';
  schedule(shape);
  if(single&&config.unthrottledBurst!==true) throw new Error('Single-burst runs require the explicitly approved unthrottled provider mode.');
  if(!single&&config.unthrottledBurst===true) throw new Error('Unthrottled provider mode is restricted to the approved single-burst shape.');
  for (const k of (single||(!full&&config.serialCanary===true) ? ['maxExecutions'] : ['judge0Concurrency','judge0RequestsPerMinute','maxExecutions'])) if (!Number.isInteger(config[k]) || config[k] <= 0) throw new Error(`Confirmed ${k} is required; no provider limits are assumed.`);
  if (config.maxExecutions > RUN_EXECUTION_CAP) throw new Error('The owner-approved hard cap is 2000 executions; configuration cannot raise it.');
  if (!single&&config.maxExecutions < 8) throw new Error('The two-candidate canary needs a budget of at least eight execution reservations.');
  if (full && config.maxExecutions < plannedReservations(config.allocation??DEFAULT_ALLOCATION,shape)) throw new Error('The selected complete workload exceeds the approved execution cap; choose a reduced workload before running.');
  if (full && (!config.safeWindowConfirmed || (!single&&!config.limitsConfirmed))) throw new Error('Full load requires the applicable provider limits and an assessment-free execution window.');
  const allocation=config.allocation??DEFAULT_ALLOCATION;allocationRows(allocation);
  if(single&&(allocation.normal!==200||Object.entries(allocation).some(([k,v])=>k!=='normal'&&v!==0))) throw new Error('The approved single burst requires exactly 200 normal completers and no other scenarios.');
  if (!Number.isInteger(config.seed)) throw new Error('A reproducible integer seed is required.');
}
export function seeded(seed) { let n=seed>>>0; return ()=>{n=(Math.imul(1664525,n)+1013904223)>>>0;return n/4294967296;}; }
export function delayFor(random, format, pass) {
  if (pass === 'burst') return 0;
  const [min,max] = format === 'coding' ? [30000,60000] : format === 'short_answer' ? [10000,20000] : [5000,15000];
  return Math.round(min + random()*(max-min));
}
export function batches(events, size=40) {
  if (!Number.isInteger(size) || size<1 || size>40) throw new Error('Sync batches must contain 1–40 events.');
  return Array.from({length:Math.ceil(events.length/size)},(_,i)=>({events:events.slice(i*size,(i+1)*size),more:(i+1)*size<events.length}));
}
export function scenarioExpectation(scenario) {
  return {status:'submitted',closedReason:scenario==='second_device'?'other_device':scenario==='closed_window'?'left_window':null,answers:['second_device','closed_window'].includes(scenario)?1:5,archived:scenario==='retake'?1:0};
}
export function integritySummary(candidates, attempts, answers, evaluations, results) {
  const errors=[];let expectedAnswers=0,archived=0;
  for (const c of candidates) {
    const exp=scenarioExpectation(c.scenario),mine=attempts.filter(a=>a.candidate_id===c.candidate_id),current=mine.filter(a=>a.status!=='archived');
    if(current.length!==1) {errors.push(`${c.label}: expected one current attempt`);continue;}
    const a=current[0],aa=answers.filter(x=>x.attempt_id===a.id),ee=evaluations.filter(x=>x.attempt_id===a.id);
    expectedAnswers+=exp.answers;archived+=exp.archived;
    if(a.status!==exp.status || (a.closed_reason??null)!==exp.closedReason) errors.push(`${c.label}: incorrect terminal state`);
    if(mine.filter(x=>x.status==='archived').length!==exp.archived) errors.push(`${c.label}: incorrect archived attempt count`);
    if(aa.length!==exp.answers || ee.length!==5 || ee.some(e=>e.status!=='completed')) errors.push(`${c.label}: missing answers or completed evaluations`);
    const r=results.find(r=>r.candidate_id===c.candidate_id);
    if(!r || r.evaluation_status!=='completed' || r.rank==null || Math.abs(Number(r.composite_score)-c.expectedScore)>0.011) errors.push(`${c.label}: score or ranking mismatch`);
    for(const x of aa) {
      const expected=c.expectedAnswers?.[x.question_id];
      if(!expected || Object.entries(expected).some(([k,v])=>x[k]!==v)) errors.push(`${c.label}: saved answer mismatch`);
    }
    if(c.scenario==='retake') {
      const old=mine.find(x=>x.status==='archived');
      if(!old || old.warning_count!==2 || answers.filter(x=>x.attempt_id===old.id).length!==1) errors.push(`${c.label}: retake audit lost`);
    }
  }
  return {ok:!errors.length,errors,candidates:candidates.length,attempts:attempts.length,expectedAnswers,archived,submitted:attempts.filter(a=>a.status==='submitted').length,answers:answers.filter(a=>attempts.find(t=>t.id===a.attempt_id)?.status!=='archived').length,completedEvaluations:evaluations.filter(e=>e.status==='completed').length,ranked:results.filter(r=>r.rank!=null).length};
}
export class ProviderGate {
  constructor({concurrency,requestsPerMinute,unthrottled=false}, {clock=()=>Date.now(),wait=ms=>new Promise(r=>setTimeout(r,ms))}={}) {
    this.concurrency=unthrottled?Infinity:concurrency;this.spacing=unthrottled?0:Math.ceil(21*60000/requestsPerMinute);this.clock=clock;this.wait=wait;this.active=0;this.peak=0;this.queue=[];this.next=0;this.stopped=false;
  }
  stop(){this.stopped=true;while(this.queue.length)this.queue.shift().reject(new Error('Provider safety stop'));}
  async run(work,jobs=1) {
    if(this.stopped)throw new Error('Provider safety stop');
    await new Promise((resolve,reject)=>{this.queue.push({resolve,reject});this.pump();});
    try { const start=Math.max(this.clock(),this.next);this.next=start+this.spacing*jobs;await this.wait(Math.max(0,start-this.clock()));if(this.stopped)throw new Error('Provider safety stop');return await work(); }
    finally {this.active--;this.pump();}
  }
  pump(){while(!this.stopped&&this.active<this.concurrency&&this.queue.length){this.active++;this.peak=Math.max(this.peak,this.active);this.queue.shift().resolve();}}
}
/** Serialize atomic checkpoint writes even while 200 candidate workers run. */
export class Checkpoints {
  constructor(save){this.save=save;this.tail=Promise.resolve();this.queued=null;}
  /**
   * Group commit: callers arriving while a write is still waiting share that one write, which
   * snapshots state only when it starts, so every caller's earlier change is on disk before its
   * promise resolves. Writes never overlap; one write per caller made a 200-worker wave quadratic.
   */
  flush(){
    if(this.queued)return this.queued;
    const job=this.tail.then(()=>{this.queued=null;return this.save();});
    this.queued=job;this.tail=job.catch(()=>{});return job;
  }
}
export async function durableStep(state,key,work,flush) {
  if(state.steps?.[key]?.done)return state.steps[key].value;
  state.steps??={};
  if(state.steps[key]?.started)throw new Error(`Uncertain operation ${key}; inspect and reconcile before resuming. No write is blindly retried.`);
  state.steps[key]={started:true};await flush();
  const value=await work();state.steps[key]={done:true,value};await flush();return value;
}

/**
 * Reconciles interrupted grading steps against the evaluations actually stored for the exact fixture.
 * Only grading claims qualify: the grader reuses saved cases, so a new claim never repeats finished work.
 * Completed evaluations are acknowledged without another request; failed ones are flagged for an explicit retry claim.
 * Any other interrupted step is left untouched and still refuses to resume.
 */
export function reconcileGrading(candidate, statusByQuestion) {
  const actions=[];
  for(const [key,step] of Object.entries(candidate.steps??{})) {
    const match=/^grade-([0-9a-f-]{36})-\d+$/.exec(key);
    if(!match||step?.done||!step?.started)continue;
    const status=statusByQuestion[match[1]]??'absent';
    if(status==='running')throw new Error(`${candidate.label}: an evaluation is still being processed; reconcile later.`);
    if(!['absent','pending','failed','completed'].includes(status))throw new Error(`${candidate.label}: unknown evaluation state.`);
    if(status==='completed')candidate.steps[key]={done:true,value:{status:'completed',reconciled:true}};
    else{delete candidate.steps[key];if(status==='failed'){candidate.gradeRetry??={};candidate.gradeRetry[match[1]]=true;}}
    actions.push({key,status});
  }
  return actions;
}

/** Same 16-byte lowercase-hex page identity accepted by the production screening runner. */
export function screeningPageId(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length !== 16) throw new Error("A page identity requires exactly 16 bytes.");
  return Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");
}

/** Hall code in the app's stored format: 4-12 uppercase letters or digits. */
export const HALL_CODE_FORMAT = /^[A-Z0-9]{4,12}$/;
export function screeningHallCode(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 2 || bytes.length > 6) throw new Error("A hall code requires 2 to 6 bytes.");
  return Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("").toUpperCase();
}

/**
 * Mirrors the stored-data rules of the screening tables so that a malformed fixture
 * is refused locally, before any write reaches the shared backend.
 */
export function fixtureIssues({test, sections=[], questions=[], cases=[], candidates=[]}={}) {
  const issues=[], len=(v,max)=>typeof v==='string'&&v.trim().length>=1&&v.trim().length<=max, int=v=>Number.isInteger(v);
  if(!test)issues.push('test: missing');else{
    if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(test.id??''))issues.push('test.id: not a UUID');
    if(!len(test.title,200))issues.push('test.title: 1-200 characters');
    if(test.hall_code!=null&&!HALL_CODE_FORMAT.test(test.hall_code))issues.push('test.hall_code: 4-12 uppercase letters or digits');
    const r=test.ranking_criteria;
    if(!(r?.type==='top_n'&&int(r.count)&&r.count>=1)&&!(r?.type==='percentile'&&r.top_percent>0&&r.top_percent<=100))issues.push('test.ranking_criteria: invalid shape');
  }
  sections.forEach((s,i)=>{const p=`section ${i+1}`;
    if(!len(s.title,160))issues.push(`${p}.title: 1-160 characters`);
    if(!['aptitude','coding','voice'].includes(s.kind))issues.push(`${p}.kind: unknown`);
    if(!int(s.position)||s.position<1)issues.push(`${p}.position: at least 1`);
    if(!int(s.duration_minutes)||s.duration_minutes<1||s.duration_minutes>600)issues.push(`${p}.duration_minutes: 1-600`);
    if(!(s.weight_percent>0&&s.weight_percent<=100))issues.push(`${p}.weight_percent: above 0, at most 100`);});
  if(sections.length&&sections.reduce((n,s)=>n+Number(s.weight_percent),0)!==100)issues.push('sections: weights must total 100');
  if(new Set(sections.map(s=>s.position)).size!==sections.length)issues.push('sections: duplicate position');
  questions.forEach((q,i)=>{const p=`question ${i+1}`;
    if(!len(q.prompt,20000))issues.push(`${p}.prompt: 1-20000 characters`);
    if(!['mcq','true_false','short_answer','coding','voice'].includes(q.format))issues.push(`${p}.format: unknown`);
    if(!int(q.position)||q.position<1)issues.push(`${p}.position: at least 1`);
    if(!['easy','medium','hard'].includes(q.difficulty))issues.push(`${p}.difficulty: unknown`);
    if(!(q.difficulty_estimate>=0.1&&q.difficulty_estimate<=1))issues.push(`${p}.difficulty_estimate: 0.10-1.00`);
    if(!int(q.bloom_level)||q.bloom_level<1||q.bloom_level>6)issues.push(`${p}.bloom_level: 1-6`);
    if(!int(q.expected_time_seconds)||q.expected_time_seconds<5||q.expected_time_seconds>7200)issues.push(`${p}.expected_time_seconds: 5-7200`);
    if(q.language!=null&&q.language!=='python')issues.push(`${p}.language: python only`);
    if(!/^set_\d+$/.test(q.set_id??''))issues.push(`${p}.set_id: invalid`);
    if(q.format==='mcq'){const n=Number(/^opt_(\d+)$/.exec(q.correct_option_id??'')?.[1]);
      if(!Array.isArray(q.options)||q.options.length<2||q.options.some(o=>!len(o,2000))||new Set(q.options).size!==q.options.length)issues.push(`${p}.options: at least two distinct non-empty choices`);
      else if(!(n>=1&&n<=q.options.length))issues.push(`${p}.correct_option_id: must name one of the choices`);}
    if(q.format==='short_answer'&&!len(q.correct_answer,20000))issues.push(`${p}.correct_answer: required`);});
  cases.forEach((c,i)=>{const p=`case ${i+1}`;
    if(!len(c.label,160))issues.push(`${p}.label: 1-160 characters`);
    if(!int(c.position)||c.position<1)issues.push(`${p}.position: at least 1`);
    if(!(c.points>0&&c.points<=1000))issues.push(`${p}.points: above 0, at most 1000`);});
  candidates.forEach((c,i)=>{const p=`candidate ${i+1}`;
    if(!len(c.full_name,200))issues.push(`${p}.full_name: 1-200 characters`);
    if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c.email??''))issues.push(`${p}.email: invalid`);});
  if(new Set(candidates.map(c=>c.email)).size!==candidates.length)issues.push('candidates: duplicate email');
  return issues;
}
export function assertFixture(fixture) {
  const issues=fixtureIssues(fixture);
  if(issues.length)throw new Error(`Test data refused before any write: ${issues.slice(0,5).join('; ')}`);
}
