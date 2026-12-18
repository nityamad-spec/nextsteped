/** Runpod serverless endpoint behind the Serverless GPU notebook. Pure helpers: no Deno or network access here, so the browser tests can import them. */

/** Runpod's default 16 GB serverless pool (RTX A4000, A4500, RTX 4000 Ada, RTX 2000 Ada); Runpod places the worker on whichever card has capacity. */
export const GPU_POOL = 'AMPERE_16';
export const WORKER_IMAGE = 'pytorch/pytorch:2.4.1-cuda12.4-cudnn9-runtime';
/** Bump when HANDLER_SOURCE or the endpoint settings change: the name selects the endpoint, so a new version gets a new endpoint. */
export const ENDPOINT_NAME = 'nextsteped-gpu-notebook-v1';
export const EXECUTION_TIMEOUT_MS = 120_000;
export const MAX_CODE_LENGTH = 20_000;

/** Runs inside the GPU worker. Keeps one variable namespace per notebook session for as long as the worker stays warm. */
export const HANDLER_SOURCE = String.raw`import ast, contextlib, io, os, time, traceback
import runpod

SESSIONS = {}
LIMIT = 20000

def gpu_info():
    try:
        import torch
        if torch.cuda.is_available():
            props = torch.cuda.get_device_properties(0)
            return props.name, round(props.total_memory / 1024 ** 3, 1)
    except Exception:
        pass
    return None, None

def clip(text):
    return text if len(text) <= LIMIT else text[:LIMIT] + "\n... output truncated ..."

def handler(job):
    data = job.get("input") or {}
    session = str(data.get("session") or "default")
    code = str(data.get("code") or "")
    fresh = session not in SESSIONS
    if fresh:
        while len(SESSIONS) >= 8:
            SESSIONS.pop(next(iter(SESSIONS)))
        SESSIONS[session] = {"__name__": "__main__"}
    scope = SESSIONS[session]
    out, err = io.StringIO(), io.StringIO()
    result, error = "", None
    started = time.perf_counter()
    try:
        tree = ast.parse(code, "<cell>")
        last = tree.body.pop() if tree.body and isinstance(tree.body[-1], ast.Expr) else None
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            exec(compile(tree, "<cell>", "exec"), scope)
            if last is not None:
                value = eval(compile(ast.Expression(last.value), "<cell>", "eval"), scope)
                if value is not None:
                    result = repr(value)
    except BaseException as exc:
        tb = exc.__traceback__
        while tb is not None and tb.tb_frame.f_code.co_filename != "<cell>":
            tb = tb.tb_next
        error = "".join(traceback.format_exception(type(exc), exc, tb)).strip()
    name, vram = gpu_info()
    return {
        "stdout": clip(out.getvalue()), "stderr": clip(err.getvalue()), "result": clip(result), "error": error,
        "fresh": fresh, "gpu": name, "vram_gb": vram, "seconds": round(time.perf_counter() - started, 3),
        "worker": os.environ.get("RUNPOD_POD_ID"),
    }

runpod.serverless.start({"handler": handler})
`;

/** Request body that creates the endpoint. One worker at most and scale-to-zero keep spend bounded. */
export function endpointSpec(handlerBase64: string) {
  return {
    name: ENDPOINT_NAME,
    image: WORKER_IMAGE,
    type: 'QUEUE',
    entrypoint: ['/bin/bash', '-c'],
    cmd: ['echo "$HANDLER_B64" | base64 -d > /handler.py && python -m pip install -q "runpod>=1.7,<3" && exec python -u /handler.py'],
    env: { HANDLER_B64: handlerBase64 },
    disk: 15,
    gpu: { pools: [GPU_POOL], count: 1, minCudaVersion: '12.4' },
    workers: { min: 0, max: 1, idleTimeout: 60 },
    scaling: { type: 'QUEUE_DELAY', queueDelay: 4 },
    timeout: EXECUTION_TIMEOUT_MS,
    flashboot: 'FLASHBOOT',
  };
}

export type GpuCellOutput = { stdout: string; stderr: string; result: string; error?: string; fresh: boolean; gpu: string | null; vram_gb: number | null; seconds: number | null };
export type GpuJobView =
  | { state: 'queued'; phase: 'starting' | 'waiting' }
  | { state: 'running' }
  | { state: 'done'; output: GpuCellOutput }
  | { state: 'failed'; error: string };

const text = (value: unknown) => (typeof value === 'string' ? value : '');
const obj = (value: unknown): Record<string, unknown> => (value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {});

/** Turns Runpod's job status (plus the endpoint's worker counts while queued) into what the notebook shows. Anything unrecognised is a failure, never a fake result. */
export function gpuJobView(job: unknown, health?: unknown): GpuJobView {
  const body = obj(job);
  const status = text(body.status);
  if (status === 'IN_QUEUE') {
    const workers = obj(obj(health).workers);
    const booting = Number(workers.initializing ?? 0) + Number(workers.ready ?? 0) + Number(workers.idle ?? 0) + Number(workers.running ?? 0) > 0;
    return { state: 'queued', phase: booting ? 'starting' : 'waiting' };
  }
  if (status === 'IN_PROGRESS') return { state: 'running' };
  if (status === 'COMPLETED') {
    const output = obj(body.output);
    if (typeof output.stdout !== 'string') return { state: 'failed', error: 'The GPU worker returned no output.' };
    return {
      state: 'done',
      output: {
        stdout: output.stdout, stderr: text(output.stderr), result: text(output.result),
        ...(typeof output.error === 'string' && output.error ? { error: output.error } : {}),
        fresh: output.fresh === true,
        gpu: typeof output.gpu === 'string' ? output.gpu : null,
        vram_gb: typeof output.vram_gb === 'number' ? output.vram_gb : null,
        seconds: typeof output.seconds === 'number' ? output.seconds : null,
      },
    };
  }
  if (status === 'TIMED_OUT') return { state: 'failed', error: `The cell ran longer than ${EXECUTION_TIMEOUT_MS / 1000} seconds and was stopped.` };
  if (status === 'CANCELLED') return { state: 'failed', error: 'The run was cancelled.' };
  if (status === 'FAILED') return { state: 'failed', error: `The GPU worker failed: ${(text(body.error) || 'no details were returned').slice(0, 400)}` };
  return { state: 'failed', error: 'Runpod returned an unexpected job status.' };
}
