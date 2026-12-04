import { assertEquals } from 'jsr:@std/assert@1';
const url = `${Deno.env.get('SUPABASE_URL') ?? Deno.env.get('VITE_SUPABASE_URL')}/functions/v1/bolna-handshake`;
Deno.test('refuses callers who are not signed in', async () => {
  const res = await fetch(url, { method: 'POST', body: '{}' });
  await res.body?.cancel();
  assertEquals(res.status, 401);
});
