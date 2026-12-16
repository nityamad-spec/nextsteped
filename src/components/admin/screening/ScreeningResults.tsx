import { useRef,useState } from 'react';
import { useQuery,useQueryClient } from '@tanstack/react-query';
import { CheckCheck,Download,Eye,Loader2,RefreshCw,UserPlus } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Table,TableHeader,TableHead,TableRow,TableBody,TableCell } from '@/components/ui/table';
import { Select,SelectContent,SelectItem,SelectTrigger,SelectValue } from '@/components/ui/select';
import { Alert,AlertDescription } from '@/components/ui/alert';
import { useToast } from '@/hooks/use-toast';
import { resultCsv,runWorkerPool,type ScreeningResult } from '@/lib/screeningResults';
import ScreeningResultDetail from './ScreeningResultDetail';
import ScreeningAdmissionDialog from './ScreeningAdmissionDialog';
const number=(v:number|null)=>v===null?'—':v.toFixed(2);
export default function ScreeningResults({testId}:{testId:string}) {
  const qc=useQueryClient();const {toast}=useToast();const [filter,setFilter]=useState('all');const [search,setSearch]=useState('');const [page,setPage]=useState(0);const [selected,setSelected]=useState<Set<string>>(new Set());const [detail,setDetail]=useState<ScreeningResult|null>(null);const [admitting,setAdmitting]=useState(false);const [grading,setGrading]=useState(false);const [progress,setProgress]=useState('');const stop=useRef(false);
  const [concurrency,setConcurrency]=useState(5);
  const results=useQuery({queryKey:['screening-results',testId],queryFn:async()=>{const {data,error}=await supabase.rpc('screening_results',{_test_id:testId});if(error)throw error;return(data??[]).map(r=>({...r,section_scores:r.section_scores as unknown as ScreeningResult['section_scores']})) as ScreeningResult[];}});
  const admissions=useQuery({queryKey:['screening-admissions',testId],queryFn:async()=>{
    // Filter by test through the attempt join: a list of attempt IDs overflows the request URL on large cohorts.
    const all:{candidate_id:string;target_type:string;target_id:string;outcome:string}[]=[];
    for(let from=0;;from+=1000){
      const {data,error}=await supabase.from('screening_admissions').select('id,candidate_id,target_type,target_id,outcome,screening_attempts!inner(test_id)').eq('screening_attempts.test_id',testId).order('id').range(from,from+999);
      if(error)throw error;
      all.push(...(data??[]));
      if((data?.length??0)<1000)break;
    }
    return all;
  }});
  const rows=results.data??[];const pending=rows.filter(r=>r.evaluation_status!=='completed');const completed=rows.filter(r=>r.evaluation_status==='completed');const qualified=completed.filter(r=>r.qualified);const selectedRows=rows.filter(r=>selected.has(r.candidate_id)&&r.evaluation_status==='completed');
  const visible=rows.filter(r=>(filter==='all'||filter==='qualified'&&r.qualified||filter==='missed'&&r.evaluation_status==='completed'&&!r.qualified||filter==='pending'&&r.evaluation_status!=='completed')&&`${r.full_name} ${r.email} ${r.candidate_ref??''}`.toLowerCase().includes(search.toLowerCase()));const slice=visible.slice(page*50,page*50+50);const sections=rows[0]?.section_scores??[];
  const refresh=()=>{qc.invalidateQueries({queryKey:['screening-results',testId]});qc.invalidateQueries({queryKey:['screening-admissions',testId]});};
  async function grade(retry:boolean) {
    if(grading)return;
    if(retry&&!confirm('Retry failed evaluations? Interrupted AI requests may already have been billed. Running evaluations can be retried only after 10 minutes.'))return;
    setGrading(true);stop.current=false;
    const jobs=[...pending];const startedAt=Date.now();let failures=0;let processed=0;let active=0;
    const elapsed=(ms:number)=>{const seconds=Math.max(0,Math.floor(ms/1000));return `${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`;};
    const updateProgress=()=>{
      const elapsedMs=Date.now()-startedAt;
      const remaining=processed>0&&processed<jobs.length?` · about ${elapsed(elapsedMs/processed*(jobs.length-processed))} left`:'';
      setProgress(`${stop.current?'Pausing · ':''}${processed} / ${jobs.length} candidates · ${active} active of ${concurrency} workers · ${failures} errors · ${elapsed(elapsedMs)} elapsed${remaining}`);
    };
    updateProgress();
    try {
      const {data:secs,error:secError}=await supabase.from('screening_sections').select('id').eq('test_id',testId);if(secError)throw secError;if(!secs?.length)return;
      const {data:questions,error:qError}=await supabase.from('screening_questions').select('id,set_id').in('section_id',secs.map(s=>s.id)).order('position');if(qError)throw qError;
      await runWorkerPool(jobs,async r=>{
        active++;updateProgress();
        try {
          for(const q of (questions??[]).filter(q=>q.set_id===r.set_id)){
            // Each request grades one response or at most two coding cases.
            let more=true;let loops=0;
            while(more&&loops++<100){
              try {
                const {data,error}=await supabase.functions.invoke('grade-screening-attempt',{body:{action:'grade',attempt_id:r.attempt_id,question_id:q.id,retry}});
                if(error||data?.error){failures++;more=false;}else more=data?.status==='pending';
              }catch{failures++;more=false;}
            }
          }
        }finally{
          active--;processed++;updateProgress();
          if(processed%5===0)refresh();
        }
      },{concurrency,shouldStop:()=>stop.current});
      toast({title:stop.current?'Grading paused':failures?'Grading finished with errors':'Grading complete',description:failures?`${failures} responses need review or retry. Saved scores are preserved.`:undefined,variant:failures?'destructive':'default'});
    }catch(e){toast({title:'Could not grade',description:e instanceof Error?e.message:'Please retry.',variant:'destructive'});}finally{setGrading(false);setProgress('');refresh();}
  }
  function exportResults(){const url=URL.createObjectURL(new Blob([resultCsv(visible)],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='screening-results.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  return <div className="space-y-5 min-w-0">
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 border-y py-4">{[['Submitted',rows.length],['Evaluated',completed.length],['Qualified',qualified.length],['Average score',completed.length?`${(completed.reduce((n,r)=>n+(r.composite_score??0),0)/completed.length).toFixed(2)}%`:'—']].map(([label,value])=><div key={label} className="min-w-0"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 text-2xl font-semibold">{value}</p></div>)}</div>
    <div className="flex flex-wrap gap-2 items-center justify-between"><h2 className="font-semibold">Results</h2><div className="flex flex-wrap gap-2">
      <Select value={String(concurrency)} onValueChange={v=>setConcurrency(Number(v))} disabled={grading}><SelectTrigger className="h-9 w-36" aria-label="Grading workers" aria-describedby={concurrency>=20?'grading-load-warning':undefined}><SelectValue/></SelectTrigger><SelectContent>{[1,2,5,10,20,50].map(value=><SelectItem key={value} value={String(value)}>{value} {value===1?'worker':'workers'}</SelectItem>)}</SelectContent></Select>
      <Button size="sm" variant="outline" disabled={grading||!pending.length} onClick={()=>grade(false)}>{grading?<Loader2 className="h-4 w-4 mr-2 animate-spin"/>:<CheckCheck className="h-4 w-4 mr-2"/>}{grading?'Grading…':'Grade submissions'}</Button>
      <Button size="sm" variant="outline" disabled={grading||!pending.some(r=>r.evaluation_status==='failed'||r.evaluation_status==='running')} onClick={()=>grade(true)}><RefreshCw className="h-4 w-4 mr-2"/>Retry evaluations</Button>
      {grading&&<Button variant="outline" size="sm" disabled={stop.current} onClick={()=>{stop.current=true;setProgress('Pausing after active candidates finish…');}}>Pause</Button>}
      <Button size="sm" variant="outline" disabled={!rows.length} onClick={exportResults}><Download className="h-4 w-4 mr-2"/>Export CSV</Button>
      <Button size="icon" variant="ghost" aria-label="Refresh results" disabled={grading} onClick={refresh}><RefreshCw className="h-4 w-4"/></Button>
    </div></div>
    {concurrency>=20&&<p id="grading-load-warning" className="text-sm text-muted-foreground">High concurrency increases provider load and may cause rate limits or timeouts. Provider capacity has not been verified for {concurrency} workers.</p>}
    {progress&&<p role="status" className="text-sm text-muted-foreground">{progress}</p>}
    {results.error&&<Alert variant="destructive"><AlertDescription>{results.error.message}</AlertDescription></Alert>}
    {admissions.error&&<Alert variant="destructive"><AlertDescription>{admissions.error.message}</AlertDescription></Alert>}
    {!!pending.length&&<Alert><AlertDescription>{pending.length} submissions are not fully evaluated. Rankings are provisional; batch admission is unavailable.</AlertDescription></Alert>}
    <div className="flex flex-wrap gap-2"><Input className="sm:max-w-64" aria-label="Search results" placeholder="Search name, email or candidate ID" value={search} onChange={e=>{setSearch(e.target.value);setPage(0);}}/><Select value={filter} onValueChange={v=>{setFilter(v);setPage(0);}}><SelectTrigger className="w-44" aria-label="Filter results"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="all">All results</SelectItem><SelectItem value="qualified">Qualified</SelectItem><SelectItem value="missed">Cutoff missed</SelectItem><SelectItem value="pending">Pending / failed</SelectItem></SelectContent></Select>
      <Button size="sm" variant="outline" disabled={!qualified.length} onClick={()=>setSelected(new Set(qualified.map(r=>r.candidate_id)))}>Select qualified</Button>
      <Button size="sm" disabled={!!pending.length||!selectedRows.length||grading} onClick={()=>setAdmitting(true)}><UserPlus className="h-4 w-4 mr-2"/>Batch admit ({selectedRows.length})</Button>
    </div>
    <div className="overflow-x-auto border rounded-md"><Table><TableHeader><TableRow><TableHead><Checkbox aria-label="Select visible results" checked={!!slice.length&&slice.filter(r=>r.evaluation_status==='completed').length>0&&slice.filter(r=>r.evaluation_status==='completed').every(r=>selected.has(r.candidate_id))} onCheckedChange={v=>{const next=new Set(selected);slice.filter(r=>r.evaluation_status==='completed').forEach(r=>v?next.add(r.candidate_id):next.delete(r.candidate_id));setSelected(next);}}/></TableHead><TableHead>Rank</TableHead><TableHead>Candidate</TableHead><TableHead>Set</TableHead>{sections.map(s=><TableHead className="whitespace-nowrap" key={s.id}>{s.title}</TableHead>)}<TableHead>Composite</TableHead><TableHead>Percentile</TableHead><TableHead>Status</TableHead><TableHead>Admissions</TableHead><TableHead/></TableRow></TableHeader><TableBody>
      {results.isLoading&&<TableRow><TableCell colSpan={9+sections.length} className="py-8 text-center">Loading results…</TableCell></TableRow>}
      {!results.isLoading&&!slice.length&&<TableRow><TableCell colSpan={9+sections.length} className="py-10 text-center text-muted-foreground">{rows.length?'No matching results.':'No submitted attempts yet.'}</TableCell></TableRow>}
      {slice.map(r=><TableRow key={r.attempt_id}><TableCell><Checkbox disabled={r.evaluation_status!=='completed'} checked={selected.has(r.candidate_id)} aria-label={`Select ${r.full_name}`} onCheckedChange={v=>{const next=new Set(selected);v?next.add(r.candidate_id):next.delete(r.candidate_id);setSelected(next);}}/></TableCell><TableCell>{r.rank??'—'}</TableCell><TableCell className="min-w-44"><p className="font-medium">{r.full_name}</p><p className="text-xs text-muted-foreground">{r.email}</p><p className="text-xs text-muted-foreground">{r.candidate_ref}</p></TableCell><TableCell><Badge variant="outline" className="whitespace-nowrap">{r.set_label}</Badge></TableCell>{sections.map(s=><TableCell key={s.id}>{number(r.section_scores.find(x=>x.id===s.id)?.score??null)}</TableCell>)}<TableCell className="font-medium">{number(r.composite_score)}</TableCell><TableCell>{number(r.percentile)}</TableCell><TableCell><Badge variant={r.qualified?'secondary':r.evaluation_status==='failed'?'destructive':'outline'} className="whitespace-nowrap">{r.evaluation_status==='completed'?(r.qualified?'Qualified':!r.sectional_pass?'Section cutoff missed':'Rank cutoff missed'):r.evaluation_status}</Badge></TableCell><TableCell>{admissions.data?.filter(a=>a.candidate_id===r.candidate_id).length||'—'}</TableCell><TableCell><Button size="icon" variant="ghost" aria-label={`Review ${r.full_name}`} onClick={()=>setDetail(r)}><Eye className="h-4 w-4"/></Button></TableCell></TableRow>)}
    </TableBody></Table></div>
    <div className="flex items-center justify-between text-xs text-muted-foreground gap-2"><span>{visible.length} results · equal scores share rank and cutoff eligibility</span><div className="flex gap-2"><Button size="sm" variant="outline" disabled={page===0} onClick={()=>setPage(page-1)}>Previous</Button><Button size="sm" variant="outline" disabled={(page+1)*50>=visible.length} onClick={()=>setPage(page+1)}>Next</Button></div></div>
    {detail&&<ScreeningResultDetail key={detail.attempt_id} result={rows.find(r=>r.attempt_id===detail.attempt_id)??detail} onClose={()=>setDetail(null)} onChanged={refresh}/>}
    {admitting&&<ScreeningAdmissionDialog testId={testId} rows={selectedRows} onClose={()=>setAdmitting(false)} onSaved={()=>{setSelected(new Set());refresh();}}/>}
  </div>;
}