import { useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Loader2, Play, Plus, RotateCcw, Square, Trash2, Type } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import MonacoCodeEditor from '@/components/code/MonacoCodeEditor';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useNotebookRuntime, type NotebookResult, type NotebookRuntimeStatus } from '@/hooks/useNotebookRuntime';
import { useGpuNotebookRuntime } from '@/hooks/useGpuNotebookRuntime';
import NotebookMarkdownCell from './NotebookMarkdownCell';

type Cell = { id: number; kind: 'code' | 'markdown'; code: string; count?: number; output?: NotebookResult; running?: boolean };
const demos = [
  '# Hello, Python\nprint("Hello from your browser!")\n2 ** 10',
  '# Variables persist between cells\nscores = [72, 85, 91, 68, 94]\nprint(f"Average score: {sum(scores) / len(scores):.1f}")',
  '# Reuse the scores from the cell above\nimport statistics\nprint(f"Median: {statistics.median(scores)}")\nprint("Above 80:", [score for score in scores if score > 80])',
];
/** Starters for the Serverless GPU template: NumPy warm-ups, then CUDA setup and a GPU matrix product. All run on the Runpod worker. */
export const gpuDemos = [
  '# Vectors: the building block of GPU workloads\nimport numpy as np\na = np.array([1.0, 2.0, 3.0])\nb = np.array([4.0, 5.0, 6.0])\nprint("a + b =", a + b)\nprint("dot(a, b) =", a @ b)\nprint("|a| =", round(float(np.linalg.norm(a)), 4))',
  '# Matrix multiplication (reuses NumPy from the cell above)\nA = np.arange(1, 7).reshape(2, 3)\nB = np.arange(1, 7).reshape(3, 2)\nprint("A =\\n", A)\nprint("B =\\n", B)\nprint("A @ B =\\n", A @ B)',
  '# A batched workload: time a 300 x 300 matrix product\nimport time\nrng = np.random.default_rng(0)\nX = rng.standard_normal((300, 300))\nstart = time.perf_counter()\nY = X @ X.T\nprint(f"Result shape: {Y.shape}")\nprint(f"Elapsed on the CPU: {(time.perf_counter() - start) * 1000:.1f} ms")',
  '# CUDA setup: confirm which GPU this notebook is running on\nimport torch\nassert torch.cuda.is_available(), "No CUDA device is visible to PyTorch"\ndevice = torch.device("cuda")\nprops = torch.cuda.get_device_properties(0)\nprint("PyTorch:", torch.__version__, "| CUDA:", torch.version.cuda)\nprint("GPU:", props.name)\nprint(f"VRAM: {props.total_memory / 1024**3:.1f} GB")',
  '# Matrix multiplication on the GPU vs the CPU (4096 x 4096, float32)\nN = 4096\nA = torch.randn(N, N, device=device)\nB = torch.randn(N, N, device=device)\n_ = A @ B  # warm-up so start-up cost is not timed\ntorch.cuda.synchronize()\nstart = time.perf_counter()\nC = A @ B\ntorch.cuda.synchronize()\ngpu_ms = (time.perf_counter() - start) * 1000\nA_cpu, B_cpu = A.cpu(), B.cpu()\nstart = time.perf_counter()\nC_cpu = A_cpu @ B_cpu\ncpu_ms = (time.perf_counter() - start) * 1000\nprint(f"GPU: {gpu_ms:.1f} ms  ({2 * N**3 / gpu_ms / 1e6:.0f} GFLOPS)")\nprint(f"CPU: {cpu_ms:.1f} ms")\nprint(f"Speed-up: {cpu_ms / gpu_ms:.0f}x")\nprint("Result is on:", C.device, "| shape:", tuple(C.shape))\nprint(f"Largest difference from the CPU result: {(C.cpu() - C_cpu).abs().max().item():.4f}")',
];
type Runtime = { status: NotebookRuntimeStatus; error: string; start: () => void; stop: () => void; execute: (code: string) => Promise<NotebookResult>; detail?: string; gpu?: string | null; notice?: string };
export type NotebookVariant = 'python' | 'gpu';

const LINE = 24;
const MAX_CELL_LINES = 25;
export const notebookEditorHeight = (code: string) => Math.max(3, Math.min(MAX_CELL_LINES, code.split('\n').length)) * LINE + LINE;

function InsertDivider({ after, disabled, onInsert }: { after: number; disabled: boolean; onInsert: (kind: Cell['kind']) => void }) {
  const pill = 'pointer-events-auto h-6 rounded-full bg-background px-2.5 text-xs shadow-sm';
  return <div className="group absolute inset-x-0 -top-4 z-10 flex h-4 items-center justify-center opacity-0 transition-opacity hover:opacity-100 focus-within:opacity-100" role="group" aria-label={`Insert after cell ${after}`}>
    <div className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-primary/40" />
    <div className="relative flex gap-2">
      <Button variant="outline" size="sm" className={pill} disabled={disabled} aria-label={`Insert code cell after cell ${after}`} onClick={() => onInsert('code')}><Plus className="mr-1 h-3 w-3" />Code</Button>
      <Button variant="outline" size="sm" className={pill} disabled={disabled} aria-label={`Insert text cell after cell ${after}`} onClick={() => onInsert('markdown')}><Type className="mr-1 h-3 w-3" />Text</Button>
    </div>
  </div>;
}

