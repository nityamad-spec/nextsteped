import { useRef, useState } from 'react';
import { ArrowDown, ArrowUp, BookOpen, Braces, Loader2, Play, Plus, RotateCcw, Square, Trash2, Type } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import MonacoCodeEditor from '@/components/code/MonacoCodeEditor';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useNotebookRuntime, type NotebookResult } from '@/hooks/useNotebookRuntime';
import type { Tables } from '@/integrations/supabase/types';
import NotebookMarkdownCell from './NotebookMarkdownCell';

type Cell = { id: number; kind: 'code' | 'markdown'; code: string; count?: number; output?: NotebookResult; running?: boolean };
const demos = [
  '# Hello, Python\nprint("Hello from your browser!")\n2 ** 10',
  '# Variables persist between cells\nscores = [72, 85, 91, 68, 94]\nprint(f"Average score: {sum(scores) / len(scores):.1f}")',
  '# Reuse the scores from the cell above\nimport statistics\nprint(f"Median: {statistics.median(scores)}")\nprint("Above 80:", [score for score in scores if score > 80])',
];

export default function PythonNotebookPreview({ template }: { template: Tables<'global_environment_templates'> }) {
  const runtime = useNotebookRuntime();
  const [cells, setCells] = useState<Cell[]>(() => demos.map((code, id) => ({ id, kind: 'code', code })));
  const [batch, setBatch] = useState(false);
  const nextId = useRef(3);
  const count = useRef(0);
  const epoch = useRef(0);
  const busy = runtime.status === 'running' || runtime.status === 'packages' || batch;
  const ready = runtime.status === 'ready' && !batch;
  const update = (id: number, patch: Partial<Cell>) => setCells(previous => previous.map(cell => cell.id === id ? { ...cell, ...patch } : cell));
  const runCell = async (cell: Cell) => {
    if (cell.kind !== 'code') return true;
    const execution = ++count.current;
    update(cell.id, { running: true, count: execution, output: undefined });
    try {
      const output = await runtime.execute(cell.code);
      update(cell.id, { output, running: false });
      return !output.error;
    } catch (error) {
      update(cell.id, { running: false, output: { stdout: '', stderr: '', result: '', error: error instanceof Error ? error.message : String(error) } });
      return false;
    }
  };
  const runAll = async () => {
    const currentEpoch = epoch.current;
    setBatch(true);
    for (const cell of cells) {
      if (cell.kind !== 'code') continue;
      if (currentEpoch !== epoch.current || !(await runCell(cell))) break;
    }
    setBatch(false);
  };
  const reset = () => {
    epoch.current++;
    count.current = 0;
    setCells(previous => previous.map(({ id, kind, code }) => ({ id, kind, code })));
    runtime.start();
  };
  const move = (index: number, offset: number) => setCells(previous => {
    const ordered = [...previous];
    const target = index + offset;
    if (target < 0 || target >= ordered.length) return previous;
    [ordered[index], ordered[target]] = [ordered[target], ordered[index]];
    return ordered;
  });
  const iconControl = (label: string, icon: React.ReactNode, action: () => void, disabled = false) => <Tooltip><TooltipTrigger asChild><Button size="icon" variant="ghost" className="h-8 w-8 shrink-0" aria-label={label} onClick={action} disabled={disabled}>{icon}</Button></TooltipTrigger><TooltipContent>{label}</TooltipContent></Tooltip>;

  return <div className="min-w-0 space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3">
      <div className="flex flex-wrap items-center gap-2"><Badge variant="secondary">Python · WebAssembly</Badge><Badge variant="outline" role="status">{(runtime.status === 'loading' || runtime.status === 'packages') && <Loader2 className="mr-1 h-3 w-3 animate-spin motion-reduce:animate-none" />}{runtime.status === 'loading' ? 'Loading Python…' : runtime.status === 'packages' ? 'Loading packages…' : runtime.status === 'ready' ? 'Python ready' : runtime.status === 'running' ? 'Executing' : runtime.status === 'stopped' ? 'Stopped' : 'Runtime unavailable'}</Badge></div>
      <div className="flex items-center gap-1">
        <Button size="sm" onClick={() => void runAll()} disabled={!ready}><Play className="mr-2 h-4 w-4" />Run all</Button>
        {iconControl('Restart Python', <RotateCcw className="h-4 w-4" />, reset, busy || runtime.status === 'loading')}
        {iconControl('Stop Python', <Square className="h-4 w-4" />, () => { epoch.current++; runtime.stop(); }, runtime.status === 'stopped' || runtime.status === 'error')}
      </div>
    </div>
    {runtime.error && <div role="alert" className="break-words rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{runtime.error}<Button variant="outline" size="sm" className="mt-2 block" onClick={reset} disabled={busy}>Retry Python</Button></div>}
    <Tabs defaultValue="notebook">
      <TabsList className="grid w-full grid-cols-2"><TabsTrigger value="notebook"><BookOpen className="mr-2 h-4 w-4" />Notebook</TabsTrigger><TabsTrigger value="config"><Braces className="mr-2 h-4 w-4" />Raw configuration</TabsTrigger></TabsList>
      <TabsContent value="notebook" className="space-y-4 pt-2">
        {cells.map((cell, index) => <section key={cell.id} className="min-w-0 overflow-hidden rounded-md border bg-background" aria-label={`Cell ${index + 1}`}>
          <div className="flex items-center justify-between gap-2 border-b bg-muted/50 px-3 py-2">
            <div className="flex min-w-0 items-center gap-2">{cell.kind === 'code' ? <span className="font-mono text-xs text-muted-foreground">[{cell.running ? '*' : cell.count ?? ' '}]</span> : <Type className="h-4 w-4 shrink-0 text-muted-foreground" />}<span className="text-sm font-medium">{cell.kind === 'markdown' ? 'Text' : 'Cell'} {index + 1}</span></div>
            <div className="flex items-center gap-0.5">
              {iconControl(`Move cell ${index + 1} up`, <ArrowUp className="h-4 w-4" />, () => move(index, -1), busy || index === 0)}
              {iconControl(`Move cell ${index + 1} down`, <ArrowDown className="h-4 w-4" />, () => move(index, 1), busy || index === cells.length - 1)}
              {iconControl(`Delete cell ${index + 1}`, <Trash2 className="h-4 w-4" />, () => setCells(previous => previous.filter(item => item.id !== cell.id)), busy || cells.length === 1)}
              {cell.kind === 'code' && iconControl(`Run cell ${index + 1}`, cell.running ? <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" /> : <Play className="h-4 w-4 text-primary" />, () => void runCell(cell), !ready || !cell.code.trim())}
            </div>
          </div>
          {cell.kind === 'markdown' ? <NotebookMarkdownCell value={cell.code} onChange={code => update(cell.id, { code })} index={index + 1} readOnly={busy} /> : <MonacoCodeEditor ariaLabel={`Python code cell ${index + 1}`} language="python" value={cell.code} readOnly={busy} onChange={code => update(cell.id, { code })} height={200} />}
          {cell.output && <div role="log" aria-label={`Output cell ${index + 1}`} className="max-h-60 overflow-auto border-t bg-muted/30 px-4 py-3 font-mono text-sm leading-6">
            {cell.output.stdout && <pre className="whitespace-pre-wrap break-words">{cell.output.stdout}</pre>}
            {cell.output.result && <pre className="whitespace-pre-wrap break-words text-primary">{cell.output.result}</pre>}
            {cell.output.stderr && <pre className="whitespace-pre-wrap break-words text-destructive">{cell.output.stderr}</pre>}
            {cell.output.error && <pre className="whitespace-pre-wrap break-words text-destructive">{cell.output.error}</pre>}
            {!cell.output.stdout && !cell.output.stderr && !cell.output.result && !cell.output.error && <span className="text-muted-foreground">Completed · no output</span>}
          </div>}
        </section>)}
        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" className="w-full border-dashed" disabled={busy} onClick={() => setCells(previous => [...previous, { id: nextId.current++, kind: 'code', code: '' }])}><Plus className="mr-2 h-4 w-4" />Add cell</Button>
          <Button variant="outline" className="w-full border-dashed" disabled={busy} onClick={() => setCells(previous => [...previous, { id: nextId.current++, kind: 'markdown', code: '' }])}><Type className="mr-2 h-4 w-4" />Add text cell</Button>
        </div>
      </TabsContent>
      <TabsContent value="config"><pre className="max-h-80 overflow-auto whitespace-pre-wrap break-all rounded-md border bg-muted p-4 font-mono text-xs leading-6">{JSON.stringify(template.integration_config ?? {}, null, 2)}</pre></TabsContent>
    </Tabs>
  </div>;
}