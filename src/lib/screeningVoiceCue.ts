import cue from "@/assets/next_question_cue.mp3.asset.json";

/** Speaks "Please move on to the next question." into the live call for the candidate. */
export interface VoiceCueChannel {
  /** Resolves true once the interviewer has been sent the whole spoken request. */
  play(): Promise<boolean>;
  setMuted(muted: boolean): void;
  close(): void;
}

type CallWithPeer = { peerConnection?: () => RTCPeerConnection | null | undefined };

/**
 * Routes the microphone through a mixer so a spoken request can be added to what the
 * interviewer hears. Returns null whenever that cannot be done safely; the call then keeps
 * the plain microphone and the candidate asks aloud instead.
 */
export async function openVoiceCueChannel(call: unknown): Promise<VoiceCueChannel | null> {
  let ctx: AudioContext | null = null;
  try {
    const pc = (call as CallWithPeer).peerConnection?.();
    const sender = pc?.getSenders().find((s) => s.track?.kind === "audio");
    const original = sender?.track;
    if (!sender || !original || typeof AudioContext === "undefined") return null;
    const audio = ctx = new AudioContext();
    const response = await fetch(cue.url);
    if (!response.ok) throw new Error("cue unavailable");
    const buffer = await audio.decodeAudioData(await response.arrayBuffer());
    await audio.resume();
    // A mixer that is not running would send silence instead of the candidate's voice.
    if (audio.state !== "running") throw new Error("audio blocked");
    const micGain = audio.createGain();
    const out = audio.createMediaStreamDestination();
    audio.createMediaStreamSource(new MediaStream([original])).connect(micGain).connect(out);
    const mixed = out.stream.getAudioTracks()[0];
    await sender.replaceTrack(mixed);

    let closed = false;
    const release = () => { mixed.stop(); void audio.close().catch(() => undefined); };
    // If the browser pauses the mixer mid-call, hand the plain microphone back at once.
    audio.onstatechange = () => {
      if (closed || audio.state === "running") return;
      closed = true;
      void sender.replaceTrack(original).catch(() => undefined);
      release();
    };

    return {
      play: () => new Promise<boolean>((resolve) => {
        if (closed || audio.state !== "running") return resolve(false);
        let done = false;
        const finish = (ok: boolean) => {
          if (done) return;
          done = true;
          clearTimeout(guard);
          if (!closed) micGain.gain.setValueAtTime(1, audio.currentTime);
          resolve(ok);
        };
        const guard = setTimeout(() => finish(false), buffer.duration * 1000 + 1500);
        try {
          const source = audio.createBufferSource();
          source.buffer = buffer;
          source.connect(out);
          source.onended = () => finish(true);
          // The interviewer hears only the request, not the candidate talking over it.
          micGain.gain.setValueAtTime(0, audio.currentTime);
          source.start();
        } catch { finish(false); }
      }),
      setMuted: (muted) => { original.enabled = !muted; },
      close: () => {
        if (closed) return;
        closed = true;
        audio.onstatechange = null;
        original.stop();
        release();
      },
    };
  } catch {
    void ctx?.close().catch(() => undefined);
    return null;
  }
}
