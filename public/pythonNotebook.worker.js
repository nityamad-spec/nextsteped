/* A disposable, DOM-free Python runtime. Never receives account or provider credentials. */
const INDEX_URL = 'https://cdn.jsdelivr.net/pyodide/v0.27.7/full/';
let python;
let stdout = '';
let stderr = '';
const LIMIT = 20000;

self.onmessage = async ({ data }) => {
  if (data.type === 'init') {
    try {
      importScripts(INDEX_URL + 'pyodide.js');
      python = await loadPyodide({ indexURL: INDEX_URL });
      python.setStdout({ batched: text => { stdout = (stdout + text + '\n').slice(0, LIMIT); } });
      python.setStderr({ batched: text => { stderr = (stderr + text + '\n').slice(0, LIMIT); } });
      python.setStdin({ stdin: () => { throw new Error('Interactive input() is not available in this preview. Assign a value in the cell instead.'); } });
      self.postMessage({ type: 'ready' });
    } catch (error) {
      self.postMessage({ type: 'fatal', error: 'Unable to load Python. Check your connection and retry. ' + String(error) });
    }
    return;
  }
  if (data.type !== 'run' || !python) return;
  stdout = '';
  stderr = '';
  let value;
  try {
    self.postMessage({ type: 'packages', id: data.id });
    await python.loadPackagesFromImports(data.code, {
      messageCallback: () => {},
      errorCallback: () => {},
    });
    self.postMessage({ type: 'executing', id: data.id });
    value = await python.runPythonAsync(data.code);
    const result = value === undefined ? '' : String(value).slice(0, LIMIT);
    self.postMessage({ type: 'result', id: data.id, stdout, stderr, result });
  } catch (error) {
    self.postMessage({ type: 'result', id: data.id, stdout, stderr, result: '', error: String(error).slice(0, LIMIT) });
  } finally {
    if (value && typeof value.destroy === 'function') value.destroy();
  }
};