function LocalNotebook() { return <Notebook variant="python" runtime={useNotebookRuntime()} />; }
function GpuNotebook() { return <Notebook variant="gpu" runtime={useGpuNotebookRuntime()} />; }
/** The Python Notebook runs in the browser; the Serverless GPU variant sends each cell to a Runpod GPU worker. Only the chosen runtime is started. */
export default function PythonNotebookPreview({ variant = 'python' }: { variant?: NotebookVariant }) {
  return variant === 'gpu' ? <GpuNotebook /> : <LocalNotebook />;
}

function Notebook({ variant, runtime }: { variant: NotebookVariant; runtime: Runtime }) {
  const [cells, setCells] = useState<Cell[]>(() => (variant === 'gpu' ? gpuDemos : demos).map((code, id) => ({ id, kind: 'code', code })));
  const [batch, setBatch] = useState(false);
  const nextId = useRef(cells.length);
  const count = useRef(0);
  const epoch = useRef(0);
  const sections = useRef(new Map<number, HTMLElement>());
  const lastD = useRef(0);
  const [selected, setSelected] = useState<number | null>(null);
  const selectCell = (id: number | undefined) => { if (id === undefined) return; setSelected(id); setTimeout(() => sections.current.get(id)?.focus(), 0); };
  const busy = runtime.status === 'running' || runtime.status === 'packages' || batch;
  const ready = runtime.status === 'ready' && !batch;
  const insertAt = (index: number, kind: Cell['kind']) => { const id = nextId.current++; setCells(previous => [...previous.slice(0, index), { id, kind, code: '' }, ...previous.slice(index)]); return id; };
  const removeCell = (id: number) => setCells(previous => previous.filter(item => item.id !== id));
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
  // Shift+Enter: run a code cell (when Python is ready), then select the next cell, adding one at the end like Jupyter.
  const runAndAdvance = (cell: Cell) => {
    const index = cells.findIndex(item => item.id === cell.id);
    if (cell.kind === 'code' && ready && cell.code.trim()) void runCell(cell);
    const next = cells[index + 1];
    selectCell(next ? next.id : busy ? undefined : insertAt(cells.length, 'code'));
  };
  // Jupyter command mode: active when a cell (not its editor) has focus.
  const commandKey = (event: React.KeyboardEvent, cell: Cell, index: number) => {
    if (event.target !== event.currentTarget || event.ctrlKey || event.metaKey || event.altKey) return;
    const key = event.key.toLowerCase();
    const handled = () => event.preventDefault();
    if (event.key === 'Enter' && event.shiftKey) { handled(); runAndAdvance(cell); }
    else if (event.key === 'Enter') { handled(); (event.currentTarget.querySelector('textarea') as HTMLElement | null)?.focus(); }
    else if (key === 'a' && !busy) { handled(); selectCell(insertAt(index, event.shiftKey ? 'markdown' : 'code')); }
    else if (key === 'b' && !busy) { handled(); selectCell(insertAt(index + 1, event.shiftKey ? 'markdown' : 'code')); }
    else if (key === 'd' && !event.shiftKey) {
      handled();
      const now = Date.now();
      if (now - lastD.current < 600 && !busy && cells.length > 1) { lastD.current = 0; removeCell(cell.id); selectCell((cells[index + 1] ?? cells[index - 1]).id); }
      else lastD.current = now;
    }
    else if (event.key === 'ArrowUp' || key === 'k') { handled(); selectCell(cells[index - 1]?.id); }
    else if (event.key === 'ArrowDown' || key === 'j') { handled(); selectCell(cells[index + 1]?.id); }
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
      <div className="flex flex-wrap items-center gap-2"><Badge variant="outline" role="status">{(runtime.status === 'loading' || runtime.status === 'packages' || (variant === 'gpu' && runtime.status === 'running')) && <Loader2 className="mr-1 h-3 w-3 animate-spin motion-reduce:animate-none" />}{runtime.detail ? runtime.detail : runtime.status === 'loading' ? 'Loading Python…' : runtime.status === 'packages' ? 'Loading packages…' : runtime.status === 'ready' ? 'Python ready' : runtime.status === 'running' ? 'Executing' : runtime.status === 'stopped' ? 'Stopped' : 'Runtime unavailable'}</Badge>{variant === 'gpu' && <Badge variant="secondary">{runtime.gpu ?? 'Runpod Serverless · 16 GB GPU'}</Badge>}</div>
      <div className="flex items-center gap-1">
        <Button size="sm" onClick={() => void runAll()} disabled={!ready}><Play className="mr-2 h-4 w-4" />Run all</Button>
        {iconControl('Restart Python', <RotateCcw className="h-4 w-4" />, reset, busy || runtime.status === 'loading')}
        {iconControl('Stop Python', <Square className="h-4 w-4" />, () => { epoch.current++; runtime.stop(); }, runtime.status === 'stopped' || runtime.status === 'error')}
      </div>
    </div>
    {runtime.error && <div role="alert" className="break-words rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{runtime.error}<Button variant="outline" size="sm" className="mt-2 block" onClick={reset} disabled={busy}>Retry Python</Button></div>}
    {variant === 'gpu' && <p role="note" className="rounded-md border bg-muted/50 p-3 text-sm text-muted-foreground">Cells run on a Runpod serverless GPU from the 16 GB pool, on whichever card has capacity. The first run can take a minute or two while a worker starts, and GPU time is billed to the connected Runpod account. Each cell can run for up to 2 minutes. Packages a cell imports that the worker does not have are installed first, which can add a few minutes.</p>}
    {runtime.notice && <p role="alert" className="rounded-md border border-primary/30 bg-primary/5 p-3 text-sm">{runtime.notice}</p>}
    <p className="text-xs text-muted-foreground">Shortcuts: Shift+Enter runs a cell · Esc, then A / B adds a code cell above / below (Shift+A / Shift+B for text) · D, D deletes · Enter edits</p>
    <div className="space-y-4 pt-2">
        {cells.map((cell, index) => <div key={cell.id} className="relative">{index > 0 && <InsertDivider after={index} disabled={busy} onInsert={kind => insertAt(index, kind)} />}<section ref={node => { if (node) sections.current.set(cell.id, node); else sections.current.delete(cell.id); }} tabIndex={0} onFocus={() => setSelected(cell.id)} onKeyDown={event => commandKey(event, cell, index)} className={`min-w-0 overflow-hidden rounded-md border bg-background outline-none ${selected === cell.id ? 'border-l-4 border-l-primary' : ''} focus-visible:ring-2 focus-visible:ring-ring`} aria-label={`Cell ${index + 1}`}>
          <div className="flex items-center justify-between gap-2 border-b bg-muted/50 px-3 py-2">
            <div className="flex min-w-0 items-center gap-2">{cell.kind === 'code' ? <span className="font-mono text-xs text-muted-foreground">[{cell.running ? '*' : cell.count ?? ' '}]</span> : <Type className="h-4 w-4 shrink-0 text-muted-foreground" />}<span className="text-sm font-medium">{cell.kind === 'markdown' ? 'Text' : 'Cell'} {index + 1}</span></div>
            <div className="flex items-center gap-0.5">
              {iconControl(`Move cell ${index + 1} up`, <ArrowUp className="h-4 w-4" />, () => move(index, -1), busy || index === 0)}
              {iconControl(`Move cell ${index + 1} down`, <ArrowDown className="h-4 w-4" />, () => move(index, 1), busy || index === cells.length - 1)}
              {iconControl(`Delete cell ${index + 1}`, <Trash2 className="h-4 w-4" />, () => removeCell(cell.id), busy || cells.length === 1)}
              {cell.kind === 'code' && iconControl(`Run cell ${index + 1}`, cell.running ? <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" /> : <Play className="h-4 w-4 text-primary" />, () => void runCell(cell), !ready || !cell.code.trim())}
            </div>
          </div>
          {cell.kind === 'markdown' ? <NotebookMarkdownCell value={cell.code} onChange={code => update(cell.id, { code })} index={index + 1} readOnly={busy} onShiftEnter={() => runAndAdvance(cell)} onEscape={() => selectCell(cell.id)} /> : <MonacoCodeEditor ariaLabel={`Python code cell ${index + 1}`} language="python" value={cell.code} readOnly={busy} onChange={code => update(cell.id, { code })} height={notebookEditorHeight(cell.code)} lineHeight={24} onShiftEnter={() => runAndAdvance(cell)} onEscape={() => selectCell(cell.id)} />}
          {cell.output && <div role="log" aria-label={`Output cell ${index + 1}`} className="max-h-60 overflow-auto border-t bg-muted/30 px-4 py-3 font-mono text-sm leading-6">
            {cell.output.note && <p className="font-sans text-xs text-muted-foreground">{cell.output.note}</p>}
            {cell.output.stdout && <pre className="whitespace-pre-wrap break-words">{cell.output.stdout}</pre>}
            {cell.output.result && <pre className="whitespace-pre-wrap break-words text-primary">{cell.output.result}</pre>}
            {cell.output.stderr && <pre className="whitespace-pre-wrap break-words text-destructive">{cell.output.stderr}</pre>}
            {cell.output.error && <pre className="whitespace-pre-wrap break-words text-destructive">{cell.output.error}</pre>}
            {!cell.output.stdout && !cell.output.stderr && !cell.output.result && !cell.output.error && <span className="text-muted-foreground">Completed · no output</span>}
          </div>}
        </section></div>)}
        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" className="w-full border-dashed" disabled={busy} onClick={() => insertAt(cells.length, 'code')}><Plus className="mr-2 h-4 w-4" />Add code cell</Button>
          <Button variant="outline" className="w-full border-dashed" disabled={busy} onClick={() => insertAt(cells.length, 'markdown')}><Type className="mr-2 h-4 w-4" />Add text cell</Button>
        </div>
    </div>
  </div>;
}