import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Code2, RefreshCw } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';

export default function Judge0ConnectionCard() {
  const client = useQueryClient();
  const [testing, setTesting] = useState(false);
  const { data, isLoading, error: loadError } = useQuery({ queryKey: ['provider-connection', 'judge0'], queryFn: async () => {
    const { data, error } = await supabase.from('provider_connections').select('*').eq('provider', 'judge0').maybeSingle();
    if (error) throw error;
    return data;
  } });
  const test = async () => {
    if (testing) return;
    setTesting(true);
    try {
      const { data: result, error } = await supabase.functions.invoke('judge0-handshake', { body: {} });
      if (error) throw new Error('Could not test Judge0. Check your admin session and try again.');
      if (result?.status === 'connected') toast.success('Judge0 connected');
      else toast.error(result?.error ?? 'Judge0 connection failed');
      await client.invalidateQueries({ queryKey: ['provider-connection', 'judge0'] });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Judge0 connection test failed.');
    } finally { setTesting(false); }
  };
  const status = data?.status ?? 'not_connected';
  const summary = data?.account_summary as { host?: string; language_count?: number; connection_type?: string } | null;
  const label = status === 'connected' ? 'Connected' : status === 'failed' ? 'Failed' : 'Not connected';
  return <section aria-label="Judge0 connection" className="flex flex-wrap items-center gap-4 border rounded-lg p-4">
    <Code2 className="h-5 w-5 text-primary shrink-0" />
    <div className="flex-1 min-w-0 basis-48 space-y-1">
      <div className="flex flex-wrap items-center gap-2"><h2 className="font-semibold">Judge0 connection</h2><Badge variant={status === 'connected' ? 'default' : status === 'failed' ? 'destructive' : 'secondary'}>{isLoading ? 'Checking…' : loadError ? 'Unavailable' : label}</Badge></div>
      <p className="text-sm text-muted-foreground break-words">
        {loadError ? 'Could not load the saved connection status.' : status === 'connected' && summary ? `${summary.host ?? 'Host verified'} · ${summary.connection_type ?? 'Judge0'}${summary.language_count != null ? ` · ${summary.language_count} languages` : ''}` : status === 'failed' ? data?.last_error : 'Platform Judge0 service for code execution.'}
        {data?.last_checked_at && ` · Last checked ${new Date(data.last_checked_at).toLocaleString()}`}
      </p>
    </div>
    <Button variant="outline" onClick={() => void test()} disabled={testing}><RefreshCw className={`mr-2 h-4 w-4 ${testing ? 'animate-spin' : ''}`} />{testing ? 'Testing…' : 'Test connection'}</Button>
  </section>;
}