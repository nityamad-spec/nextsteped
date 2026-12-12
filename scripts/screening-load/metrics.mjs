export function summarize(rows) {
  const times = rows.map(r => r.ms).sort((a,b) => a-b);
  const percentile = p => times.length ? times[Math.ceil(times.length*p)-1] : null;
  return {requests:rows.length, failures:rows.filter(r=>!r.ok).length,
    p50_ms:percentile(.5),p95_ms:percentile(.95),p99_ms:percentile(.99),max_ms:times.at(-1)??null,
    statuses:rows.reduce((counts,r)=>({...counts,[r.status]:(counts[r.status]??0)+1}),{})};
}
export async function burst(items, work) {
  // All requests launch in the same event-loop turn; record actual launch spread.
  const launches=[];
  await Promise.all(items.map((item,i)=>{launches.push(performance.now());return work(item,i);}));
  return launches.length ? Math.max(...launches)-Math.min(...launches) : 0;
}
