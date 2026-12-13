const TPQ_DEFAULT = 480;

function vlq(value) {
  const bytes = [value & 0x7f];
  let v = value >> 7;
  while (v > 0) {
    bytes.unshift((v & 0x7f) | 0x80);
    v >>= 7;
  }
  return bytes;
}

function readVlq(view, pos) {
  let value = 0;
  let byte = 0;
  do {
    byte = view.getUint8(pos.p);
    pos.p += 1;
    value = (value << 7) | (byte & 0x7f);
  } while (byte & 0x80);
  return value;
}

const GM_TO_INSTRUMENT = [
  [[0, 7], "piano"],
  [[12, 13], "marimba"],
  [[24, 31], "guitar"],
  [[32, 39], "bass"],
  [[40, 41], "violin"],
  [[42, 43], "cello"],
  [[72, 74], "flute"],
  [[71, 71], "clarinet"],
];

function programToInstrument(program) {
  for (const [[lo, hi], id] of GM_TO_INSTRUMENT) {
    if (program >= lo && program <= hi) return id;
  }
  return "piano";
}

const INSTRUMENT_TO_GM = {
  piano: 0,
  marimba: 12,
  guitar: 25,
  bass: 33,
  violin: 40,
  cello: 42,
  clarinet: 71,
  flute: 73,
};

// 解析标准 MIDI 文件，返回速度和轨道。多条轨就是多条。
export function parseMidi(arrayBuffer) {
  const view = new DataView(arrayBuffer);
  const pos = { p: 0 };
  const str = (n) => {
    let s = "";
    for (let i = 0; i < n; i += 1) s += String.fromCharCode(view.getUint8(pos.p + i));
    pos.p += n;
    return s;
  };

  if (str(4) !== "MThd") throw new Error("不是 MIDI 文件");
  const headerLen = view.getUint32(pos.p); pos.p += 4;
  const format = view.getUint16(pos.p); pos.p += 2;
  const ntrks = view.getUint16(pos.p); pos.p += 2;
  const division = view.getUint16(pos.p); pos.p += 2;
  pos.p += Math.max(0, headerLen - 6);
  const tpq = division & 0x8000 ? TPQ_DEFAULT : division;

  let tempo = 120;
  let timeSig = { num: 4, den: 4 };
  let keyFifths = null;   // meta 0x59，没有就是 null
  const tracks = [];

  for (let t = 0; t < ntrks; t += 1) {
    if (pos.p + 8 > view.byteLength) break;
    const id = str(4);
    const len = view.getUint32(pos.p); pos.p += 4;
    const end = pos.p + len;
    if (id !== "MTrk") { pos.p = end; continue; }

    let tick = 0;
    let running = 0;
    let name = "";
    let program = 0;
    const open = new Map();
    const notes = [];

    while (pos.p < end) {
      tick += readVlq(view, pos);
      let status = view.getUint8(pos.p);
      if (status & 0x80) {
        pos.p += 1;
        if (status < 0xf0) running = status;
      } else {
        status = running;
      }
      const type = status & 0xf0;
      const channel = status & 0x0f;

      if (type === 0x90 || type === 0x80) {
        const pitch = view.getUint8(pos.p);
        const vel = view.getUint8(pos.p + 1);
        pos.p += 2;
        const key = channel + ":" + pitch;
        if (type === 0x90 && vel > 0) {
          if (!open.has(key)) open.set(key, []);
          open.get(key).push(tick);
        } else {
          const starts = open.get(key);
          if (starts && starts.length) {
            const start = starts.shift();
            notes.push({ pitch, start: start / tpq, dur: Math.max(1 / tpq, (tick - start) / tpq), vel: (vel || 64) / 127 });
          }
        }
      } else if (type === 0xc0) {
        program = view.getUint8(pos.p);
        pos.p += 1;
      } else if (type === 0xd0) {
        pos.p += 1;
      } else if (type === 0xa0 || type === 0xb0 || type === 0xe0) {
        pos.p += 2;
      } else if (status === 0xff) {
        const metaType = view.getUint8(pos.p); pos.p += 1;
        const mlen = readVlq(view, pos);
        if (metaType === 0x51 && mlen === 3) {
          const us = (view.getUint8(pos.p) << 16) | (view.getUint8(pos.p + 1) << 8) | view.getUint8(pos.p + 2);
          if (us > 0) tempo = Math.round(60000000 / us);
        } else if (metaType === 0x59 && mlen >= 2) {
          const sf = view.getInt8(pos.p);
          if (sf >= -7 && sf <= 7) keyFifths = sf;
        } else if (metaType === 0x58 && mlen >= 2) {
          const num = view.getUint8(pos.p);
          const den = 1 << view.getUint8(pos.p + 1);
          if (num > 0 && den > 0) timeSig = { num, den };
        } else if (metaType === 0x03) {
          const bytes = new Uint8Array(arrayBuffer, pos.p, mlen);
          name = new TextDecoder().decode(bytes);
        }
        pos.p += mlen;
      } else if (status === 0xf0 || status === 0xf7) {
        const slen = readVlq(view, pos);
        pos.p += slen;
      } else {
        // 未知状态，防止死循环
        pos.p += 1;
      }
    }

    pos.p = end;
    if (notes.length) {
      notes.sort((a, b) => a.start - b.start || a.pitch - b.pitch);
      tracks.push({ name: name || "轨道 " + (tracks.length + 1), instrument: programToInstrument(program), notes });
    }
  }

  return { tempo, tracks, format, timeSig, keyFifths };
}

