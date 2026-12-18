import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem, SelectGroup, SelectLabel } from '@/components/ui/select';
import { DEFAULT_GPU_IMAGE, GPU_IDLE_PRESETS_MINUTES, GPU_MODELS, GPU_POOLS, GPU_TIMEOUT_PRESETS_SECONDS, gpuChoiceKey, gpuOptions, type GpuChoiceKind, type GpuOption, type ServerlessGpuSettings } from '@/lib/serverlessGpuConfig';

const NONE = '__none__';
const withCurrent = (presets: number[], current: number) => (Number.isFinite(current) && !presets.includes(current) ? [...presets, current].sort((a, b) => a - b) : presets);
const name = (o: GpuOption) => `${o.label} (${o.detail})`;

export default function ServerlessGpuSettingsFields({ value, onChange }: { value: ServerlessGpuSettings; onChange: (v: ServerlessGpuSettings) => void }) {
  const set = <K extends keyof ServerlessGpuSettings>(k: K, v: ServerlessGpuSettings[K]) => onChange({ ...value, [k]: v });
  const primaryKey = gpuChoiceKey(value.mode, value.primary);
  const setMode = (mode: GpuChoiceKind) => {
    if (mode === value.mode) return;
    const primary = gpuOptions(mode)[0].id;
    onChange({ ...value, mode, primary, fallback: value.fallback === gpuChoiceKey(mode, primary) ? '' : value.fallback });
  };
  const setPrimary = (primary: string) => onChange({ ...value, primary, fallback: value.fallback === gpuChoiceKey(value.mode, primary) ? '' : value.fallback });
  const fallbackItems = (kind: GpuChoiceKind) => gpuOptions(kind).filter(o => gpuChoiceKey(kind, o.id) !== primaryKey).map(o => <SelectItem key={o.id} value={gpuChoiceKey(kind, o.id)}>{name(o)}</SelectItem>);
  const num = (k: 'gpu_count' | 'container_disk_gb', label: string, min: number, max: number) =>
    <div className="space-y-2"><Label htmlFor={`gpu-${k}`}>{label}</Label><Input id={`gpu-${k}`} type="number" min={min} max={max} value={Number.isNaN(value[k]) ? '' : value[k]} onChange={e => set(k, e.target.value === '' ? NaN : Number(e.target.value))} /></div>;

  return <fieldset className="space-y-5 border rounded-lg p-4">
    <legend className="px-1 font-semibold">Serverless GPU settings</legend>
    <p className="text-xs text-muted-foreground">Saved with this environment. Saving does not start a GPU or change the Runpod account; the template preview keeps running on the 16 GB pool.</p>

    <h3 className="text-sm font-semibold">GPU selection</h3>
    <div className="grid sm:grid-cols-2 gap-4">
      <div className="space-y-2"><Label>Choose GPU by</Label>
        <Select value={value.mode} onValueChange={v => setMode(v as GpuChoiceKind)}>
          <SelectTrigger aria-label="Choose GPU by"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="pool">Memory pool (any available card)</SelectItem><SelectItem value="model">Specific GPU model</SelectItem></SelectContent>
        </Select></div>
      <div className="space-y-2"><Label>{value.mode === 'pool' ? 'Primary pool' : 'Primary GPU model'}</Label>
        {/* Remounts per mode: the list and the value change together, and the open list would otherwise keep the old label. */}
        <Select key={value.mode} value={gpuOptions(value.mode).some(o => o.id === value.primary) ? value.primary : undefined} onValueChange={setPrimary}>
          <SelectTrigger aria-label="Primary GPU choice"><SelectValue placeholder={value.mode === 'pool' ? 'Choose a pool' : 'Choose a GPU'} /></SelectTrigger>
          <SelectContent>{gpuOptions(value.mode).map(o => <SelectItem key={o.id} value={o.id}>{name(o)}</SelectItem>)}</SelectContent>
        </Select></div>
      <div className="space-y-2"><Label>Fallback when the primary is busy</Label>
        <Select value={value.fallback || NONE} onValueChange={v => set('fallback', v === NONE ? '' : v)}>
          <SelectTrigger aria-label="Fallback GPU choice"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={NONE}>No fallback</SelectItem>
            <SelectGroup><SelectLabel>Memory pools</SelectLabel>{fallbackItems('pool')}</SelectGroup>
            <SelectGroup><SelectLabel>Specific models</SelectLabel>{fallbackItems('model')}</SelectGroup>
          </SelectContent>
        </Select></div>
      {num('gpu_count', 'GPUs per worker (1–4)', 1, 4)}
    </div>

    <h3 className="text-sm font-semibold">Time and resource limits</h3>
    <div className="grid sm:grid-cols-3 gap-4">
      <div className="space-y-2"><Label>Cell time limit</Label>
        <Select value={String(value.execution_timeout_seconds)} onValueChange={v => set('execution_timeout_seconds', Number(v))}>
          <SelectTrigger aria-label="Cell time limit"><SelectValue /></SelectTrigger>
          <SelectContent>{withCurrent(GPU_TIMEOUT_PRESETS_SECONDS, value.execution_timeout_seconds).map(s => <SelectItem key={s} value={String(s)}>{s} seconds</SelectItem>)}</SelectContent>
        </Select></div>
      <div className="space-y-2"><Label>Shut down when idle for</Label>
        <Select value={String(value.idle_minutes)} onValueChange={v => set('idle_minutes', Number(v))}>
          <SelectTrigger aria-label="Shut down when idle for"><SelectValue /></SelectTrigger>
          <SelectContent>{withCurrent(GPU_IDLE_PRESETS_MINUTES, value.idle_minutes).map(m => <SelectItem key={m} value={String(m)}>{m === 1 ? '1 minute' : `${m} minutes`}</SelectItem>)}</SelectContent>
        </Select></div>
      {num('container_disk_gb', 'Container disk (GB, 15–50)', 15, 50)}
    </div>

    <h3 className="text-sm font-semibold">Runtime</h3>
    <div className="space-y-2"><Label htmlFor="gpu-image">Base image</Label><Input id="gpu-image" className="font-mono text-xs" value={value.image_name} placeholder={DEFAULT_GPU_IMAGE} onChange={e => set('image_name', e.target.value)} /></div>
    <div className="space-y-2"><Label htmlFor="gpu-packages">Extra Python packages (optional)</Label>
      <Textarea id="gpu-packages" className="font-mono text-xs" rows={3} value={value.pip_packages} placeholder={'torchvision\nscikit-learn\nhuggingface_hub'} onChange={e => set('pip_packages', e.target.value)} />
      <p className="text-xs text-muted-foreground">One per line, or separated by spaces or commas. Version pins such as transformers==4.44.2 are allowed.</p></div>
  </fieldset>;
}
