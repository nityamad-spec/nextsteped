import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { emptyCommunication } from '@/lib/pathCommunication';
import type { StudentPathway } from '@/hooks/useStudentPathway';
import StudentCommunicationView from './StudentCommunicationView';
const state = vi.hoisted(() => ({ save: vi.fn(async () => {}), rpc: vi.fn(async () => ({ data: [{ pathId: 'path', rounds: [{ id: 'round', title: 'Diagnostic 1', order: 1, status: 'completed', score: 80 }] }], error: null })) }));
const content = emptyCommunication();
content.review.expert = 'Strong technical foundations. Practice explaining your decisions.';
content.stories = [{ id: 'a362c6c6-a684-4735-9bc4-434ab486752f', prompt: 'Describe a difficult decision.', guidance: '', seconds: 120 }];
const storyData = {};
const sharedData = { document: { communication: content, items: [] } };
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'student' } }) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: (...args: unknown[]) => state.rpc(...args as []) } }));
vi.mock('@/hooks/usePathwayContent', () => ({ usePathwayContent: () => ({ data: sharedData, isLoading: false, isError: false }) }));
vi.mock('@/hooks/usePathCommunication', () => ({ usePathStoryBank: () => ({ data: storyData, isLoading: false, isError: false, save: state.save }), openCommunicationFile: vi.fn() }));
const path: StudentPathway = { id: 'path', name: 'Employment', typeName: 'Employment', typeCode: 'employment', state: 'available', description: '', modules: [], units: [], rounds: [] };
function open(value = path) { render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><StudentCommunicationView path={value} /></QueryClientProvider>); }
afterEach(() => { cleanup(); vi.clearAllMocks(); });
describe('student Employment communication', () => {
  it('reads only the selected pathway diagnostic and its professor-defined score feedback', async () => { open(); await screen.findByText('80%'); expect(state.rpc).toHaveBeenCalledWith('student_path_diagnostics'); expect(screen.getByText(content.review.expert)).toBeInTheDocument(); });
  it('saves the five-part story against the professor question', async () => {
    open(); fireEvent.click(screen.getByRole('button', { name: /3\. Interview Story Bank/ }));
    for (const label of ['Context', 'Constraint', 'Decision', 'Outcome', 'What you would change']) fireEvent.change(screen.getByLabelText(label), { target: { value: `${label} answer` } });
    fireEvent.click(screen.getByRole('button', { name: 'Save story bank' }));
    await waitFor(() => expect(state.save).toHaveBeenCalledWith({ 'a362c6c6-a684-4735-9bc4-434ab486752f': { context: 'Context answer', constraint: 'Constraint answer', decision: 'Decision answer', outcome: 'Outcome answer', change: 'What you would change answer' } }));
  });
  it('does not expose this experience for other pathway types', () => { open({ ...path, typeCode: 'academic' }); expect(screen.queryByRole('navigation')).not.toBeInTheDocument(); expect(state.rpc).not.toHaveBeenCalled(); });
  it('keeps the communication content locked during diagnostic review', () => { open({ ...path, state: 'under_review' }); expect(screen.queryByRole('navigation')).not.toBeInTheDocument(); expect(state.rpc).not.toHaveBeenCalled(); });
});
