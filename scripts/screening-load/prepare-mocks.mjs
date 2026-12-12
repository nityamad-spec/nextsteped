/** Creates temporary, expiring, test-ID-scoped deployment copies; never changes production functions. */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
const scope=JSON.parse(await readFile('/tmp/screening-load/scope.json','utf8'));
const guard=`const BENCHMARK_IDS = ${JSON.stringify(scope.ids)};\nconst BENCHMARK_EXPIRY = ${JSON.stringify(scope.expiresAt)};\n`;
const mock=`export { judgeVerdict, Judge0Error } from '../_shared/judge0.ts';
export async function runOnJudge0(language: string, code: string, stdin: string) {
  if (language !== 'python' || stdin !== '') throw new Error('Unexpected benchmark input');
  // Deliberately synthetic; this is NOT evidence of real Judge0 capacity.
  await new Promise(resolve => setTimeout(resolve, 500 + Math.random() * 1000));
  return { statusId: 3, status: 'Accepted', stdout: code.trim() === 'print(42)' ? '42' : '0', stderr: '', compileOutput: '', message: '' };
}
`;
let grader=await readFile('supabase/functions/grade-screening-attempt/index.ts','utf8');
grader=grader.replace("from '../_shared/judge0.ts'", "from './judge0-mock.ts'");
grader=guard+grader;
grader=grader.replace("  if(b.action==='sync_agent') {",`  if (b.action !== 'grade' || Date.now() > Date.parse(BENCHMARK_EXPIRY)) return json({error:'Benchmark closed'},403);
  const {data:scopeAttempt} = await db.from('screening_attempts').select('test_id').eq('id',b.attempt_id).maybeSingle();
  if (!scopeAttempt || !BENCHMARK_IDS.includes(scopeAttempt.test_id)) return json({error:'Benchmark fixture required'},403);
  if(b.action==='sync_agent') {`);
// Remove unreachable sync branch to preserve TypeScript narrowing.
const begin=grader.indexOf("  if(b.action==='sync_agent') {");const end=grader.indexOf('  let claimed:',begin);grader=grader.slice(0,begin)+grader.slice(end);
let runner=await readFile('supabase/functions/screening-runner/index.ts','utf8');
runner=guard+runner.replace("from '../_shared/judge0.ts'", "from './judge0-mock.ts'");
runner=runner.replace('  const b = parsed.data;',`  const b = parsed.data;
  if (b.action !== 'run_samples' || Date.now() > Date.parse(BENCHMARK_EXPIRY)) return json({error:'Benchmark samples only'},403);`);
// Remove unreachable verify branch and unrelated action handlers; reuse current/question helpers unchanged.
const verifyStart=runner.indexOf("    if (b.action === 'verify') {");const verifyEnd=runner.indexOf('    const a = await loadAttempt',verifyStart);runner=runner.slice(0,verifyStart)+runner.slice(verifyEnd);
runner=runner.replace("    if (!a) return json({ error: 'Your session has ended. Sign in again.' }, 401);", "    if (!a) return json({ error: 'Your session has ended. Sign in again.' }, 401);\n    if (!BENCHMARK_IDS.includes(a.test_id)) return json({error:'Benchmark fixture required'},403);");
const unrelated=runner.indexOf("    if (b.action === 'state')");const qStart=runner.indexOf('    const q = await questionInSection',unrelated);runner=runner.slice(0,unrelated)+runner.slice(qStart);
const saveStart=runner.indexOf("    if (b.action === 'save_answer')");const sampleStart=runner.indexOf("    if (b.action === 'run_samples')",saveStart);runner=runner.slice(0,saveStart)+runner.slice(sampleStart);
const audioStart=runner.indexOf("    if (q.format !== 'voice')");const catchStart=runner.indexOf('  } catch (e)',audioStart);runner=runner.slice(0,audioStart)+runner.slice(catchStart);
for (const [name,source] of [['screening-load-grader',grader],['screening-load-samples',runner]]) {
 await mkdir(`supabase/functions/${name}`,{recursive:true});
 await writeFile(`supabase/functions/${name}/judge0-mock.ts`,mock);
 await writeFile(`supabase/functions/${name}/index.ts`,source);
}
console.log('Prepared two expiring fixture-restricted mock functions. Production functions unchanged.');
