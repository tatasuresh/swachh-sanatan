/**
 * Microphone capture with simple voice-activity detection, converted to the
 * 16 kHz mono PCM16 WAV that the Wispr Flow API expects.
 */

export type Recording = { wavBase64: string; durationMs: number; hadSpeech: boolean };

export type RecorderHandle = {
  stop: () => void; // finish and transcribe
  cancel: () => void; // discard
  level: () => number; // 0..1 current input level, for the waveform
};

export async function startRecording(opts: {
  onDone: (r: Recording | null) => void;
  onError: (e: Error) => void;
  maxMs?: number;
  silenceMs?: number;
  noSpeechMs?: number;
}): Promise<RecorderHandle> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
  const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
  const src = ctx.createMediaStreamSource(stream);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 1024;
  src.connect(analyser);
  const buf = new Float32Array(analyser.fftSize);

  const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find((m) => (window as any).MediaRecorder?.isTypeSupported?.(m)) || '';
  const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);

  const started = performance.now();
  let lastVoice = started;
  let hadSpeech = false;
  let cancelled = false;
  let current = 0;
  let noise = 0.01;
  let timer = 0;

  const cleanup = () => {
    window.clearInterval(timer);
    stream.getTracks().forEach((t) => t.stop());
    ctx.close().catch(() => {});
  };

  const tick = () => {
    analyser.getFloatTimeDomainData(buf);
    let sum = 0;
    for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
    const rms = Math.sqrt(sum / buf.length);
    current = Math.min(1, rms * 8);
    const now = performance.now();
    // adaptive threshold: a little above the background noise floor
    if (!hadSpeech && now - started < 600) noise = Math.max(noise, rms);
    const threshold = Math.max(0.015, noise * 2.2);
    if (rms > threshold) {
      lastVoice = now;
      if (now - started > 200) hadSpeech = true;
    }
    const elapsed = now - started;
    if (elapsed > (opts.maxMs ?? 30000)) return finish();
    if (hadSpeech && now - lastVoice > (opts.silenceMs ?? 1500)) return finish();
    if (!hadSpeech && elapsed > (opts.noSpeechMs ?? 8000)) return finish();
  };

  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    if (rec.state !== 'inactive') rec.stop();
  };

  rec.onstop = async () => {
    cleanup();
    if (cancelled) return;
    if (!hadSpeech) return opts.onDone(null);
    try {
      const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
      const wav = await toWav16k(blob);
      opts.onDone({ wavBase64: await toBase64(wav), durationMs: performance.now() - started, hadSpeech });
    } catch (e) {
      opts.onError(e as Error);
    }
  };

  rec.start(250);
  timer = window.setInterval(tick, 60);
  return {
    stop: finish,
    cancel: () => {
      cancelled = true;
      finish();
      cleanup();
    },
    level: () => current,
  };
}

async function toWav16k(blob: Blob): Promise<Blob> {
  const ab = await blob.arrayBuffer();
  const tmp = new (window.AudioContext || (window as any).webkitAudioContext)();
  const decoded = await tmp.decodeAudioData(ab);
  tmp.close().catch(() => {});
  const rate = 16000;
  const offline = new OfflineAudioContext(1, Math.max(1, Math.ceil(decoded.duration * rate)), rate);
  const s = offline.createBufferSource();
  s.buffer = decoded;
  s.connect(offline.destination);
  s.start();
  const rendered = await offline.startRendering();
  return encodeWav(rendered.getChannelData(0), rate);
}

export function encodeWav(samples: Float32Array, sampleRate: number): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buffer);
  const w = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF');
  v.setUint32(4, 36 + samples.length * 2, true);
  w(8, 'WAVE');
  w(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  w(36, 'data');
  v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const x = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true);
  }
  return new Blob([buffer], { type: 'audio/wav' });
}

export const toBase64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] || '');
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });

/** Shrink a camera photo to at most 1280px JPEG before upload. */
export async function compressImage(file: File, max = 1280): Promise<{ base64: string; dataUrl: string }> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => rej(new Error('Could not read image'));
      i.src = url;
    });
    const scale = Math.min(1, max / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * scale);
    c.height = Math.round(img.height * scale);
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    const dataUrl = c.toDataURL('image/jpeg', 0.82);
    return { dataUrl, base64: dataUrl.split(',')[1] };
  } finally {
    URL.revokeObjectURL(url);
  }
}