// 编码：每个轨道一个 MTrk，第一条是速度轨。
export function notesToMidi(tracks, tempo, timeSig = { num: 4, den: 4 }, keySig = { fifths: 0 }) {
  const header = [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, 0, tracks.length + 1, 0x01, 0xe0];

  const tempoTrack = [];
  const usPerQuarter = Math.round(60000000 / tempo);
  tempoTrack.push(...vlq(0), 0xff, 0x51, 0x03, (usPerQuarter >> 16) & 0xff, (usPerQuarter >> 8) & 0xff, usPerQuarter & 0xff);
  const tsNum = Math.max(1, Math.min(255, Math.round(Number(timeSig.num) || 4)));
  const tsDenPow = Math.max(0, Math.min(7, Math.round(Math.log2(Number(timeSig.den) || 4))));
  tempoTrack.push(...vlq(0), 0xff, 0x58, 0x04, tsNum, tsDenPow, 24, 8);
  const sf = Math.max(-7, Math.min(7, Math.round(Number(keySig.fifths) || 0)));
  tempoTrack.push(...vlq(0), 0xff, 0x59, 0x02, sf & 0xff, 0);
  tempoTrack.push(...vlq(0), 0xff, 0x2f, 0x00);

  const chunks = [header, ...chunk("MTrk", tempoTrack)];

  for (const track of tracks) {
    const events = [];
    for (const n of clipOverlaps(track.notes)) {
      const start = Math.round(n.start * TPQ_DEFAULT);
      const end = Math.round((n.start + n.dur) * TPQ_DEFAULT);
      const vel = Math.max(1, Math.min(127, Math.round((n.vel ?? 0.8) * 127)));
      events.push({ tick: start, order: 1, data: [0x90, n.pitch, vel] });
      events.push({ tick: end, order: 0, data: [0x80, n.pitch, 0x40] });
    }
    events.sort((a, b) => a.tick - b.tick || a.order - b.order);

    const data = [];
    const nameBytes = Array.from(new TextEncoder().encode(track.name || "轨道"));
    data.push(...vlq(0), 0xff, 0x03, nameBytes.length, ...nameBytes);
    data.push(...vlq(0), 0xc0, INSTRUMENT_TO_GM[track.instrument] ?? 0);

    let last = 0;
    for (const ev of events) {
      data.push(...vlq(ev.tick - last), ...ev.data);
      last = ev.tick;
    }
    data.push(...vlq(0), 0xff, 0x2f, 0x00);
    chunks.push(...chunk("MTrk", data));
  }

  return new Uint8Array(chunks.flat());
}

function chunk(id, data) {
  const head = Array.from(id, (ch) => ch.charCodeAt(0));
  const len = data.length;
  return [head, [(len >>> 24) & 0xff, (len >>> 16) & 0xff, (len >>> 8) & 0xff, len & 0xff], data];
}

function clipOverlaps(notes) {
  const groups = new Map();
  for (const n of notes) {
    if (!groups.has(n.pitch)) groups.set(n.pitch, []);
    groups.get(n.pitch).push(n);
  }
  const out = [];
  for (const list of groups.values()) {
    list.sort((a, b) => a.start - b.start);
    for (let i = 0; i < list.length; i += 1) {
      const n = list[i];
      let end = n.start + n.dur;
      if (i + 1 < list.length) end = Math.min(end, list[i + 1].start);
      if (end <= n.start) end = n.start + 1 / TPQ_DEFAULT;
      out.push({ ...n, dur: end - n.start });
    }
  }
  return out;
}
