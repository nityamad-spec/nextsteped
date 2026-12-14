/** Pure scheduling and safety rules for the opt-in real-provider pipeline. */
export const RUN_EXECUTION_CAP = 2000;
export const SCENARIOS = ['normal', 'offline', 'second_device', 'closed_window', 'retake'];
export const DEFAULT_ALLOCATION = { normal: 50, offline: 50, second_device: 25, closed_window: 25, retake: 50 };
export const PASSES = ['realistic', 'burst'];
export function allocationRows(allocation = DEFAULT_ALLOCATION, total = 200) {
  if (Object.keys(allocation).some(k => !SCENARIOS.includes(k)) || SCENARIOS.some(k => !Number.isInteger(allocation[k]) || allocation[k] < 0) || Object.values(allocation).reduce((a,b)=>a+b,0) !== total) throw new Error('Scenario allocations must be non-negative integers summing to the wave size.');
  return SCENARIOS.flatMap(scenario => Array.from({length:allocation[scenario]},()=>scenario));
}
export function schedule() { return Array.from({length:4},(_,i)=>({pass:i<2?'realistic':'burst',wave:i+1,size:200})); }
export function assertNextWave(previous) {
  if (previous.some(w => w.status !== 'completed' || !w.integrity?.ok)) throw new Error('Earlier waves must finish grading and integrity checks before another starts.');
}
export function plannedReservations(allocation=DEFAULT_ALLOCATION) { return 8 + 4 * 3 * (allocation.normal+allocation.retake+allocation.offline); }
export function validateLimits(config, {full = true} = {}) {
  for (const k of (!full && config.serialCanary === true ? ['maxExecutions'] : ['judge0Concurrency','judge0RequestsPerMinute','maxExecutions'])) if (!Number.isInteger(config[k]) || config[k] <= 0) throw new Error(`Confirmed ${k} is required; no provider limits are assumed.`);
  if (config.maxExecutions > RUN_EXECUTION_CAP) throw new Error('The owner-approved hard cap is 2000 executions; configuration cannot raise it.');
  if (config.maxExecutions < 8) throw new Error('The two-candidate canary needs a budget of at least eight execution reservations.');
  if (full && config.maxExecutions < plannedReservations(config.allocation??DEFAULT_ALLOCATION)) throw new Error('The default complete workload exceeds the approved execution cap; choose a reduced workload before running.');
  if (full && (!config.limitsConfirmed || !config.safeWindowConfirmed)) throw new Error('Full load requires confirmed provider limits and an assessment-free execution window.');
  allocationRows(config.allocation ?? DEFAULT_ALLOCATION);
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
  constructor({concurrency,requestsPerMinute}, {clock=()=>Date.now(),wait=ms=>new Promise(r=>setTimeout(r,ms))}={}) {
    this.concurrency=concurrency;this.spacing=Math.ceil(21*60000/requestsPerMinute);this.clock=clock;this.wait=wait;this.active=0;this.peak=0;this.queue=[];this.next=0;this.stopped=false;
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
  constructor(save){this.save=save;this.tail=Promise.resolve();}
  flush(){const job=this.tail.then(()=>this.save());this.tail=job.catch(()=>{});return job;}
}
export async function durableStep(state,key,work,flush) {
  if(state.steps?.[key]?.done)return state.steps[key].value;
  state.steps??={};
  if(state.steps[key]?.started)throw new Error(`Uncertain operation ${key}; inspect and reconcile before resuming. No write is blindly retried.`);
  state.steps[key]={started:true};await flush();
  const value=await work();state.steps[key]={done:true,value};await flush();return value;
}

/** Same 16-byte lowercase-hex page identity accepted by the production screening runner. */
export function screeningPageId(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length !== 16) throw new Error("A page identity requires exactly 16 bytes.");
  return Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");
}
