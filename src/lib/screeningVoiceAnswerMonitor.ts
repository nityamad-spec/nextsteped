/** Monitors the existing microphone locally; never records, uploads or replaces its track. */
export async function openVoiceAnswerMonitor(call: unknown, onLevel: (speaking: boolean) => void): Promise<{ close(): void } | null> {
  let context: AudioContext | null = null;
  try {
    const pc = (call as { peerConnection?: () => RTCPeerConnection | null }).peerConnection?.();
    const track = pc?.getSenders().find(sender => sender.track?.kind === "audio")?.track;
    if (!track || typeof AudioContext === "undefined") return null;
    const audio = context = new AudioContext();
    await audio.resume();
    if (audio.state !== "running") throw new Error("audio monitor unavailable");
    const source = audio.createMediaStreamSource(new MediaStream([track]));
    const analyser = audio.createAnalyser();
    analyser.fftSize = 2048;
    source.connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    const timer = setInterval(() => {
      if (audio.state !== "running" || !track.enabled || track.readyState !== "live") return onLevel(false);
      analyser.getFloatTimeDomainData(samples);
      const rms = Math.sqrt(samples.reduce((total, sample) => total + sample * sample, 0) / samples.length);
      onLevel(rms > 0.015);
    }, 100);
    return { close: () => { clearInterval(timer); source.disconnect(); analyser.disconnect(); void audio.close().catch(() => undefined); } };
  } catch {
    void context?.close().catch(() => undefined);
    return null;
  }
}