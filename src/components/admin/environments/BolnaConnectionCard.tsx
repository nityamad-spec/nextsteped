import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { PhoneCall, RefreshCw } from 'lucide-react';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';

export default function BolnaConnectionCard() {
  const client = useQueryClient();
  const [testing, setTesting] = useState(false);
  const { data, isLoading } = useQuery({ queryKey: ['provider-connection', 'bolna'], queryFn: async () => {
    const { data, error } = await supabase.from('provider_connections').select('*').eq('provider', 'bolna').maybeSingle();
    if (error) throw error; return data;
  } });
  const test = async () => {
    setTesting(true);
    const { data: result, error } = await supabase.functions.invoke('bolna-handshake', { body: {} });
    setTesting(false);
    if (error) { const details = error instanceof FunctionsHttpError ? await error.context.text() : error.message; toast.error(`Test failed: ${details}`); }
    else if (result?.status === 'connected') toast.success('Bolna connected');
    else toast.error(result?.error ?? 'Bolna connection failed');
    await client.invalidateQueries({ queryKey: ['provider-connection', 'bolna'] });
  };
  const status = data?.status ?? 'not_connected';
  const summary = (data?.account_summary ?? null) as { email?: string | null; name?: string | null; account_id?: string | null; agent_count?: number | null } | null;
  const label = status === 'connected' ? 'Connected' : status === 'failed' ? 'Failed' : 'Not connected';
  return <section aria-label="Bolna connection" className="flex flex-wrap items-center gap-4 border rounded-lg p-4">
    <PhoneCall className="h-5 w-5 text-primary shrink-0" />
    <div className="flex-1 min-w-48 space-y-1">
      <div className="flex items-center gap-2"><h2 className="font-semibold">Bolna connection</h2><Badge variant={status === 'connected' ? 'default' : status === 'failed' ? 'destructive' : 'secondary'}>{isLoading ? 'Checking…' : label}</Badge></div>
      <p className="text-sm text-muted-foreground break-words">
        {status === 'connected' && summary ? `Account ${summary.email ?? summary.name ?? summary.account_id ?? (summary.agent_count != null ? `${summary.agent_count} agents` : 'verified')}` : status === 'failed' ? data?.last_error : 'Platform Bolna account for voice features (not used in the app yet).'}
        {data?.last_checked_at && ` · Last checked ${new Date(data.last_checked_at).toLocaleString()}`}
      </p>
    </div>
    <Button variant="outline" onClick={() => void test()} disabled={testing}><RefreshCw className={`mr-2 h-4 w-4 ${testing ? 'animate-spin' : ''}`} />{testing ? 'Testing…' : 'Test connection'}</Button>
  </section>;
}
