/** RunPod settings for one configured external environment. Configuration only; nothing here provisions compute. */
export type RunPodCompute = 'GPU' | 'CPU';
export type RunPodCloud = 'COMMUNITY' | 'SECURE';
export interface RunPodPort { port: number; label: string }
export interface RunPodSettings {
  compute: RunPodCompute;
  cloud_type: RunPodCloud;
  gpu_type: string;
  fallback_gpu_type: string;
  gpu_count: number;
  cpu_instance_ids: string[];
  image_name: string;
  dockerfile: string;
  setup_commands: string;
  ports: RunPodPort[];
  container_disk_gb: number;
  volume_gb: number;
  idle_pause_minutes: number;
  git_repo_url: string;
}
export const RUNPOD_PROVIDER = 'runpod';
export const RUNPOD_SECRET_REF = 'RUNPOD_API_KEY';
export const RUNPOD_GPU_TYPES = ['NVIDIA RTX A5000', 'NVIDIA GeForce RTX 3090', 'NVIDIA RTX A4000', 'NVIDIA RTX A6000', 'NVIDIA GeForce RTX 4090', 'NVIDIA L4', 'NVIDIA A40', 'NVIDIA A100 80GB PCIe'];
export const RUNPOD_CPU_INSTANCES = ['cpu3c-4-8', 'cpu3g-4-16', 'cpu5c-4-8'];
export const RUNPOD_VOLUME_PRESETS_GB = [20, 50, 100];
const GPU_IMAGE = 'runpod/pytorch:2.4.0-py3.11-cuda12.4.1-devel-ubuntu22.04';

export function defaultRunPodSettings(compute: RunPodCompute = 'GPU'): RunPodSettings {
  return compute === 'GPU'
    ? { compute, cloud_type: 'COMMUNITY', gpu_type: RUNPOD_GPU_TYPES[0], fallback_gpu_type: RUNPOD_GPU_TYPES[1], gpu_count: 1, cpu_instance_ids: [], image_name: GPU_IMAGE, dockerfile: '', setup_commands: '', ports: [{ port: 8080, label: 'Code editor' }, { port: 8000, label: 'API preview' }], container_disk_gb: 20, volume_gb: 50, idle_pause_minutes: 10, git_repo_url: '' }
    : { compute, cloud_type: 'SECURE', gpu_type: '', fallback_gpu_type: '', gpu_count: 0, cpu_instance_ids: [...RUNPOD_CPU_INSTANCES], image_name: 'ubuntu:22.04', dockerfile: '', setup_commands: '', ports: [{ port: 8080, label: 'Code editor' }, { port: 3000, label: 'Node preview' }, { port: 5173, label: 'Vite preview' }, { port: 8000, label: 'API preview' }], container_disk_gb: 20, volume_gb: 0, idle_pause_minutes: 10, git_repo_url: '' };
}

/** Stack presets from the reference integration; each fills the form fields. */
export const RUNPOD_PRESETS: { id: string; name: string; settings: () => RunPodSettings }[] = [
  { id: 'fullstack', name: 'Full Stack Web (CPU)', settings: () => ({ ...defaultRunPodSettings('CPU'), setup_commands: 'apt-get install -y python3 python3-pip nodejs npm\npip install fastapi "uvicorn[standard]" pydantic' }) },
  { id: 'ml-gpu', name: 'ML with GPU', settings: () => ({ ...defaultRunPodSettings('GPU'), setup_commands: 'pip install "transformers>=4.44.0,<4.45.0" datasets accelerate scikit-learn fastapi uvicorn' }) },
  { id: 'fullstack-ai', name: 'Full Stack + AI (GPU)', settings: () => ({ ...defaultRunPodSettings('GPU'), ports: [{ port: 8080, label: 'Code editor' }, { port: 3000, label: 'Node preview' }, { port: 5173, label: 'Vite preview' }, { port: 8000, label: 'API preview' }], setup_commands: 'curl -fsSL https://deb.nodesource.com/setup_20.x | bash - && apt-get install -y nodejs\npip install "transformers>=4.44.0,<4.45.0" fastapi uvicorn chromadb' }) },
];

export function isRunPodTemplate(integrationConfig: unknown): boolean {
  return !!integrationConfig && typeof integrationConfig === 'object' && !Array.isArray(integrationConfig) && (integrationConfig as Record<string, unknown>).provider === RUNPOD_PROVIDER;
}

