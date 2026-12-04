import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { PlugZap, RefreshCw } from 'lucide-react';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';

export default function RunPodConnectionCard() {
  const client = useQueryClient();
  const [testing, setTesting] = useState(false);
  const { data, isLoading } = useQuery({ queryKey: ['provider-connection', 'runpod'], queryFn: async () => {
    const { data, error } = await supabase.from('provider_connections').select('*').eq('provider', 'runpod').maybeSingle();
    if (error) throw error; return data;
  } });
  const test = async () => {
    setTesting(true);
    const { data: result, error } = await supabase.functions.invoke('runpod-handshake', { body: {} });
    setTesting(false);
    if (error) { const details = error instanceof FunctionsHttpError ? await error.context.text() : error.message; toast.error(`Test failed: ${details}`); }
    else if (result?.status === 'connected') toast.success('RunPod connected');
    else toast.error(result?.error ?? 'RunPod connection failed');
    await client.invalidateQueries({ queryKey: ['provider-connection', 'runpod'] });
  };
  const status = data?.status ?? 'not_connected';
  const summary = (data?.account_summary ?? null) as { email?: string | null; account_id?: string } | null;
  const label = status === 'connected' ? 'Connected' : status === 'failed' ? 'Failed' : 'Not connected';
  return <section aria-label="RunPod connection" className="flex flex-wrap items-center gap-4 border rounded-lg p-4">
    <PlugZap className="h-5 w-5 text-primary shrink-0" />
    <div className="flex-1 min-w-48 space-y-1">
      <div className="flex items-center gap-2"><h2 className="font-semibold">RunPod connection</h2><Badge variant={status === 'connected' ? 'default' : status === 'failed' ? 'destructive' : 'secondary'}>{isLoading ? 'Checking…' : label}</Badge></div>
      <p className="text-sm text-muted-foreground break-words">
        {status === 'connected' && summary ? `Account ${summary.email ?? summary.account_id}` : status === 'failed' ? data?.last_error : 'Platform RunPod account used by RunPod templates.'}
        {data?.last_checked_at && ` · Last checked ${new Date(data.last_checked_at).toLocaleString()}`}
      </p>
    </div>
    <Button variant="outline" onClick={() => void test()} disabled={testing}><RefreshCw className={`mr-2 h-4 w-4 ${testing ? 'animate-spin' : ''}`} />{testing ? 'Testing…' : 'Test connection'}</Button>
  </section>;
}
