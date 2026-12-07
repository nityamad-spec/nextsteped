// @vitest-environment node
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

async function createWorker() {
  const events: unknown[] = [];
  const python = {
    setStdout: vi.fn(), setStderr: vi.fn(), setStdin: vi.fn(),
    loadPackagesFromImports: vi.fn().mockResolvedValue(undefined),
    runPythonAsync: vi.fn().mockResolvedValue(42),
  };
  const self = { onmessage: async (_event: { data: Record<string, unknown> }) => {}, postMessage: (event: unknown) => events.push(event) };
  runInNewContext(readFileSync('public/pythonNotebook.worker.js', 'utf8'), { self, importScripts: vi.fn(), loadPyodide: async () => python });
  await self.onmessage({ data: { type: 'init' } });
  return { python, self, events };
}

describe('Notebook automatic package imports', () => {
  it('loads packages detected from the exact cell before executing it', async () => {
    const { python, self, events } = await createWorker();
    const code = 'import numpy as np\nnp.arange(3).sum()';
    await self.onmessage({ data: { type: 'run', id: 7, code } });
    expect(python.loadPackagesFromImports).toHaveBeenCalledWith(code, expect.any(Object));
    expect(python.loadPackagesFromImports.mock.invocationCallOrder[0]).toBeLessThan(python.runPythonAsync.mock.invocationCallOrder[0]);
    expect(python.runPythonAsync).toHaveBeenCalledWith(code);
    expect(events).toContainEqual({ type: 'packages', id: 7 });
    expect(events).toContainEqual({ type: 'executing', id: 7 });
    expect(events).toContainEqual({ type: 'result', id: 7, stdout: '', stderr: '', result: '42' });
  });
  it('returns download failures without executing the cell', async () => {
    const { python, self, events } = await createWorker();
    python.loadPackagesFromImports.mockRejectedValue(new Error('Package download failed'));
    await self.onmessage({ data: { type: 'run', id: 8, code: 'import numpy' } });
    expect(python.runPythonAsync).not.toHaveBeenCalled();
    expect(events).toContainEqual(expect.objectContaining({ type: 'result', id: 8, error: 'Error: Package download failed' }));
  });
});