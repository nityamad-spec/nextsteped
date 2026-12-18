/** Serverless GPU settings for one configured environment. Configuration only; saving never starts or changes Runpod compute. */
export const SERVERLESS_GPU_SLUG = 'serverless-gpu';
export type GpuChoiceKind = 'pool' | 'model';
export interface GpuOption { id: string; label: string; detail: string }

/** Runpod serverless pools: Runpod places the worker on whichever card in the pool has capacity. */
export const GPU_POOLS: GpuOption[] = [
  { id: 'AMPERE_16', label: '16 GB pool', detail: 'RTX A4000, RTX A4500, RTX 4000 Ada' },
  { id: 'AMPERE_24', label: '24 GB pool', detail: 'RTX 3090, RTX A5000, L4' },
  { id: 'AMPERE_48', label: '48 GB pool', detail: 'A40, RTX A6000' },
  { id: 'AMPERE_80', label: '80 GB pool', detail: 'A100' },
];
export const GPU_MODELS: GpuOption[] = [
  { id: 'NVIDIA RTX A4000', label: 'RTX A4000', detail: '16 GB' },
  { id: 'NVIDIA RTX A4500', label: 'RTX A4500', detail: '20 GB' },
  { id: 'NVIDIA GeForce RTX 3090', label: 'RTX 3090', detail: '24 GB' },
  { id: 'NVIDIA RTX A5000', label: 'RTX A5000', detail: '24 GB' },
  { id: 'NVIDIA GeForce RTX 4090', label: 'RTX 4090', detail: '24 GB' },
  { id: 'NVIDIA A100 80GB PCIe', label: 'A100', detail: '80 GB' },
];
export const GPU_TIMEOUT_PRESETS_SECONDS = [60, 120, 180, 300];
export const GPU_IDLE_PRESETS_MINUTES = [1, 2, 5];
export const DEFAULT_GPU_IMAGE = 'pytorch/pytorch:2.4.1-cuda12.4-cudnn9-runtime';
export const GPU_LIMITS = { gpuCount: [1, 4], timeout: [10, 600], idle: [1, 10], disk: [15, 50], packages: 30 } as const;

export interface ServerlessGpuSettings {
  mode: GpuChoiceKind;
  /** Pool id or GPU model id, according to mode. */
  primary: string;
  /** '' for none, otherwise 'pool:<id>' or 'model:<id>'. */
  fallback: string;
  gpu_count: number;
  execution_timeout_seconds: number;
  idle_minutes: number;
  container_disk_gb: number;
  image_name: string;
  /** Free text; packages separated by spaces, commas or new lines. */
  pip_packages: string;
}

export const gpuOptions = (kind: GpuChoiceKind) => (kind === 'pool' ? GPU_POOLS : GPU_MODELS);
export const gpuChoiceKey = (kind: GpuChoiceKind, id: string) => `${kind}:${id}`;
export function isServerlessGpuTemplate(template: { slug?: string | null } | null | undefined): boolean {
  return template?.slug === SERVERLESS_GPU_SLUG;
}
export function defaultServerlessGpuSettings(): ServerlessGpuSettings {
  return { mode: 'pool', primary: 'AMPERE_16', fallback: '', gpu_count: 1, execution_timeout_seconds: 120, idle_minutes: 1, container_disk_gb: 15, image_name: DEFAULT_GPU_IMAGE, pip_packages: '' };
}
export function parsePipPackages(text: string): string[] {
  return [...new Set(text.split(/[\s,]+/).map((p) => p.trim()).filter(Boolean))];
}

const PACKAGE = /^[A-Za-z0-9](?:[A-Za-z0-9._-]*[A-Za-z0-9])?(?:\[[A-Za-z0-9._,-]+\])?(?:(?:==|>=|<=|~=|!=|<|>)[A-Za-z0-9.*+!-]+(?:,(?:==|>=|<=|~=|!=|<|>)[A-Za-z0-9.*+!-]+)*)?$/;
const IMAGE = /^[a-z0-9][a-z0-9._\-/:@]*$/i;
const within = (n: number, [min, max]: readonly [number, number]) => Number.isInteger(n) && n >= min && n <= max;
function splitChoice(key: string): { kind: GpuChoiceKind; id: string } | null {
  const at = key.indexOf(':');
  const kind = key.slice(0, at);
  if (at < 1 || (kind !== 'pool' && kind !== 'model')) return null;
  return { kind, id: key.slice(at + 1) };
}

