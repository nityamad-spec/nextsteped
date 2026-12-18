import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TooltipProvider } from '@/components/ui/tooltip';
import PythonNotebookPreview, { gpuDemos, notebookEditorHeight } from './PythonNotebookPreview';

const runtime = vi.hoisted(() => ({ status: 'ready', error: '', start: vi.fn(), stop: vi.fn(), execute: vi.fn() }));
vi.mock('@/hooks/useNotebookRuntime', () => ({ useNotebookRuntime: () => runtime }));
vi.mock('@/components/code/MonacoCodeEditor', () => ({ default: ({ value, onChange, ariaLabel, readOnly }: { value: string; onChange: (value: string) => void; ariaLabel: string; readOnly?: boolean }) => <textarea aria-label={ariaLabel} value={value} readOnly={readOnly} onChange={event => onChange(event.target.value)} /> }));
const open = () => render(<TooltipProvider><PythonNotebookPreview /></TooltipProvider>);
beforeEach(() => { vi.clearAllMocks(); runtime.status = 'ready'; runtime.execute.mockResolvedValue({ stdout: '42\n', stderr: '', result: '' }); });
afterEach(cleanup);
describe('Multi-cell Python notebook', () => {
  it('never executes Markdown in Run all, including after reordering and restart', async () => {
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Add text cell' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Markdown text cell 4' }), { target: { value: '# Notes\nprint("must not run")' } });
    fireEvent.click(screen.getByRole('button', { name: 'Move cell 4 up' }));
    fireEvent.click(screen.getByRole('button', { name: 'Run all' }));
    await waitFor(() => expect(runtime.execute).toHaveBeenCalledTimes(3));
    expect(runtime.execute.mock.calls.map(call => call[0])).toEqual(expect.arrayContaining([expect.stringContaining('2 ** 10'), expect.stringContaining('scores ='), expect.stringContaining('import statistics')]));
    expect(runtime.execute.mock.calls.some(call => call[0].includes('must not run'))).toBe(false);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Restart Python' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Restart Python' }));
    expect(screen.getByRole('textbox', { name: 'Markdown text cell 3' })).toHaveValue('# Notes\nprint("must not run")');
    expect(screen.queryByRole('button', { name: 'Run cell 3' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Delete cell 3' }));
    expect(screen.queryByRole('textbox', { name: /Markdown text cell/ })).not.toBeInTheDocument();
  });
  it('runs edited Python code and displays the returned output', async () => {
    open();
    fireEvent.change(screen.getByRole('textbox', { name: 'Python code cell 1' }), { target: { value: 'print(6 * 7)' } });
    fireEvent.click(screen.getByRole('button', { name: 'Run cell 1' }));
    await waitFor(() => expect(screen.getByRole('log', { name: 'Output cell 1' })).toHaveTextContent('42'));
    expect(runtime.execute).toHaveBeenCalledWith('print(6 * 7)');
  });
  it('executes demo cells in order and stops Run all on a Python error', async () => {
    runtime.execute.mockResolvedValueOnce({ stdout: 'hello', stderr: '', result: '1024' }).mockResolvedValueOnce({ stdout: '', stderr: '', result: '', error: 'NameError: scores' });
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Run all' }));
    await waitFor(() => expect(screen.getByRole('log', { name: 'Output cell 2' })).toHaveTextContent('NameError'));
    expect(runtime.execute).toHaveBeenCalledTimes(2);
    expect(runtime.execute.mock.calls[0][0]).toContain('2 ** 10');
    expect(runtime.execute.mock.calls[1][0]).toContain('scores =');
  });
  it('adds, reorders and deletes independently editable cells', () => {
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Add code cell' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Python code cell 4' }), { target: { value: 'x = 42' } });
    fireEvent.click(screen.getByRole('button', { name: 'Move cell 4 up' }));
    expect(screen.getByRole('textbox', { name: 'Python code cell 3' })).toHaveValue('x = 42');
    fireEvent.click(screen.getByRole('button', { name: 'Delete cell 3' }));
    expect(screen.getAllByRole('textbox')).toHaveLength(3);
  });
  it('grows a code cell only up to 25 lines before scrolling', () => {
    expect(notebookEditorHeight('a\nb\nc')).toBe(96);
    expect(notebookEditorHeight(Array(25).fill('x').join('\n'))).toBe(624);
    expect(notebookEditorHeight(Array(40).fill('x').join('\n'))).toBe(624);
  });
  it('clears output on restart while preserving edited code', async () => {
    open();
    fireEvent.change(screen.getByRole('textbox', { name: 'Python code cell 1' }), { target: { value: 'print(42)' } });
    fireEvent.click(screen.getByRole('button', { name: 'Run cell 1' }));
    await screen.findByRole('log');
    fireEvent.click(screen.getByRole('button', { name: 'Restart Python' }));
    expect(runtime.start).toHaveBeenCalledOnce();
    expect(screen.queryByRole('log')).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Python code cell 1' })).toHaveValue('print(42)');
  });
  it('opens the Serverless GPU variant with matrix starters and says no GPU is used', async () => {
    render(<TooltipProvider><PythonNotebookPreview variant="gpu" /></TooltipProvider>);
    expect(screen.getByText('Python WASM · Local GPU Preview')).toBeInTheDocument();
    expect(screen.getByRole('note')).toHaveTextContent('No GPU is used and no RunPod compute is started');
    expect(screen.getByRole('textbox', { name: 'Python code cell 1' })).toHaveValue(gpuDemos[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Run all' }));
    await waitFor(() => expect(runtime.execute).toHaveBeenCalledTimes(3));
    expect(runtime.execute.mock.calls.map(call => call[0])).toEqual(gpuDemos);
  });
  it('keeps the plain Python notebook free of GPU labels', () => {
    open();
    expect(screen.queryByText('Python WASM · Local GPU Preview')).not.toBeInTheDocument();
    expect(screen.queryByRole('note')).not.toBeInTheDocument();
  });
});
