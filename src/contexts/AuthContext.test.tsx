import { act, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const auth = vi.hoisted(() => ({
  listener: null as null | ((event: string, session: unknown) => void),
  getSession: vi.fn(),
  getUser: vi.fn(),
}));
vi.mock('@/lib/authBypass', () => ({ AUTH_BYPASS: false, BYPASS_ADMIN_EMAIL: '', BYPASS_ADMIN_PASSWORD: '' }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    auth: {
      onAuthStateChange: (callback: (event: string, session: unknown) => void) => { auth.listener = callback; return { data: { subscription: { unsubscribe: vi.fn() } } }; },
      getSession: auth.getSession,
      getUser: auth.getUser,
      signOut: vi.fn(),
    },
  },
}));

import { AuthProvider, useAuth } from './AuthContext';

const live = { access_token: 'held-token', expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: 'u1', email: 'admin@example.com' } };
function Who() { const { user } = useAuth(); return <p>{user ? `in:${user.email}` : 'out'}</p>; }
async function signedIn() {
  auth.getSession.mockResolvedValue({ data: { session: live } });
  render(<AuthProvider><Who /></AuthProvider>);
  await screen.findByText('in:admin@example.com');
}

describe('Unexpected sign-out while the access token has not expired', () => {
  beforeEach(() => vi.clearAllMocks());

  it('signs the user out when the server no longer accepts the session', async () => {
    auth.getUser.mockResolvedValue({ data: { user: null }, error: { status: 403, message: 'Session not found' } });
    await signedIn();
    act(() => auth.listener!('SIGNED_OUT', null));
    await screen.findByText('out');
    expect(auth.getUser).toHaveBeenCalledWith('held-token');
  });

  it('keeps the user signed in when the server still accepts the session', async () => {
    auth.getUser.mockResolvedValue({ data: { user: live.user }, error: null });
    await signedIn();
    act(() => auth.listener!('SIGNED_OUT', null));
    await waitFor(() => expect(auth.getUser).toHaveBeenCalledTimes(1));
    expect(screen.getByText('in:admin@example.com')).toBeInTheDocument();
  });

  it('keeps the user signed in when the check cannot reach the server', async () => {
    auth.getUser.mockResolvedValue({ data: { user: null }, error: { status: 0, message: 'Failed to fetch' } });
    await signedIn();
    act(() => auth.listener!('SIGNED_OUT', null));
    await waitFor(() => expect(auth.getUser).toHaveBeenCalledTimes(1));
    expect(screen.getByText('in:admin@example.com')).toBeInTheDocument();
  });
});
