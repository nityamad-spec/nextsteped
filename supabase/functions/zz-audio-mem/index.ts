// Temporary memory check; removed after one run.
import { streamChatCompletion } from 'npm:@lovable.dev/ai-gateway@0.3.6';
import { encodeBase64 } from 'jsr:@std/encoding@1/base64';
import { DELIVERY_AUDIO_INSTRUCTIONS, DELIVERY_AUDIO_MODEL, DELIVERY_AUDIO_SCHEMA } from '../_shared/screening-voice-audio.ts';
Deno.serve(async (req) => {
  if (req.headers.get('x-check') !== 'k7Qp2-memcheck-91x') return new Response('no', { status: 401 });
  try {
    const mb = 48, n = mb * 1024 * 1024, rate = 16000;
    const wav = new Uint8Array(44 + n); const v = new DataView(wav.buffer);
    const w = (o: number, s: string) => { for (let i = 0; i < s.length; i++) wav[o + i] = s.charCodeAt(i); };
    w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n, true);
    for (let i = 0; i < n / 2; i++) v.setInt16(44 + i * 2, Math.round(3000 * Math.sin(i * 0.05)), true);
    const blob = new Blob([wav]);
    const data = encodeBase64(await blob.arrayBuffer());
    const stream = await streamChatCompletion({ model: DELIVERY_AUDIO_MODEL, messages: [
      { role: 'system', content: DELIVERY_AUDIO_INSTRUCTIONS },
      { role: 'user', content: [{ type: 'text', text: JSON.stringify({ recordings: 1, questions: [{ question: 1, prompt: 'Tell me about yourself.' }], transcript: '' }) }, { type: 'input_audio', input_audio: { data, format: 'wav' } }] },
    ], response_format: { type: 'json_schema', json_schema: { name: 'delivery_review', strict: true, schema: DELIVERY_AUDIO_SCHEMA } } });
    let text = '';
    for await (const event of stream) text += event.choices?.[0]?.delta?.content ?? '';
    return new Response(JSON.stringify({ ok: true, bytes: wav.length, text }));
  } catch (e) { return new Response(JSON.stringify({ ok: false, error: e instanceof Error ? e.message : String(e) }), { status: 500 }); }
});
