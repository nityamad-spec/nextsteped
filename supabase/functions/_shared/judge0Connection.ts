export function judge0ConnectionSettings(rawHost: string, key: string) {
  const trimmed = rawHost.trim().replace(/\/+$/, '');
  const url = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new Error('Invalid Judge0 host configuration.');
  }
  const rapidApi = url.hostname.endsWith('.rapidapi.com');
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (rapidApi) {
    headers['X-RapidAPI-Key'] = key;
    headers['X-RapidAPI-Host'] = url.hostname;
  } else headers['X-Auth-Token'] = key;
  return { base: `${url.origin}${url.pathname === '/' ? '' : url.pathname}`, host: url.hostname, rapidApi, headers };
}

export async function probeJudge0(rawHost: string, key: string, request: typeof fetch = fetch) {
  const settings = judge0ConnectionSettings(rawHost, key);
  const checkStatus = (status: number) => {
    if (status === 401 || status === 403) throw new Error('Judge0 rejected the configured credentials.');
    if (status === 429) throw new Error('Judge0 request quota reached. Try again later.');
    throw new Error(`Judge0 returned HTTP ${status}.`);
  };
  // Self-hosted language lists may be public, so verify the token separately.
  if (!settings.rapidApi) {
    const auth = await request(`${settings.base}/authenticate`, { method: 'POST', headers: settings.headers, redirect: 'error', signal: AbortSignal.timeout(10000) });
    await auth.body?.cancel();
    if (!auth.ok) checkStatus(auth.status);
  }
  const response = await request(`${settings.base}/languages`, { headers: settings.headers, redirect: 'error', signal: AbortSignal.timeout(10000) });
  if (!response.ok) {
    await response.body?.cancel();
    checkStatus(response.status);
  }
  const languages: unknown = await response.json();
  if (!Array.isArray(languages) || !languages.length || !languages.every(item => item && typeof item.id === 'number' && typeof item.name === 'string')) {
    throw new Error('Judge0 returned an unexpected language list.');
  }
  return { host: settings.host, language_count: languages.length, connection_type: settings.rapidApi ? 'RapidAPI' : 'Self-hosted' };
}