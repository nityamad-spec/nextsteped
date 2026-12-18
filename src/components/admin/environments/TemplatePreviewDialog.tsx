import { useState } from 'react';
import { Play, RotateCcw, Square, Terminal, SlidersHorizontal, Braces, Server, Maximize2, Minimize2 } from 'lucide-react';
import type { Tables } from '@/integrations/supabase/types';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import PythonNotebookPreview, { type NotebookVariant } from './PythonNotebookPreview';

type Template = Tables<'global_environment_templates'>;
type PreviewStatus = 'standby' | 'running' | 'stopped';

export default function TemplatePreviewDialog({ template, onClose }: { template: Template; onClose: () => void }) {
  const [status, setStatus] = useState<PreviewStatus>('standby');
  const [fullscreen, setFullscreen] = useState(false);
  const [logs, setLogs] = useState<string[]>([]);
  const notebookVariant: NotebookVariant | null = template.slug === 'python-notebook' ? 'python' : template.slug === 'serverless-gpu' ? 'gpu' : null;
  const isNotebook = notebookVariant !== null;
  const config = template.integration_config;
  const provider = config && typeof config === 'object' && !Array.isArray(config) && typeof config.provider === 'string'
    ? config.provider : 'Not configured';
  const start = () => {
    setStatus('running');
    setLogs(['[Simulation] Template selected: ' + template.title, '[Simulation] Basic configuration loaded locally.', '[Simulation] Workspace placeholder opened. No environment was provisioned.']);
  };
  const restart = () => {
    setStatus('running');
    setLogs(previous => [...previous, '[Simulation] Workspace restarted locally.']);
  };
  const stop = () => {
    setStatus('stopped');
    setLogs(previous => [...previous, '[Simulation] Workspace stopped. No provider resources were affected.']);
  };
  const specs = [
    ['Template', template.title], ['Category', template.category], ['Provider', provider],
    ['Template availability', template.is_active ? 'Active' : 'Inactive'],
    ['Image / Dockerfile', 'Configured per environment'], ['CPU / GPU / memory', 'Configured per environment'],
    ['Ports / endpoints', 'Configured per environment'], ['Storage / idle shutdown', 'Configured per environment'],
    ['Startup commands', 'Configured per environment'],
  ];

  const fullscreenPad = fullscreen ? 'md:px-[7%]' : '';

  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent className={fullscreen ? 'flex h-[100dvh] w-screen max-w-none max-h-none flex-col overflow-y-auto rounded-none p-4 sm:rounded-none sm:p-6' : 'max-w-4xl max-h-[90dvh] overflow-y-auto p-4 sm:p-6'}>
      <DialogHeader className={`relative pr-16 text-left ${fullscreenPad}`}>
        <Button type="button" variant="ghost" size="icon" className="absolute right-6 -top-1 h-8 w-8" aria-label={fullscreen ? 'Exit fullscreen' : 'Enter fullscreen'} title={fullscreen ? 'Exit fullscreen' : 'Enter fullscreen'} onClick={() => setFullscreen(v => !v)}>{fullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}</Button>
        <DialogTitle className="flex items-center gap-2 min-w-0"><Server className="h-5 w-5 shrink-0 text-primary" /><span className="break-words min-w-0">{template.title} — Preview</span></DialogTitle>
        <DialogDescription className="sr-only">{template.title} environment preview</DialogDescription>
      </DialogHeader>
      {isNotebook ? (fullscreen ? <div className={`w-full ${fullscreenPad}`}><PythonNotebookPreview variant={notebookVariant} /></div> : <PythonNotebookPreview variant={notebookVariant} />) : <>
      <div className="flex flex-wrap items-center gap-2 border-b pb-4">
        <Badge variant="outline" className="capitalize">{template.category}</Badge>
        <Badge variant="secondary" className="break-all">{provider}</Badge>
        <Badge variant="outline" role="status" data-preview-status={status}>Simulation · {status === 'running' ? 'Running' : status === 'stopped' ? 'Stopped' : 'Standby'}</Badge>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" onClick={start} disabled={status === 'running'}><Play className="mr-2 h-4 w-4" />Start preview</Button>
        <Button size="sm" variant="outline" onClick={restart} disabled={status !== 'running'}><RotateCcw className="mr-2 h-4 w-4" />Restart</Button>
        <Button size="sm" variant="outline" onClick={stop} disabled={status !== 'running'}><Square className="mr-2 h-4 w-4" />Stop</Button>
      </div>
      <Tabs defaultValue="terminal" className="min-w-0">
        <TabsList className="grid h-auto w-full grid-cols-3">
          <TabsTrigger value="terminal" className="min-w-0 whitespace-normal px-2"><Terminal className="mr-1 h-4 w-4 shrink-0" />Terminal</TabsTrigger>
          <TabsTrigger value="specs" className="min-w-0 whitespace-normal px-2"><SlidersHorizontal className="mr-1 h-4 w-4 shrink-0" />Specs</TabsTrigger>
          <TabsTrigger value="config" className="min-w-0 whitespace-normal px-2"><Braces className="mr-1 h-4 w-4 shrink-0" />Configuration</TabsTrigger>
        </TabsList>
        <TabsContent value="terminal" className="space-y-4">
          <div className="rounded-md border bg-foreground text-background">
            <div className="border-b border-background/20 px-4 py-2 text-xs font-medium">CONSOLE · SIMULATED</div>
            <pre role="log" aria-label="Simulated console" className="h-52 overflow-y-auto whitespace-pre-wrap break-words p-4 font-mono text-xs leading-6">{logs.length ? logs.join('\n') : 'No preview session started.'}</pre>
          </div>
          <div className="space-y-2"><Label htmlFor="preview-scratchpad">Scratchpad (local only)</Label><Textarea id="preview-scratchpad" className="min-h-24 font-mono text-sm" placeholder="Code or commands — execution unavailable" disabled={status !== 'running'} /></div>
        </TabsContent>
        <TabsContent value="specs">
          <dl className="divide-y border-y">{specs.map(([label, value]) => <div key={label} className="grid gap-1 py-3 sm:grid-cols-2 sm:gap-4"><dt className="text-sm text-muted-foreground">{label}</dt><dd className="break-words text-sm font-medium capitalize">{value}</dd></div>)}</dl>
          {template.description && <p className="mt-4 whitespace-pre-wrap break-words text-sm text-muted-foreground">{template.description}</p>}
        </TabsContent>
        <TabsContent value="config"><pre className="h-72 overflow-auto whitespace-pre-wrap break-all rounded-md border bg-muted p-4 font-mono text-xs leading-6">{JSON.stringify(config ?? {}, null, 2)}</pre></TabsContent>
      </Tabs>
      </>}
      <footer className="mt-auto flex justify-end border-t pt-4"><Button variant="outline" onClick={onClose}>Close preview</Button></footer>
    </DialogContent>
  </Dialog>;
}