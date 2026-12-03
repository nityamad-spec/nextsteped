export interface RubricCriterion { title: string; description: string; weight: number }
export interface EnvironmentChoice { key: string; label: string; kind: 'internal' | 'external' }
export function approvedCapstoneEnvironments(internalOn: boolean, internal: string[], externalOn: boolean, external: { id: string; title: string; is_enabled: boolean }[]): EnvironmentChoice[] {
  return [
    ...(internalOn ? internal.filter(id => ['judge0', 'serverless_gpu'].includes(id)).map(id => ({ key: `internal:${id}`, label: id === 'judge0' ? 'Judge0' : 'Serverless GPU', kind: 'internal' as const })) : []),
    ...(externalOn ? external.filter(e => e.is_enabled).map(e => ({ key: `external:${e.id}`, label: e.title, kind: 'external' as const })) : []),
  ];
}
export function validateCapstone(title: string, description: string, rubric: RubricCriterion[], status: string, selected: string[], approved: EnvironmentChoice[]) {
  if (!title.trim() || !description.trim()) return 'Add a title and project description.';
  if (rubric.some(r => !r.title.trim() || !r.description.trim() || !Number.isFinite(r.weight) || r.weight <= 0 || r.weight > 100)) return 'Each grading criterion needs a title, guidelines, and a weight above 0 and at most 100.';
  if ((rubric.length || status === 'published') && Math.abs(rubric.reduce((sum, r) => sum + r.weight, 0) - 100) > 0.000001) return 'Grading weights must total 100%.';
  if (selected.some(key => !approved.some(e => e.key === key))) return 'Remove unavailable coding environments before saving.';
  return null;
}
export function capstoneStepStatus(count: number, opened: boolean): 'Complete' | 'In Progress' | 'Not Started' {
  return count > 0 ? 'Complete' : opened ? 'In Progress' : 'Not Started';
}
