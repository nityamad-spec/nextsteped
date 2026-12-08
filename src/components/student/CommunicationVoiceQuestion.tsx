import { useEffect, useRef, useState } from 'react';
import { Download, Mic, Square, Volume2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { CommunicationQuestion } from '@/lib/pathCommunication';
export default function CommunicationVoiceQuestion({ question, index }: { question: CommunicationQuestion; index: number }) {
  const [recording, setRecording] = useState(false);
  const [remaining, setRemaining] = useState(question.seconds);
  const [audio, setAudio] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [starting, setStarting] = useState(false);
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; if (recorder.current?.state === 'recording') recorder.current.stop(); stream.current?.getTracks().forEach(track => track.stop()); window.speechSynthesis?.cancel(); }; }, []);
  useEffect(() => () => { if (audio) URL.revokeObjectURL(audio); }, [audio]);
  useEffect(() => { if (!recording) return; const timer = window.setInterval(() => setRemaining(value => Math.max(0, value - 1)), 1000); return () => window.clearInterval(timer); }, [recording]);
  useEffect(() => { if (recording && remaining === 0 && recorder.current?.state === 'recording') recorder.current.stop(); }, [recording, remaining]);
  async function start() {
    setError(''); setStarting(true);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') { setError('Voice recording is unavailable in this browser. Try Chrome or Edge with microphone access.'); setStarting(false); return; }
    try {
      const media = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!alive.current) { media.getTracks().forEach(t => t.stop()); return; }
      stream.current = media;
      const capture = new MediaRecorder(media);
      recorder.current = capture;
      const chunks: Blob[] = [];
      capture.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
      capture.onstop = () => { media.getTracks().forEach(t => t.stop()); if (!alive.current) return; setRecording(false); if (chunks.length) setAudio(URL.createObjectURL(new Blob(chunks, { type: capture.mimeType }))); else setError('No audio was captured. Check your microphone and try again.'); };
      capture.onerror = () => { media.getTracks().forEach(t => t.stop()); if (alive.current) { setRecording(false); setError('Recording failed. Please check your microphone.'); } };
      setRemaining(question.seconds); capture.start(); setRecording(true);
    } catch { setError('Microphone access was denied or unavailable. Allow microphone access and try again.'); stream.current?.getTracks().forEach(t => t.stop()); }
    finally { if (alive.current) setStarting(false); }
  }
  return <article className="space-y-4 rounded-lg border p-5"><div className="flex flex-wrap items-start justify-between gap-3"><h3 className="min-w-0 flex-1 whitespace-pre-wrap break-words font-semibold">{index + 1}. {question.prompt}</h3><span className="tabular-nums text-sm text-muted-foreground">{Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, '0')}</span></div>{question.guidance && <p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">{question.guidance}</p>}<div className="flex flex-wrap gap-2"><Button variant="outline" disabled={recording || starting} onClick={() => { if ('speechSynthesis' in window) { window.speechSynthesis.cancel(); window.speechSynthesis.speak(new SpeechSynthesisUtterance(question.prompt)); } else setError('Reading aloud is unavailable in this browser.'); }}><Volume2 />Hear question</Button>{recording ? <Button variant="destructive" onClick={() => { if (recorder.current?.state === 'recording') recorder.current.stop(); }}><Square />Stop recording</Button> : <Button disabled={starting} onClick={() => void start()}><Mic />{starting ? 'Opening microphone…' : audio ? 'Record again' : 'Record response'}</Button>}</div>{recording && <p role="status" className="text-sm font-medium">Recording…</p>}{error && <p role="alert" className="text-sm text-destructive">{error}</p>}{audio && <div className="space-y-3"><audio controls src={audio} className="w-full" /><Button variant="outline" asChild><a href={audio} download={`mock-${question.id}.webm`}><Download />Download response</a></Button><p className="text-xs text-muted-foreground">This recording stays in this session. Download it to keep a copy. No evaluation has been submitted.</p></div>}</article>;
}
