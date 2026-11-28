// Воспроизведение звука участников напрямую через <audio> + Web Audio (для усиления >100% и анализа уровня).
// В Electron 37 / Chromium 138 удалённый WebRTC MediaStreamTrack надёжно воспроизводится через <audio>.
import type { Source } from './protocol';

interface Entry {
  userId: string;
  source: Source;
  el: HTMLAudioElement;
  node: MediaStreamAudioSourceNode | null;
  gain: GainNode | null;
  analyser: AnalyserNode | null;
}

export type VolumeFn = (userId: string, source: Source) => number;

export class AudioOut {
  private readonly entries = new Map<string, Entry>();
  private volume: VolumeFn = () => 1;
  private sinkId = '';

  constructor(private readonly ctx: AudioContext) {}

  add(key: string, userId: string, source: Source, track: MediaStreamTrack) {
    this.remove(key);
    const stream = new MediaStream([track]);
    const el = document.createElement('audio');
    el.autoplay = true;
    el.playsInline = true;
    el.srcObject = stream;

    const vol = Math.max(0, this.volume(userId, source));
    // Базовая громкость через <audio> (0..1), а если выкрутили выше 100% (до 200%) — добиваем через GainNode
    el.muted = vol === 0;
    el.volume = Math.min(1, vol);

    if (this.sinkId && 'setSinkId' in el) {
      void (el as HTMLAudioElement & { setSinkId: (id: string) => Promise<void> })
        .setSinkId(this.sinkId)
        .catch(() => undefined);
    }

    void el.play().catch(() => undefined);

    let node: MediaStreamAudioSourceNode | null = null;
    let gain: GainNode | null = null;
    let analyser: AnalyserNode | null = null;

    try {
      node = this.ctx.createMediaStreamSource(stream);
      analyser = this.ctx.createAnalyser();
      analyser.fftSize = 512;
      node.connect(analyser);

      // Дополнительное усиление, только если громкость участника выставлена выше 100%
      if (vol > 1) {
        gain = this.ctx.createGain();
        gain.gain.value = vol - 1;
        node.connect(gain).connect(this.ctx.destination);
      }
    } catch {
      /* основной звук уже идёт через <audio> */
    }

    this.entries.set(key, { userId, source, el, node, gain, analyser });
  }

  remove(key: string) {
    const e = this.entries.get(key);
    if (!e) return;
    this.entries.delete(key);
    try {
      e.node?.disconnect();
      e.gain?.disconnect();
      e.analyser?.disconnect();
    } catch {
      /* ignore */
    }
    e.el.pause();
    e.el.srcObject = null;
  }

  private buf = new Float32Array(512);

  /** Громкость принятого звука (RMS, 0..1) или null, если такого трека нет */
  level(key: string): number | null {
    const e = this.entries.get(key);
    if (!e || !e.analyser) return null;
    e.analyser.getFloatTimeDomainData(this.buf);
    let sum = 0;
    for (let i = 0; i < this.buf.length; i++) sum += this.buf[i] * this.buf[i];
    return Math.sqrt(sum / this.buf.length);
  }

  setVolumes(fn: VolumeFn) {
    this.volume = fn;
    for (const e of this.entries.values()) {
      const vol = Math.max(0, fn(e.userId, e.source));
      e.el.muted = vol === 0;
      e.el.volume = Math.min(1, vol);

      if (vol > 1 && e.node) {
        if (!e.gain) {
          try {
            e.gain = this.ctx.createGain();
            e.node.connect(e.gain).connect(this.ctx.destination);
          } catch {
            /* ignore */
          }
        }
        e.gain?.gain.setTargetAtTime(vol - 1, this.ctx.currentTime, 0.02);
      } else if (e.gain) {
        e.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.02);
      }
    }
  }

  async setSink(deviceId: string) {
    const id = deviceId && deviceId !== 'default' ? deviceId : '';
    this.sinkId = id;
    for (const e of this.entries.values()) {
      if ('setSinkId' in e.el) {
        await (e.el as HTMLAudioElement & { setSinkId: (id: string) => Promise<void> }).setSinkId(id).catch(() => undefined);
      }
    }
    const ctx = this.ctx as AudioContext & { setSinkId?: (id: string) => Promise<void>; sinkId?: string };
    if (ctx.setSinkId && (ctx.sinkId ?? '') !== id) {
      await ctx.setSinkId(id).catch(() => undefined);
    }
  }

  clear() {
    for (const k of [...this.entries.keys()]) this.remove(k);
  }
}