/** Returns a list of problems; empty when the settings can be saved. Mirrors the database check. */
export function validateRunPodSettings(s: RunPodSettings): string[] {
  const errors: string[] = [];
  if (s.compute === 'GPU') {
    if (!s.gpu_type.trim()) errors.push('Choose a GPU type.');
    if (s.fallback_gpu_type && s.fallback_gpu_type === s.gpu_type) errors.push('The fallback GPU must differ from the primary GPU.');
    if (!Number.isInteger(s.gpu_count) || s.gpu_count < 1 || s.gpu_count > 8) errors.push('GPU count must be between 1 and 8.');
  } else if (!s.cpu_instance_ids.length) errors.push('Add at least one CPU instance type.');
  if (!s.image_name.trim() && !s.dockerfile.trim()) errors.push('Add a base image or a Dockerfile.');
  if (!s.ports.length) errors.push('Add at least one exposed port.');
  const seen = new Set<number>();
  for (const p of s.ports) {
    if (!Number.isInteger(p.port) || p.port < 1 || p.port > 65535) errors.push(`Port ${p.port} must be between 1 and 65535.`);
    else if (seen.has(p.port)) errors.push(`Port ${p.port} is listed twice.`);
    seen.add(p.port);
  }
  if (!Number.isInteger(s.container_disk_gb) || s.container_disk_gb < 1 || s.container_disk_gb > 2000) errors.push('Container disk must be between 1 and 2000 GB.');
  if (!Number.isInteger(s.volume_gb) || s.volume_gb < 0 || s.volume_gb > 2000) errors.push('Workspace volume must be between 0 and 2000 GB.');
  if (s.compute === 'GPU' && s.volume_gb < 1) errors.push('GPU environments need a workspace volume.');
  if (!Number.isInteger(s.idle_pause_minutes) || s.idle_pause_minutes < 1 || s.idle_pause_minutes > 1440) errors.push('Auto-pause must be between 1 and 1440 minutes.');
  if (s.git_repo_url.trim()) {
    let url: URL | null = null;
    try { url = new URL(s.git_repo_url.trim()); } catch { /* invalid */ }
    if (!url || url.protocol !== 'https:' || url.username || url.password) errors.push('The Git repository must be an https URL without credentials.');
  }
  return errors;
}

/** Splits settings across the existing configured_environments columns. */
export function runPodToColumns(s: RunPodSettings) {
  return {
    dockerfile_content: s.dockerfile.trim() || null,
    container_port: s.ports[0]?.port ?? null,
    idle_shutdown_minutes: s.idle_pause_minutes,
    resource_specs: { runpod: { compute: s.compute, cloud_type: s.cloud_type, gpu_type: s.compute === 'GPU' ? s.gpu_type : null, fallback_gpu_type: s.compute === 'GPU' ? s.fallback_gpu_type || null : null, gpu_count: s.compute === 'GPU' ? s.gpu_count : 0, cpu_instance_ids: s.compute === 'CPU' ? s.cpu_instance_ids : [], container_disk_gb: s.container_disk_gb, volume_gb: s.volume_gb, volume_mount_path: '/workspace', ports: s.ports } },
    config: { runpod: { image_name: s.image_name.trim() || null, setup_commands: s.setup_commands || null, git_repo_url: s.git_repo_url.trim() || null } },
  };
}

type Row = { dockerfile_content?: string | null; idle_shutdown_minutes?: number | null; resource_specs?: unknown; config?: unknown };
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

export function runPodFromColumns(row: Row | null | undefined): RunPodSettings {
  const r = obj(obj(row?.resource_specs).runpod);
  const c = obj(obj(row?.config).runpod);
  if (!Object.keys(r).length) return defaultRunPodSettings('GPU');
  const compute: RunPodCompute = r.compute === 'CPU' ? 'CPU' : 'GPU';
  const d = defaultRunPodSettings(compute);
  return {
    compute,
    cloud_type: r.cloud_type === 'SECURE' ? 'SECURE' : r.cloud_type === 'COMMUNITY' ? 'COMMUNITY' : d.cloud_type,
    gpu_type: typeof r.gpu_type === 'string' ? r.gpu_type : '',
    fallback_gpu_type: typeof r.fallback_gpu_type === 'string' ? r.fallback_gpu_type : '',
    gpu_count: typeof r.gpu_count === 'number' ? r.gpu_count : d.gpu_count,
    cpu_instance_ids: Array.isArray(r.cpu_instance_ids) ? r.cpu_instance_ids.map(String) : [],
    image_name: typeof c.image_name === 'string' ? c.image_name : '',
    dockerfile: row?.dockerfile_content ?? '',
    setup_commands: typeof c.setup_commands === 'string' ? c.setup_commands : '',
    ports: Array.isArray(r.ports) ? r.ports.map((p) => ({ port: Number(obj(p).port), label: String(obj(p).label ?? '') })) : d.ports,
    container_disk_gb: typeof r.container_disk_gb === 'number' ? r.container_disk_gb : d.container_disk_gb,
    volume_gb: typeof r.volume_gb === 'number' ? r.volume_gb : d.volume_gb,
    idle_pause_minutes: row?.idle_shutdown_minutes ?? d.idle_pause_minutes,
    git_repo_url: typeof c.git_repo_url === 'string' ? c.git_repo_url : '',
  };
}
