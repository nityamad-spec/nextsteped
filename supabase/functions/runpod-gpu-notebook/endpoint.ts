/** Runpod serverless endpoint behind the Serverless GPU notebook. Pure helpers: no Deno or network access here, so the browser tests can import them. */

/** Runpod's default 16 GB serverless pool (RTX A4000, A4500, RTX 4000 Ada, RTX 2000 Ada); Runpod places the worker on whichever card has capacity. */
export const GPU_POOL = 'AMPERE_16';
export const WORKER_IMAGE = 'pytorch/pytorch:2.4.1-cuda12.4-cudnn9-runtime';
/** Bump when HANDLER_SOURCE or the endpoint settings change: the name selects the endpoint, so a new version gets a new endpoint. */
export const ENDPOINT_NAME = 'nextsteped-gpu-notebook-v2';
/** Every version of this app's endpoint, so a superseded one can be retired. Nothing else on the account matches. */
export const ENDPOINT_FAMILY = /^nextsteped-gpu-notebook-v\d+$/;
/** Longest a cell's own code may run. */
export const CELL_LIMIT_SECONDS = 120;
/** Longest the worker may spend installing packages a cell imports before running it. */
export const INSTALL_LIMIT_SECONDS = 240;
/** Whole-run cap enforced by Runpod: installing, then the cell, plus a margin for reporting back. */
export const EXECUTION_TIMEOUT_MS = (CELL_LIMIT_SECONDS + INSTALL_LIMIT_SECONDS + 30) * 1000;
export const MAX_CODE_LENGTH = 20_000;
/** Progress text the worker reports while it installs a package. */
export const INSTALLING_PREFIX = 'installing:';

