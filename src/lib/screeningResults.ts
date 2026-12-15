export { VOICE_CATEGORIES, VOICE_LEVELS, scoreVoiceRubric } from '../../supabase/functions/_shared/employment-diagnostic-scoring';
export type SectionScore = { id: string; title: string; score: number | null; weight: number; minimum: number | null; done: number; total: number };
export type ScreeningResult = { candidate_id: string; attempt_id: string; full_name: string; email: string; candidate_ref: string | null; attempt_number: number; set_id: string; set_label: string; evaluation_status: string; section_scores: SectionScore[]; composite_score: number | null; sectional_pass: boolean; rank: number | null; percentile: number | null; qualified: boolean; warning_count: number; submitted_at: string | null };
export function resultCsv(rows: ScreeningResult[]): string {
  const quote=(v:unknown)=>`"${String(v??'').replace(/^[=+@-]/,"'$&").replace(/"/g,'""')}"`;
  const sectionTitles=[...new Set(rows.flatMap(r=>r.section_scores.map(s=>s.title)))];
  return [ ['Name','Email','Candidate ID','Attempt','Set','Rank','Percentile','Composite','Status',...sectionTitles], ...rows.map(r=>[r.full_name,r.email,r.candidate_ref,r.attempt_number,r.set_label,r.rank,r.percentile,r.composite_score,r.evaluation_status==='completed'?(r.qualified?'Qualified':'Cutoff missed'):r.evaluation_status,...sectionTitles.map(t=>r.section_scores.find(s=>s.title===t)?.score)]) ].map(r=>r.map(quote).join(',')).join('\r\n');
}

export async function runWorkerPool<T>(
  items: readonly T[],
  worker: (item: T, index: number) => Promise<void>,
  options: { concurrency?: number; shouldStop?: () => boolean } = {},
): Promise<void> {
  const concurrency = Math.max(1, Math.floor(options.concurrency ?? 5));
  let nextIndex = 0;
  const lanes = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (!options.shouldStop?.()) {
      const index = nextIndex++;
      if (index >= items.length) return;
      await worker(items[index], index);
    }
  });
  await Promise.all(lanes);
}