import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Tables } from '@/integrations/supabase/types';
import TemplatePreviewDialog from './TemplatePreviewDialog';

const template: Tables<'global_environment_templates'> = {
  id: 'template-1', title: 'ML (GPU)', slug: 'ml-gpu', category: 'external',
  description: null, integration_config: { provider: 'runpod', secret_ref: 'RUNPOD_API_KEY' },
  is_active: true, created_by: null, created_at: '', updated_at: '',
};
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('Local-only template preview', () => {
  it('simulates start, restart and stop without network execution', () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    render(<TemplatePreviewDialog template={template} onClose={vi.fn()} />);
    const status = () => screen.getByRole('status').getAttribute('data-preview-status');
    expect(status()).toBe('standby');
    expect(screen.getByRole('button', { name: 'Restart' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Start preview' }));
    expect(status()).toBe('running');
    expect(screen.getByRole('button', { name: 'Start preview' })).toBeDisabled();
    expect(screen.getByRole('textbox')).toBeEnabled();
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'print("hello")' } });
    fireEvent.click(screen.getByRole('button', { name: 'Restart' }));
    expect(status()).toBe('running');
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
    expect(status()).toBe('stopped');
    expect(screen.getByRole('textbox')).toBeDisabled();
    expect(fetch).not.toHaveBeenCalled();
    expect(template.integration_config).toEqual({ provider: 'runpod', secret_ref: 'RUNPOD_API_KEY' });
  });

  it('discards simulation state when the modal closes and reopens', () => {
    const onClose = vi.fn();
    const first = render(<TemplatePreviewDialog template={template} onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: 'Start preview' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close preview' }));
    expect(onClose).toHaveBeenCalledOnce();
    first.unmount();
    render(<TemplatePreviewDialog template={template} onClose={onClose} />);
    expect(screen.getByRole('status').getAttribute('data-preview-status')).toBe('standby');
    expect(screen.getByRole('textbox')).toHaveValue('');
  });
});