import { Plus, Trash2 } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';
import { RUNPOD_GPU_TYPES, RUNPOD_PRESETS, RUNPOD_VOLUME_PRESETS_GB, defaultRunPodSettings, type RunPodSettings } from '@/lib/runpodConfig';

const NONE = '__none__';
export default function RunPodSettingsFields({ value, onChange }: { value: RunPodSettings; onChange: (v: RunPodSettings) => void }) {
  const set = <K extends keyof RunPodSettings>(k: K, v: RunPodSettings[K]) => onChange({ ...value, [k]: v });
  const num = (k: 'gpu_count' | 'container_disk_gb' | 'volume_gb' | 'idle_pause_minutes', label: string) =>
    <div className="space-y-2"><Label htmlFor={`runpod-${k}`}>{label}</Label><Input id={`runpod-${k}`} type="number" value={Number.isNaN(value[k]) ? '' : value[k]} onChange={e => set(k, e.target.value === '' ? NaN : Number(e.target.value))} /></div>;
  return <fieldset className="space-y-5 border rounded-lg p-4">
    <legend className="px-1 font-semibold">RunPod settings</legend>
    <div className="space-y-2"><Label>Start from a preset</Label>
      <Select value="" onValueChange={id => { const p = RUNPOD_PRESETS.find(p => p.id === id); if (p) onChange({ ...p.settings(), git_repo_url: value.git_repo_url }); }}>
        <SelectTrigger aria-label="Start from a preset"><SelectValue placeholder="Choose a stack preset" /></SelectTrigger>
        <SelectContent>{RUNPOD_PRESETS.map(p => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}</SelectContent>
      </Select></div>

    <h3 className="text-sm font-semibold">Hardware</h3>
    <div className="grid sm:grid-cols-2 gap-4">
      <div className="space-y-2"><Label>Compute</Label>
        <Select value={value.compute} onValueChange={v => onChange({ ...defaultRunPodSettings(v as 'GPU' | 'CPU'), image_name: value.image_name, dockerfile: value.dockerfile, setup_commands: value.setup_commands, git_repo_url: value.git_repo_url })}>
          <SelectTrigger aria-label="Compute"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="GPU">GPU</SelectItem><SelectItem value="CPU">CPU only</SelectItem></SelectContent>
        </Select></div>
      <div className="space-y-2"><Label>Cloud</Label>
        <Select value={value.cloud_type} onValueChange={v => set('cloud_type', v as RunPodSettings['cloud_type'])}>
          <SelectTrigger aria-label="Cloud"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="COMMUNITY">Community cloud</SelectItem><SelectItem value="SECURE">Secure cloud</SelectItem></SelectContent>
        </Select></div>
      {value.compute === 'GPU' ? <>
        <div className="space-y-2"><Label>Primary GPU</Label>
          <Select value={value.gpu_type || undefined} onValueChange={v => set('gpu_type', v)}>
            <SelectTrigger aria-label="Primary GPU"><SelectValue placeholder="Choose a GPU" /></SelectTrigger>
            <SelectContent>{RUNPOD_GPU_TYPES.map(g => <SelectItem key={g} value={g}>{g}</SelectItem>)}</SelectContent>
          </Select></div>
        <div className="space-y-2"><Label>Fallback GPU</Label>
          <Select value={value.fallback_gpu_type || NONE} onValueChange={v => set('fallback_gpu_type', v === NONE ? '' : v)}>
            <SelectTrigger aria-label="Fallback GPU"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value={NONE}>No fallback</SelectItem>{RUNPOD_GPU_TYPES.filter(g => g !== value.gpu_type).map(g => <SelectItem key={g} value={g}>{g}</SelectItem>)}</SelectContent>
          </Select></div>
        {num('gpu_count', 'GPU count')}
      </> : <div className="space-y-2 sm:col-span-2"><Label htmlFor="runpod-cpu">CPU instance types, in order of preference (comma separated)</Label>
        <Input id="runpod-cpu" value={value.cpu_instance_ids.join(', ')} onChange={e => set('cpu_instance_ids', e.target.value.split(',').map(s => s.trim()).filter(Boolean))} /></div>}
    </div>

    <h3 className="text-sm font-semibold">Image and startup</h3>
    <div className="space-y-2"><Label htmlFor="runpod-image">Base image</Label><Input id="runpod-image" value={value.image_name} onChange={e => set('image_name', e.target.value)} placeholder="runpod/pytorch:2.4.0-py3.11-cuda12.4.1-devel-ubuntu22.04" /></div>
    <div className="space-y-2"><Label htmlFor="runpod-dockerfile">Dockerfile (optional, instead of a base image)</Label><Textarea id="runpod-dockerfile" className="font-mono text-xs" rows={3} value={value.dockerfile} onChange={e => set('dockerfile', e.target.value)} /></div>
    <div className="space-y-2"><Label htmlFor="runpod-setup">Startup commands</Label><Textarea id="runpod-setup" className="font-mono text-xs" rows={3} value={value.setup_commands} onChange={e => set('setup_commands', e.target.value)} /></div>
    <div className="space-y-2"><Label>Exposed ports</Label>
      {value.ports.map((p, i) => <div key={i} className="flex gap-2">
        <Input aria-label={`Port ${i + 1}`} type="number" className="w-28" value={Number.isNaN(p.port) ? '' : p.port} onChange={e => set('ports', value.ports.map((x, j) => j === i ? { ...x, port: e.target.value === '' ? NaN : Number(e.target.value) } : x))} />
        <Input aria-label={`Port ${i + 1} label`} value={p.label} placeholder="Label" onChange={e => set('ports', value.ports.map((x, j) => j === i ? { ...x, label: e.target.value } : x))} />
        <Button type="button" variant="ghost" size="icon" aria-label={`Remove port ${i + 1}`} onClick={() => set('ports', value.ports.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4 text-destructive" /></Button>
      </div>)}
      <Button type="button" variant="outline" size="sm" onClick={() => set('ports', [...value.ports, { port: NaN, label: '' }])}><Plus className="mr-2 h-4 w-4" />Add port</Button>
    </div>

    <h3 className="text-sm font-semibold">Storage and idle pause</h3>
    <div className="grid sm:grid-cols-3 gap-4">
      {num('container_disk_gb', 'Container disk (GB)')}
      <div className="space-y-2">{num('volume_gb', 'Workspace volume (GB)')}<div className="flex gap-1">{RUNPOD_VOLUME_PRESETS_GB.map(g => <Button key={g} type="button" size="sm" variant={value.volume_gb === g ? 'default' : 'outline'} onClick={() => set('volume_gb', g)}>{g}</Button>)}</div></div>
      {num('idle_pause_minutes', 'Auto-pause after idle (minutes)')}
    </div>

    <h3 className="text-sm font-semibold">Git repository</h3>
    <div className="space-y-2"><Label htmlFor="runpod-repo">Starter repository URL (optional)</Label><Input id="runpod-repo" type="url" value={value.git_repo_url} onChange={e => set('git_repo_url', e.target.value)} placeholder="https://github.com/org/starter.git" /></div>
  </fieldset>;
}
