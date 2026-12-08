import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CommunicationVoiceQuestion from './CommunicationVoiceQuestion';
const stopTrack = vi.fn();
class Recorder {
  state = 'inactive'; mimeType = 'audio/webm';
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  start() { this.state = 'recording'; }
  stop() { this.state = 'inactive'; this.ondataavailable?.({ data: new Blob(['audio']) }); this.onstop?.(); }
}
const question = { id: 'q', prompt: 'Tell us about teamwork.', guidance: '', seconds: 15 };
beforeEach(() => {
  vi.stubGlobal('MediaRecorder', Recorder);
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: vi.fn(async () => ({ getTracks: () => [{ stop: stopTrack }] })) } });
  URL.createObjectURL = vi.fn(() => 'blob:voice'); URL.revokeObjectURL = vi.fn();
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.clearAllMocks(); });
describe('browser voice practice', () => {
  it('stops capture at the professor-defined timer and releases the microphone', async () => {
    vi.useFakeTimers(); render(<CommunicationVoiceQuestion question={question} index={0} />);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Record response' })); });
    expect(screen.getByRole('button', { name: 'Stop recording' })).toBeInTheDocument();
    await act(async () => { vi.advanceTimersByTime(15000); });
    expect(stopTrack).toHaveBeenCalled(); expect(screen.getByRole('link', { name: 'Download response' })).toHaveAttribute('href', 'blob:voice');
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });
  it('permits retry after microphone permission fails without pretending to capture audio', async () => {
    vi.mocked(navigator.mediaDevices.getUserMedia).mockRejectedValueOnce(new Error('Denied'));
    render(<CommunicationVoiceQuestion question={question} index={0} />);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Record response' })); });
    expect(screen.getByRole('alert')).toHaveTextContent('Microphone access was denied'); expect(screen.queryByRole('link', { name: 'Download response' })).not.toBeInTheDocument(); expect(screen.getByRole('button', { name: 'Record response' })).toBeEnabled();
  });
});