/** Runs inside the GPU worker. Keeps one variable namespace per notebook session for as long as the worker stays warm. */
export const HANDLER_SOURCE = String.raw`import ast, contextlib, ctypes, importlib, importlib.util, io, os, re, subprocess, sys, threading, time, traceback
import runpod

SESSIONS = {}
LIMIT = 20000
CELL_SECONDS = ${CELL_LIMIT_SECONDS}
INSTALL_SECONDS = ${INSTALL_LIMIT_SECONDS}
# Import name -> package name, where the two differ.
PIP_NAMES = {
    "sklearn": "scikit-learn", "cv2": "opencv-python-headless", "PIL": "pillow", "yaml": "pyyaml",
    "bs4": "beautifulsoup4", "skimage": "scikit-image", "dateutil": "python-dateutil", "dotenv": "python-dotenv",
    "attr": "attrs", "Crypto": "pycryptodome", "serial": "pyserial", "docx": "python-docx", "pptx": "python-pptx",
    "fitz": "pymupdf", "jwt": "pyjwt", "git": "gitpython", "magic": "python-magic", "Levenshtein": "python-Levenshtein",
    "umap": "umap-learn", "faiss": "faiss-cpu", "igraph": "python-igraph", "OpenSSL": "pyopenssl", "mpl_toolkits": "matplotlib",
}
SAFE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]*$")

class CellTimeout(BaseException):
    pass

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

def missing_modules(tree):
    """Top-level modules the cell imports that this worker cannot import yet."""
    names = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            found = [alias.name for alias in node.names]
        elif isinstance(node, ast.ImportFrom) and node.level == 0 and node.module:
            found = [node.module]
        else:
            continue
        for name in found:
            top = name.split(".")[0]
            if top in names or top in sys.stdlib_module_names or top in sys.modules:
                continue
            try:
                if importlib.util.find_spec(top) is not None:
                    continue
            except Exception:
                continue
            names.append(top)
    return names

def install(job, modules):
    installed, failed = [], []
    deadline = time.monotonic() + INSTALL_SECONDS
    for module in modules:
        package = PIP_NAMES.get(module, module)
        left = deadline - time.monotonic()
        ok = False
        if SAFE.match(package) and left > 5:
            try:
                runpod.serverless.progress_update(job, "${INSTALLING_PREFIX}" + package)
            except Exception:
                pass
            try:
                done = subprocess.run([sys.executable, "-m", "pip", "install", "--quiet", "--disable-pip-version-check", "--no-input", package],
                                      stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=left)
                ok = done.returncode == 0
            except Exception:
                ok = False
        (installed if ok else failed).append(package)
    importlib.invalidate_caches()
    return installed, failed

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
    installed, failed = [], []
    started = time.perf_counter()
    try:
        tree = ast.parse(code, "<cell>")
        wanted = missing_modules(tree)
        if wanted:
            installed, failed = install(job, wanted)
            started = time.perf_counter()
        last = tree.body.pop() if tree.body and isinstance(tree.body[-1], ast.Expr) else None
        # The cell's own code gets CELL_SECONDS; installing above does not count against it.
        watch = {"live": True}
        thread = threading.get_ident()
        def expire():
            if watch["live"]:
                ctypes.pythonapi.PyThreadState_SetAsyncExc(ctypes.c_ulong(thread), ctypes.py_object(CellTimeout))
        timer = threading.Timer(CELL_SECONDS, expire)
        timer.daemon = True
        timer.start()
        try:
            with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
                exec(compile(tree, "<cell>", "exec"), scope)
                if last is not None:
                    value = eval(compile(ast.Expression(last.value), "<cell>", "eval"), scope)
                    if value is not None:
                        result = repr(value)
        finally:
            watch["live"] = False
            timer.cancel()
    except CellTimeout:
        error = "The cell ran longer than %d seconds and was stopped. Variables from earlier cells are kept." % CELL_SECONDS
    except BaseException as exc:
        tb = exc.__traceback__
        while tb is not None and tb.tb_frame.f_code.co_filename != "<cell>":
            tb = tb.tb_next
        error = "".join(traceback.format_exception(type(exc), exc, tb)).strip()
    name, vram = gpu_info()
    return {
        "stdout": clip(out.getvalue()), "stderr": clip(err.getvalue()), "result": clip(result), "error": error,
        "fresh": fresh, "gpu": name, "vram_gb": vram, "seconds": round(time.perf_counter() - started, 3),
        "installed": installed, "install_failed": failed,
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

export type GpuCellOutput = { stdout: string; stderr: string; result: string; error?: string; fresh: boolean; gpu: string | null; vram_gb: number | null; seconds: number | null;
  /** Packages the worker installed for this cell, and ones it could not install. */
  installed: string[]; install_failed: string[] };
export type GpuJobView =
  | { state: 'queued'; phase: 'starting' | 'waiting' }
  | { state: 'running'; installing?: string }
  | { state: 'done'; output: GpuCellOutput }
  | { state: 'failed'; error: string };

const text = (value: unknown) => (typeof value === 'string' ? value : '');
const names = (value: unknown) => (Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string').slice(0, 30) : []);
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
  if (status === 'IN_PROGRESS') {
    const progress = text(body.output);
    const installing = progress.startsWith(INSTALLING_PREFIX) ? progress.slice(INSTALLING_PREFIX.length, INSTALLING_PREFIX.length + 100) : '';
    return installing ? { state: 'running', installing } : { state: 'running' };
  }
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
        installed: names(output.installed), install_failed: names(output.install_failed),
      },
    };
  }
  if (status === 'TIMED_OUT') return { state: 'failed', error: `The run was stopped after ${EXECUTION_TIMEOUT_MS / 1000} seconds, the limit for installing packages and running one cell.` };
  if (status === 'CANCELLED') return { state: 'failed', error: 'The run was cancelled.' };
  if (status === 'FAILED') return { state: 'failed', error: `The GPU worker failed: ${(text(body.error) || 'no details were returned').slice(0, 400)}` };
  return { state: 'failed', error: 'Runpod returned an unexpected job status.' };
}