/** Returns a list of problems; empty when the settings can be saved. */
export function validateServerlessGpuSettings(s: ServerlessGpuSettings): string[] {
  const errors: string[] = [];
  if (!gpuOptions(s.mode).some((o) => o.id === s.primary)) errors.push(s.mode === 'pool' ? 'Choose a GPU memory pool.' : 'Choose a GPU model.');
  if (s.fallback) {
    const fallback = splitChoice(s.fallback);
    if (!fallback || !gpuOptions(fallback.kind).some((o) => o.id === fallback.id)) errors.push('Choose a fallback from the list, or no fallback.');
    else if (fallback.kind === s.mode && fallback.id === s.primary) errors.push('The fallback must differ from the primary GPU choice.');
  }
  if (!within(s.gpu_count, GPU_LIMITS.gpuCount)) errors.push('GPU count must be between 1 and 4.');
  if (!within(s.execution_timeout_seconds, GPU_LIMITS.timeout)) errors.push('The cell time limit must be between 10 and 600 seconds.');
  if (!within(s.idle_minutes, GPU_LIMITS.idle)) errors.push('Idle shutdown must be between 1 and 10 minutes.');
  if (!within(s.container_disk_gb, GPU_LIMITS.disk)) errors.push('Container disk must be between 15 and 50 GB.');
  const image = s.image_name.trim();
  if (!image) errors.push('Add a base image.');
  else if (!IMAGE.test(image) || image.length > 200) errors.push('The base image name contains characters that are not allowed.');
  const packages = parsePipPackages(s.pip_packages);
  if (packages.length > GPU_LIMITS.packages) errors.push(`List at most ${GPU_LIMITS.packages} extra packages.`);
  const bad = packages.filter((p) => !PACKAGE.test(p) || p.length > 100);
  if (bad.length) errors.push(`These package names are not valid: ${bad.slice(0, 5).join(', ')}.`);
  return errors;
}

/** Splits settings across the existing configured_environments columns. */
export function serverlessGpuToColumns(s: ServerlessGpuSettings) {
  const fallback = s.fallback ? splitChoice(s.fallback) : null;
  return {
    max_execution_timeout_seconds: s.execution_timeout_seconds,
    idle_shutdown_minutes: s.idle_minutes,
    resource_specs: { serverless_gpu: { selection: s.mode, primary: s.primary, fallback_selection: fallback?.kind ?? null, fallback: fallback?.id ?? null, gpu_count: s.gpu_count, container_disk_gb: s.container_disk_gb } },
    config: { serverless_gpu: { image_name: s.image_name.trim(), pip_packages: parsePipPackages(s.pip_packages) } },
  };
}

type Row = { max_execution_timeout_seconds?: number | null; idle_shutdown_minutes?: number | null; resource_specs?: unknown; config?: unknown };
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/** Reads saved settings; an environment saved before these settings existed gets the defaults. */
export function serverlessGpuFromColumns(row: Row | null | undefined): ServerlessGpuSettings {
  const d = defaultServerlessGpuSettings();
  const r = obj(obj(row?.resource_specs).serverless_gpu);
  const c = obj(obj(row?.config).serverless_gpu);
  const timeout = row?.max_execution_timeout_seconds;
  const idle = row?.idle_shutdown_minutes;
  const base = { ...d, execution_timeout_seconds: typeof timeout === 'number' && within(timeout, GPU_LIMITS.timeout) ? timeout : d.execution_timeout_seconds, idle_minutes: typeof idle === 'number' && within(idle, GPU_LIMITS.idle) ? idle : d.idle_minutes };
  if (!Object.keys(r).length) return base;
  const mode: GpuChoiceKind = r.selection === 'model' ? 'model' : 'pool';
  const fallbackKind = r.fallback_selection === 'model' || r.fallback_selection === 'pool' ? r.fallback_selection : null;
  return {
    ...base,
    mode,
    primary: typeof r.primary === 'string' ? r.primary : '',
    fallback: fallbackKind && typeof r.fallback === 'string' && r.fallback ? gpuChoiceKey(fallbackKind, r.fallback) : '',
    gpu_count: typeof r.gpu_count === 'number' ? r.gpu_count : d.gpu_count,
    container_disk_gb: typeof r.container_disk_gb === 'number' ? r.container_disk_gb : d.container_disk_gb,
    image_name: typeof c.image_name === 'string' && c.image_name ? c.image_name : d.image_name,
    pip_packages: Array.isArray(c.pip_packages) ? c.pip_packages.map(String).join('\n') : '',
  };
}
