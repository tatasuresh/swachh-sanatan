import { describe, expect, it } from 'vitest';
import { encodeWav } from './audio';

describe('WAV encoder for Wispr Flow', () => {
  it('writes a 16 kHz mono PCM16 header and samples', async () => {
    const samples = new Float32Array([0, 0.5, -0.5, 1, -1]);
    const blob = encodeWav(samples, 16000);
    const v = new DataView(await blob.arrayBuffer());
    const tag = (o: number) => String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3));
    expect(tag(0)).toBe('RIFF');
    expect(tag(8)).toBe('WAVE');
    expect(v.getUint16(22, true)).toBe(1); // mono
    expect(v.getUint32(24, true)).toBe(16000);
    expect(v.getUint16(34, true)).toBe(16); // bits per sample
    expect(v.getUint32(40, true)).toBe(samples.length * 2);
    expect(v.getInt16(44 + 2 * 3, true)).toBe(0x7fff);
    expect(v.getInt16(44 + 2 * 4, true)).toBe(-0x8000);
  });
});
