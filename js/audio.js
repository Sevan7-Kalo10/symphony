// 多音色采样播放。每个乐器按最近的根音变调。
import { getInstrument } from "./instruments.js?v=13";

export class InstrumentBank {
  constructor() {
    this.ctx = null;
    this.buffers = new Map(); // instId -> Map(rootMidi -> AudioBuffer)
    this.pending = new Map();
  }

  getCtx() {
    if (!this.ctx) this.ctx = new AudioContext();
    return this.ctx;
  }

  async ensureCtx() {
    const ctx = this.getCtx();
    if (ctx.state === "suspended") {
      try { await ctx.resume(); } catch (e) { /* 等用户手势 */ }
    }
    return ctx;
  }

  async load(id, onProgress) {
    if (this.buffers.has(id)) return;
    if (this.pending.has(id)) return this.pending.get(id);
    const def = getInstrument(id);
    if (!def) throw new Error("未知乐器: " + id);
    const ctx = this.getCtx();
    const roots = Object.keys(def.roots);
    const map = new Map();
    let done = 0;
    const task = Promise.all(roots.map(async (root) => {
      const res = await fetch(def.path + def.roots[root]);
      if (!res.ok) throw new Error(`${def.name} 采样下载失败 (${res.status})`);
      const buf = await ctx.decodeAudioData(await res.arrayBuffer());
      map.set(Number(root), buf);
      done += 1;
      if (onProgress) onProgress(id, done, roots.length);
    })).then(() => {
      this.buffers.set(id, map);
    }).finally(() => this.pending.delete(id));
    this.pending.set(id, task);
    return task;
  }

  async loadAll(ids, onProgress) {
    for (const id of ids) await this.load(id, onProgress);
  }

  nearestRoot(id, midi) {
    const map = this.buffers.get(id);
    if (!map) return null;
    let best = null;
    for (const root of map.keys()) {
      if (best === null || Math.abs(root - midi) < Math.abs(best - midi)) best = root;
    }
    return best;
  }

  scheduleNote(ctx, dest, note, instId, secPerBeat, startTime, fromBeat) {
    const beginInTrack = Math.max(0, note.start - fromBeat);
    const when = startTime + beginInTrack * secPerBeat;
    const durSec = (note.dur - Math.max(0, fromBeat - note.start)) * secPerBeat;
    if (durSec <= 0) return null;

    const root = this.nearestRoot(instId, note.pitch);
    if (root === null) return null;
    const buffer = this.buffers.get(instId).get(root);
    if (!buffer) return null;

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = Math.pow(2, (note.pitch - root) / 12);
    const gain = ctx.createGain();
    gain.gain.value = note.vel ?? 0.8;
    src.connect(gain).connect(dest);
    src.start(when);
    src.stop(when + durSec + 0.08);
    return src;
  }

  scheduleTrack(ctx, dest, track, secPerBeat, startTime, fromBeat) {
    const out = [];
    for (const n of track.notes) {
      const src = this.scheduleNote(ctx, dest, n, track.instrument, secPerBeat, startTime, fromBeat);
      if (src) out.push(src);
    }
    return out;
  }
}

export function audibleTracks(tracks) {
  const anySolo = tracks.some((t) => t.solo);
  return tracks.filter((t) => (anySolo ? t.solo : !t.mute));
}

export class Player {
  constructor(bank) {
    this.bank = bank;
    this.sources = [];
    this.startCtxTime = 0;
    this.startBeat = 0;
    this.playing = false;
  }

  async play(tracks, tempo, fromBeat) {
    const ctx = await this.bank.ensureCtx();
    this.stop();
    this.playing = true;
    this.startBeat = fromBeat;
    this.startCtxTime = ctx.currentTime + 0.06;
    const secPerBeat = 60 / tempo;
    this.sources = [];

    // 总音量 + 限幅：和弦堆叠时不至于爆掉
    const master = ctx.createGain();
    master.gain.value = 0.22;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -6;
    limiter.knee.value = 3;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.2;
    master.connect(limiter).connect(ctx.destination);
    this.master = master;

    for (const t of audibleTracks(tracks)) {
      this.sources.push(...this.bank.scheduleTrack(ctx, master, t, secPerBeat, this.startCtxTime, fromBeat));
    }
  }

  stop() {
    for (const s of this.sources) {
      try { s.stop(); } catch (e) { /* 已结束 */ }
    }
    this.sources = [];
    this.playing = false;
  }

  positionBeat(tempo) {
    if (!this.playing) return this.startBeat;
    const elapsed = Math.max(0, this.bank.ctx.currentTime - this.startCtxTime);
    return this.startBeat + elapsed * tempo / 60;
  }
}

export function encodeWav(buffer) {
  const channels = buffer.numberOfChannels;
  const frames = buffer.length;
  const sampleRate = buffer.sampleRate;
  const bytesPerSample = 2;
  const blockAlign = channels * bytesPerSample;
  const dataSize = frames * blockAlign;
  const out = new ArrayBuffer(44 + dataSize);
  const view = new DataView(out);
  let p = 0;

  const writeString = (s) => {
    for (const ch of s) view.setUint8(p, ch.charCodeAt(0)), p += 1;
  };

  writeString("RIFF");
  view.setUint32(p, 36 + dataSize, true); p += 4;
  writeString("WAVE");
  writeString("fmt ");
  view.setUint32(p, 16, true); p += 4;
  view.setUint16(p, 1, true); p += 2;
  view.setUint16(p, channels, true); p += 2;
  view.setUint32(p, sampleRate, true); p += 4;
  view.setUint32(p, sampleRate * blockAlign, true); p += 4;
  view.setUint16(p, blockAlign, true); p += 2;
  view.setUint16(p, 16, true); p += 2;
  writeString("data");
  view.setUint32(p, dataSize, true); p += 4;

  const data = [];
  for (let c = 0; c < channels; c += 1) data.push(buffer.getChannelData(c));
  for (let i = 0; i < frames; i += 1) {
    for (let c = 0; c < channels; c += 1) {
      const s = Math.max(-1, Math.min(1, data[c][i]));
      view.setInt16(p, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      p += 2;
    }
  }
  return new Blob([out], { type: "audio/wav" });
}

export async function renderWav(bank, tracks, tempo) {
  const notes = tracks.flatMap((t) => t.notes);
  if (!notes.length) throw new Error("没有音符");
  const endBeat = Math.max(...notes.map((n) => n.start + n.dur), 4);
  const seconds = endBeat * 60 / tempo + 2;
  const sampleRate = 44100;
  const octx = new OfflineAudioContext(2, Math.ceil(seconds * sampleRate), sampleRate);
  const master = octx.createGain();
  master.gain.value = 0.3;
  const limiter = octx.createDynamicsCompressor();
  limiter.threshold.value = -6;
  limiter.knee.value = 3;
  limiter.ratio.value = 12;
  limiter.attack.value = 0.003;
  limiter.release.value = 0.2;
  master.connect(limiter).connect(octx.destination);
  const secPerBeat = 60 / tempo;
  for (const t of audibleTracks(tracks)) {
    bank.scheduleTrack(octx, master, t, secPerBeat, 0, 0);
  }
  const rendered = await octx.startRendering();
  return encodeWav(rendered);
}
