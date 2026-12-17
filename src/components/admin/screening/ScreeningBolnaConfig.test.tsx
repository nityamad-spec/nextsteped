import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, expect, it, vi } from 'vitest';
import ScreeningBolnaConfig from './ScreeningBolnaConfig';

const mocks = vi.hoisted(() => ({ invoke: vi.fn(), toast: vi.fn(), saved: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke: mocks.invoke } } }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: mocks.toast }) }));
const sets = [1, 2, 3, 4].map(n => ({ id: `set_${n}`, label: `Set ${n}` }));
const config = { agentName: 'Interviewer', welcomeMessage: 'Hello', agentPrompt: 'Custom instructions', agentId: 'one', agents: { set_1: 'one', set_2: 'two', set_3: 'three', set_4: 'four' } };
function setup(editable = true) {
  return render(<QueryClientProvider client={new QueryClient()}><ScreeningBolnaConfig sectionId="section" title="Voice" config={config} sets={sets} activeSetId="set_2" onActiveSetChange={vi.fn()} editable={editable} onSaved={mocks.saved} /></QueryClientProvider>);
}
beforeEach(() => { vi.clearAllMocks(); mocks.invoke.mockImplementation(async (_, { body }) => ({ data: { agents: body.agents }, error: null })); });

it('saves four independent links without syncing prompts and keeps the replacement after refresh', async () => {
  const view = setup();
  fireEvent.change(screen.getByLabelText('Set 2 Agent ID'), { target: { value: 'replacement-two' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save agent links' }));
  await waitFor(() => expect(mocks.saved).toHaveBeenCalledOnce());
  expect(mocks.invoke).toHaveBeenCalledExactlyOnceWith('grade-screening-attempt', { body: { action: 'save_agents', section_id: 'section', agents: { ...config.agents, set_2: 'replacement-two' } } });
  view.unmount();
  render(<QueryClientProvider client={new QueryClient()}><ScreeningBolnaConfig sectionId="section" title="Voice" config={{ ...config, agents: { ...config.agents, set_2: 'replacement-two' } }} sets={sets} activeSetId="set_2" onActiveSetChange={vi.fn()} editable onSaved={mocks.saved} /></QueryClientProvider>);
  expect(screen.getByLabelText('Set 2 Agent ID')).toHaveValue('replacement-two');
  expect(screen.queryByLabelText('Set 1 Agent ID')).not.toBeInTheDocument();
});
it('sends the edited ID for each set on explicit sync instead of the first-set ID', async () => {
  setup();
  fireEvent.change(screen.getByLabelText('Set 2 Agent ID'), { target: { value: 'new-two' } });
  fireEvent.click(screen.getByRole('button', { name: 'Create / Sync Bolna Agent' }));
  await waitFor(() => expect(mocks.saved).toHaveBeenCalledOnce());
  expect(mocks.invoke.mock.calls[0][1].body).toMatchObject({ action: 'sync_agent', agents: { ...config.agents, set_2: 'new-two' } });
  expect(screen.getByLabelText('Set 2 Agent ID')).toHaveValue('new-two');
});
it('retains edited links if saving fails', async () => {
  mocks.invoke.mockResolvedValue({ data: { error: 'Locked' }, error: null });
  setup();
  fireEvent.change(screen.getByLabelText('Set 2 Agent ID'), { target: { value: 'new-two' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save agent links' }));
  await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Could not save agent links' })));
  expect(screen.getByLabelText('Set 2 Agent ID')).toHaveValue('new-two');
  expect(mocks.saved).not.toHaveBeenCalled();
});
it('refuses duplicate IDs and invalid IDs, and permits an explicit unlink', async () => {
  setup();
  fireEvent.change(screen.getByLabelText('Set 2 Agent ID'), { target: { value: 'one' } });
  expect(screen.getByRole('button', { name: 'Save agent links' })).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Set 2 Agent ID'), { target: { value: 'bad id!' } });
  expect(screen.getByRole('button', { name: 'Save agent links' })).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Set 2 Agent ID'), { target: { value: '' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save agent links' }));
  await waitFor(() => expect(mocks.saved).toHaveBeenCalledOnce());
  expect(mocks.invoke.mock.calls[0][1].body.agents.set_2).toBeNull();
});
it('keeps published-test agent settings locked', () => {
  setup(false);
  expect(screen.getByLabelText('Set 2 Agent ID')).toBeDisabled();
  expect(screen.queryByRole('button', { name: 'Save agent links' })).not.toBeInTheDocument();
});
it('follows the selected set and retains each unsaved ID when switching back', async () => {
  const client = new QueryClient();
  const show = (activeSetId: string) => <QueryClientProvider client={client}><ScreeningBolnaConfig sectionId="section" title="Voice" config={config} sets={sets} activeSetId={activeSetId} onActiveSetChange={vi.fn()} editable onSaved={mocks.saved} /></QueryClientProvider>;
  const view = render(show('set_1'));
  fireEvent.change(screen.getByLabelText('Set 1 Agent ID'), { target: { value: 'edited-one' } });
  view.rerender(show('set_3'));
  expect(screen.queryByLabelText('Set 1 Agent ID')).not.toBeInTheDocument();
  expect(screen.getByLabelText('Set 3 Agent ID')).toHaveValue('three');
  fireEvent.change(screen.getByLabelText('Set 3 Agent ID'), { target: { value: 'edited-three' } });
  view.rerender(show('set_1'));
  expect(screen.getByLabelText('Set 1 Agent ID')).toHaveValue('edited-one');
  fireEvent.click(screen.getByRole('button', { name: 'Save agent links' }));
  await waitFor(() => expect(mocks.saved).toHaveBeenCalledOnce());
  expect(mocks.invoke.mock.calls[0][1].body.agents).toEqual({ ...config.agents, set_1: 'edited-one', set_3: 'edited-three' });
});