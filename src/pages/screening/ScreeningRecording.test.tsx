import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VoiceAnswer } from './ScreeningPortal';

const mock = vi.hoisted(() => ({ upload: vi.fn(), prepare: vi.fn(), stream: { getTracks: () => [{ stop: vi.fn() }] } }));
vi.mock('@/components/code/MonacoCodeEditor', () => ({ default: () => null, preloadEditor: vi.fn() }));
vi.mock('@/lib/screeningRunner', async original => ({ ...await original<object>(), uploadRecording: mock.upload, prepareRecordingUpload: mock.prepare }));
class Recorder {
  static isTypeSupported = () => true;
  state = 'inactive'; mimeType = 'audio/webm'; onstop?: () => void; ondataavailable?: (e: {data: Blob}) => void;
  start() { this.state = 'recording'; }
  stop() { this.state = 'inactive'; this.ondataavailable?.({ data: new Blob(['same original answer']) }); this.onstop?.(); }
}
const q = { id: 'q1', position: 1, prompt: 'Describe teamwork', format: 'voice' as const, options: [], starter_code: null, time_limit_seconds: 120, samples: [] };
const saved = vi.fn(), busy = vi.fn();
beforeEach(() => {
  vi.stubGlobal('MediaRecorder', Recorder);
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: vi.fn().mockResolvedValue(mock.stream) } });
  mock.prepare.mockReset().mockResolvedValue({ path: 'fixture/q1.webm', token: 'fixture-only' });
  mock.upload.mockReset().mockResolvedValue(undefined); saved.mockClear(); busy.mockClear();
});
afterEach(() => { cleanup(); sessionStorage.clear(); vi.unstubAllGlobals(); });
describe('single captured answer', () => {
  it('does not restart an interrupted capture after a same-browser reload', () => {
    sessionStorage.setItem('screening-recorded-once:attempt:q1', 'started');
    render(<VoiceAnswer q={q} token="fixture" recordingKey="attempt:q1" hasAudio={false} onSaved={saved} onBusy={busy} />);
    expect(screen.queryByRole('button', {name: 'Start recording'})).toBeNull();
    expect(screen.getByText(/This recording was interrupted/)).toBeTruthy();
    expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled();
  });
  it('prepares while recording and removes recording controls after saving', async () => {
    render(<VoiceAnswer q={q} token="fixture" hasAudio={false} onSaved={saved} onBusy={busy} />);
    fireEvent.click(screen.getByRole('button', {name: 'Start recording'}));
    await screen.findByRole('button', {name: 'Stop'});
    expect(mock.prepare).toHaveBeenCalledTimes(1); expect(mock.upload).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', {name: 'Stop'}));
    await screen.findByText('Recording saved');
    expect(screen.queryByRole('button', {name: 'Record again'})).toBeNull();
    expect(screen.queryByRole('button', {name: 'Start recording'})).toBeNull();
    expect(saved).toHaveBeenCalledTimes(1);
  });
  it('retries the exact same audio, not a new microphone recording', async () => {
    mock.upload.mockRejectedValueOnce(new Error('Temporary upload failure'));
    render(<VoiceAnswer q={q} token="fixture" hasAudio={false} onSaved={saved} onBusy={busy} />);
    fireEvent.click(screen.getByRole('button', {name: 'Start recording'}));
    fireEvent.click(await screen.findByRole('button', {name: 'Stop'}));
    fireEvent.click(await screen.findByRole('button', {name: 'Retry saving'}));
    await screen.findByText('Recording saved');
    expect(mock.upload.mock.calls[0][2]).toBe(mock.upload.mock.calls[1][2]);
    expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledTimes(1);
  });
  it('does not offer another recording after reopening a saved answer', () => {
    render(<VoiceAnswer q={q} token="fixture" hasAudio={true} onSaved={saved} onBusy={busy} />);
    expect(screen.getByText('Recording saved')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });
  it('keeps navigation blocked until upload confirmation', async () => {
    let finish!: () => void;
    mock.upload.mockReturnValue(new Promise<void>(resolve => { finish = resolve; }));
    render(<VoiceAnswer q={q} token="fixture" hasAudio={false} onSaved={saved} onBusy={busy} />);
    fireEvent.click(screen.getByRole('button', {name: 'Start recording'}));
    fireEvent.click(await screen.findByRole('button', {name: 'Stop'}));
    await screen.findByText('Saving recording…'); expect(busy).toHaveBeenLastCalledWith(true); expect(saved).not.toHaveBeenCalled();
    await act(async () => finish()); await screen.findByText('Recording saved');
    await waitFor(() => expect(busy).toHaveBeenLastCalledWith(false));
  });
});
