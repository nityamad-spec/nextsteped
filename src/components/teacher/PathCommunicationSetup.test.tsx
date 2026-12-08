import { fireEvent, render, screen, waitFor, cleanup } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { emptyCommunication } from '@/lib/pathCommunication';
import PathCommunicationSetup from './PathCommunicationSetup';
const state = vi.hoisted(() => ({ save: vi.fn(async (document: unknown) => ({ document })) }));
const shared = { data: { hasContent: true, document: { version: 1, pathId: 'employment-path', step: 'communication', items: [], questionCount: 10, communication: emptyCommunication() } }, isLoading: false, isError: false };
vi.mock('@/hooks/usePathwayContent', () => ({ usePathwayContent: () => shared, useSavePathwayContent: () => state.save }));
vi.mock('@/hooks/usePathCommunication', () => ({ uploadCommunicationFile: vi.fn() }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });
describe('professor communication publication', () => {
  it('saves professor-defined feedback to the matching pathway document', async () => {
    render(<PathCommunicationSetup pathId="employment-path" onDirtyChange={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Diagnostic review introduction'), { target: { value: 'Review your results before practicing.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save & publish' }));
    await waitFor(() => expect(state.save).toHaveBeenCalledWith(expect.objectContaining({ pathId: 'employment-path', communication: expect.objectContaining({ review: expect.objectContaining({ overview: 'Review your results before practicing.' }) }) })));
  });
  it('stores separate professor questions and agent configuration for each mock', async () => {
    render(<PathCommunicationSetup pathId="employment-path" onDirtyChange={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /5\. Behavioral Mock/ }));
    fireEvent.change(screen.getByLabelText('Bolna Agent ID (optional)'), { target: { value: 'agent-behavioral' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add question' }));
    fireEvent.change(screen.getByLabelText('Question 1 prompt'), { target: { value: 'Tell us about a conflict.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save & publish' }));
    await waitFor(() => expect(state.save).toHaveBeenCalledWith(expect.objectContaining({ communication: expect.objectContaining({ behavioral: expect.objectContaining({ agentId: 'agent-behavioral', questions: [expect.objectContaining({ prompt: 'Tell us about a conflict.', seconds: 120 })] }), technical: expect.objectContaining({ questions: [] }) }) })));
  });
});
