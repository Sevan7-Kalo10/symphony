// 乐谱视图：把当前项目的音轨转成 ABC 记谱，用 abcjs 画成谱，可下载 SVG / 打印成 PDF。
// ponytail: 只处理 1/16 网格上的音符；同一轨里同起同长的音合成和弦，其余按先后排开。

import { t as tr } from "./i18n.js?v=26";

// 升/降两套拼法，按调号选一套；降号调里 B♭ 就该写成 B♭，不是 A♯
const SHARP_TABLE = [["C",0],["C",1],["D",0],["D",1],["E",0],["F",0],["F",1],["G",0],["G",1],["A",0],["A",1],["B",0]];
const FLAT_TABLE  = [["C",0],["D",-1],["D",0],["E",-1],["E",0],["F",0],["G",-1],["G",0],["A",-1],["A",0],["B",-1],["B",0]];

const ABC_KEY = { "-7": "Cb", "-6": "Gb", "-5": "Db", "-4": "Ab", "-3": "Eb", "-2": "Bb", "-1": "F",
  "0": "C", "1": "G", "2": "D", "3": "A", "4": "E", "5": "B", "6": "F#", "7": "C#" };

let keyFifths = 0;

// 调号自带的升降，ABC 里不用再写一遍
const SHARP_ORDER = ["F", "C", "G", "D", "A", "E", "B"];
const FLAT_ORDER = ["B", "E", "A", "D", "G", "C", "F"];

function keyAlter(step) {
  const n = Math.abs(keyFifths);
  const order = keyFifths >= 0 ? SHARP_ORDER : FLAT_ORDER;
  const i = order.indexOf(step);
  return i >= 0 && i < n ? (keyFifths > 0 ? 1 : -1) : 0;
}

function readKey() {
  const st = window.symphony && window.symphony.getState();
  const f = Number(st && st.keySig && st.keySig.fifths);
  keyFifths = Number.isFinite(f) ? Math.max(-7, Math.min(7, f)) : 0;
  return keyFifths;
}

function spell(midi) {
  const pc = ((midi % 12) + 12) % 12;
  const oct = Math.floor(midi / 12) - 1;
  const [step, alter] = (keyFifths < 0 ? FLAT_TABLE : SHARP_TABLE)[pc];
  return { step, alter, oct };
}
const BASS_INSTRUMENTS = new Set(["cello", "contrabass", "ebass", "bassoon", "tuba", "trombone", "horn"]);

// 一小节几拍。L:1/16 下，一小节 = beatsPerBar * 4 个单位。
let beatsPerBar = 4;

function readTimeSig() {
  const ts = (window.symphony && window.symphony.getState().timeSig) || { num: 4, den: 4 };
  beatsPerBar = (Number(ts.num) || 4) * 4 / (Number(ts.den) || 4);
  return ts;
}

function abcPitch(midi) {
  const { step, alter, oct } = spell(midi);
  const ka = keyAlter(step);
  const acc = alter === ka ? "" : alter === 0 ? "=" : alter > 0 ? "^".repeat(alter) : "_".repeat(-alter);
  let name = acc + step;
  if (oct === 5) name = name.toLowerCase();
  else if (oct < 4) name += ",".repeat(4 - oct);
  else if (oct > 5) name = name.toLowerCase() + "'".repeat(oct - 5);
  return name;
}

// L:1/16，所以一拍 = 4 个单位，一小节 = 16
function units(beats) {
  return Math.max(1, Math.round(beats * 4));
}

// ABC 只认 2 的幂和带附点的 1.5 倍时值，其余长度拆成几个连着
const DURS = [16, 12, 8, 6, 4, 3, 2, 1];

function decompose(u) {
  const out = [];
  let r = u;
  for (const d of DURS) {
    while (r >= d) {
      out.push(d);
      r -= d;
    }
  }
  return out;
}

function emit(name, u) {
  // 休止符不能连线，拆开的几段直接并排
  return decompose(u)
    .map((d) => name + (d === 1 ? "" : String(d)))
    .join(name === "z" ? " " : "-");
}

// 把一段事件按小节线切开，跨小节的用连音线接起来
function splitByBar(start, dur) {
  const out = [];
  let s = start;
  let remain = dur;
  while (remain > 1e-6) {
    const barEnd = (Math.floor(s / beatsPerBar) + 1) * beatsPerBar;
    const take = Math.min(remain, barEnd - s);
    out.push([s, take]);
    s += take;
    remain -= take;
  }
  return out;
}

// 一条轨 -> {start, dur, pitches}[]。同起同长的音并成和弦；
// 缝小于一个十六分音符时把前一个音延长补上，免得谱面上冒出一堆碎休止符。
function groupNotes(track) {
  const notes = (track.notes || [])
    .map((n) => ({
      pitch: Math.round(n.pitch),
      start: Math.round(n.start * 16) / 16,
      dur: Math.max(0.0625, Math.round(n.dur * 16) / 16),
    }))
    .sort((a, b) => a.start - b.start || a.pitch - b.pitch);

  if (!notes.length) return [];

  const groups = [];
  for (const n of notes) {
    const last = groups[groups.length - 1];
    if (last && Math.abs(last.start - n.start) < 1e-6 && Math.abs(last.dur - n.dur) < 1e-6) {
      last.pitches.push(n.pitch);
    } else {
      groups.push({ start: n.start, dur: n.dur, pitches: [n.pitch] });
    }
  }

  for (let i = 0; i < groups.length - 1; i++) {
    const gap = groups[i + 1].start - (groups[i].start + groups[i].dur);
    if (gap > 1e-6 && gap < 0.25) groups[i].dur += gap;
  }
  return groups;
}

function renderVoice(track, barsPerLine) {
  const groups = groupNotes(track);
  if (!groups.length) return null;

  // 每个 token 都落在同一个小节里，方便在节线上插 $（可换行处）
  const tokens = [];
  let cursor = 0;
  for (const g of groups) {
    if (g.start > cursor + 1e-6) {
      for (const [, d] of splitByBar(cursor, g.start - cursor)) {
        tokens.push({ str: emit("z", units(d)), u: units(d) });
      }
    }
    const name = g.pitches.length > 1
      ? "[" + g.pitches.map(abcPitch).join("") + "]"
      : abcPitch(g.pitches[0]);
    for (const [, d] of splitByBar(g.start, g.dur)) {
      tokens.push({ str: emit(name, units(d)), u: units(d) });
    }
    cursor = g.start + g.dur;
  }

  // 补满最后一小节
  const totalBars = Math.max(1, Math.ceil(cursor / beatsPerBar - 1e-6));
  const end = totalBars * beatsPerBar;
  if (cursor < end - 1e-6) {
    for (const [, d] of splitByBar(cursor, end - cursor)) {
      tokens.push({ str: emit("z", units(d)), u: units(d) });
    }
  }

  const parts = [];
  let acc = 0;
  for (const t of tokens) {
    parts.push(t.str);
    acc += t.u;
    if (acc % (barsPerLine * beatsPerBar * 4) === 0) parts.push("\n");
  }
  if (parts[parts.length - 1] === "\n") parts.pop();

  const mid = g2m(groups);
  const clef = clefFor(groups.flatMap((g) => g.pitches), track.instrument) === "bass" ? "bass" : "treble";
  return { clef, body: parts.join(" ") };
}

// 谱号：看中位音离哪个谱表的中心更近（高音谱 B4≈71，低音谱 D3≈50）
function clefFor(pitches, instrument) {
  if (BASS_INSTRUMENTS.has(instrument)) return "bass";
  const sorted = pitches.slice().sort((a, b) => a - b);
  const mid = sorted[Math.floor(sorted.length / 2)] ?? 60;
  return Math.abs(mid - 71) <= Math.abs(mid - 50) ? "treble" : "bass";
}

function g2m(groups) {
  const sorted = groups.flatMap((g) => g.pitches).sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] || 60;
}

export function buildABC(tempo, barsPerLine = 4) {
  const state = window.symphony.getState();
  const ts = readTimeSig();
  readKey();
  const voices = [];
  state.tracks.forEach((t) => {
    if (t.mute) return;
    const v = renderVoice(t, barsPerLine);
    if (v) voices.push({ name: t.name || tr("轨道", "Track"), ...v });
  });
  if (!voices.length) return null;

  const head = [
    "X:1",
    `T:${tr("乐谱", "Score")}`,
    `M:${ts.num}/${ts.den}`,
    `K:${ABC_KEY[String(keyFifths)] || "C"}`,
    "L:1/16",
    "Q:1/4=" + (Number(tempo) || 100),
    "%%staffsep 45",
    "%%sysstaffsep 70",
  ];
  const body = [];
  voices.forEach((v, i) => {
    body.push(`V:${i + 1} clef=${v.clef} name="${v.name.replace(/"/g, "")}"`);
    body.push(v.body);
  });
  return head.concat(body).join("\n");
}

// ---------- MusicXML ----------
// 4 分音符 = 4 divisions，和 ABC 那边共用同一套单位（1 = 十六分音符）

const GM_PROGRAM = {
  piano: 0, organ: 19, harmonium: 20, guitar: 24, nguitar: 25, eguitar: 27, ebass: 33,
  violin: 40, cello: 42, contrabass: 43, harp: 46, trumpet: 56, trombone: 57, tuba: 58,
  horn: 60, sax: 65, bassoon: 70, clarinet: 71, flute: 73, marimba: 12, xylophone: 13,
};

function xmlEscape(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// 长度 -> MusicXML 的 type 与附点个数
const TYPE_TABLE = {
  1: ["16th", 0], 2: ["eighth", 0], 3: ["eighth", 1], 4: ["quarter", 0],
  6: ["quarter", 1], 8: ["half", 0], 12: ["half", 1], 16: ["whole", 0], 24: ["whole", 1],
};

function typeXml(len) {
  const [name, dots] = TYPE_TABLE[len] || ["quarter", 0];
  return `<type>${name}</type>` + "<dot/>".repeat(dots);
}

function partMeasureItems(track) {
  // 返回按小节分好的事件；每个事件 {start, len, tieStart, tieStop, pitches | rest}
  const groups = groupNotes(track);
  if (!groups.length) return null;

  const barUnits = beatsPerBar * 4;
  const measures = [];
  const push = (startBeat, lenBeats, pitches) => {
    let s = Math.round(startBeat * 4); // divisions
    let len = Math.max(1, Math.round(lenBeats * 4));
    const segs = [];
    while (len > 0) {
      const bar = Math.floor(s / barUnits);
      const segLen = Math.min(len, barUnits - (s % barUnits));
      segs.push({ bar, start: s, len: segLen });
      s += segLen;
      len -= segLen;
    }
    // 再按能写出来的时值拆开（15 拍不出来，得 12 + 3），用连音线接上
    const pieces = [];
    segs.forEach((seg) => {
      let off = 0;
      decompose(seg.len).forEach((d) => {
        pieces.push({ bar: seg.bar, start: seg.start + off, len: d });
        off += d;
      });
    });
    pieces.forEach((p, i) => {
      const m = (measures[p.bar] = measures[p.bar] || []);
      m.push({
        start: p.start % barUnits,
        len: p.len,
        pitches,
        tieStart: i < pieces.length - 1,
        tieStop: i > 0,
      });
    });
  };

  let cursor = 0;
  for (const g of groups) {
    if (g.start > cursor + 1e-6) push(cursor, g.start - cursor, null); // 休止
    push(g.start, g.dur, g.pitches);
    cursor = g.start + g.dur;
  }
  const bars = Math.max(1, Math.ceil(cursor / beatsPerBar - 1e-6));
  if (cursor < bars * beatsPerBar - 1e-6) push(cursor, bars * beatsPerBar - cursor, null);
  return { measures, bars };
}

function pitchXml(midi) {
  const { step, alter, oct } = spell(midi);
  return `<pitch><step>${step}</step>` +
    (alter ? `<alter>${alter}</alter>` : "") +
    `<octave>${oct}</octave></pitch>`;
}

export function buildMusicXML(tempo, title = tr("乐谱", "Score")) {
  const state = window.symphony.getState();
  const ts = readTimeSig();
  readKey();
  const parts = [];
  state.tracks.forEach((t) => {
    if (t.mute) return;
    const data = partMeasureItems(t);
    if (!data) return;
    const mid = (t.notes || []).map((n) => n.pitch).sort((a, b) => a - b);
    const median = mid[Math.floor(mid.length / 2)] || 60;
    const clef = clefFor((t.notes || []).map((n) => n.pitch), t.instrument) === "bass"
      ? "<clef><sign>F</sign><line>4</line></clef>"
      : "<clef><sign>G</sign><line>2</line></clef>";
    parts.push({ name: t.name || "轨道", instrument: t.instrument, ...data, clef });
  });
  if (!parts.length) return null;

  const barCount = Math.max(...parts.map((p) => p.bars));
  const out = [];
  out.push('<?xml version="1.0" encoding="UTF-8"?>');
  out.push('<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">');
  out.push('<score-partwise version="4.0">');
  out.push(`<work><work-title>${xmlEscape(title)}</work-title></work>`);
  out.push("<part-list>");
  parts.forEach((p, i) => {
    out.push(`<score-part id="P${i + 1}"><part-name>${xmlEscape(p.name)}</part-name>` +
      `<score-instrument id="P${i + 1}-I1"><instrument-name>${xmlEscape(p.instrument || "piano")}</instrument-name></score-instrument>` +
      `<midi-instrument id="P${i + 1}-I1"><midi-program>${(GM_PROGRAM[p.instrument] ?? 0) + 1}</midi-program></midi-instrument>` +
      "</score-part>");
  });
  out.push("</part-list>");

  parts.forEach((p, i) => {
    out.push(`<part id="P${i + 1}">`);
    for (let bar = 0; bar < barCount; bar++) {
      out.push(`<measure number="${bar + 1}">`);
      if (bar === 0) {
        out.push(`<attributes><divisions>4</divisions><key><fifths>${keyFifths}</fifths></key>` +
          `<time><beats>${ts.num}</beats><beat-type>${ts.den}</beat-type></time>${p.clef}</attributes>`);
        const unit = Number(ts.den) === 8 ? "eighth" : "quarter";
        out.push(`<direction placement="above"><direction-type><metronome><beat-unit>${unit}</beat-unit><per-minute>${Number(tempo) || 100}</per-minute></metronome></direction-type></direction>`);
      }
      const items = (p.measures[bar] || []).sort((a, b) => a.start - b.start);
      items.forEach((it) => {
        if (!it.pitches) {
          out.push(`<note><rest/><duration>${it.len}</duration>${typeXml(it.len)}</note>`);
          return;
        }
        it.pitches.forEach((midi, k) => {
          out.push("<note>" + (k ? "<chord/>" : ""));
          out.push(pitchXml(midi));
          out.push(`<duration>${it.len}</duration>`);
          if (it.tieStart) out.push('<tie type="start"/>');
          if (it.tieStop) out.push('<tie type="stop"/>');
          out.push(typeXml(it.len));
          if (it.tieStart || it.tieStop) {
            out.push("<notations>");
            if (it.tieStart) out.push('<tied type="start"/>');
            if (it.tieStop) out.push('<tied type="stop"/>');
            out.push("</notations>");
          }
          out.push("</note>");
        });
      });
      out.push("</measure>");
    }
    out.push("</part>");
  });
  out.push("</score-partwise>");
  return out.join("\n");
}

export function openScore(tempo) {
  const abc = buildABC(tempo);
  const modal = document.getElementById("scoreModal");
  const body = document.getElementById("scoreBody");
  const status = document.getElementById("status");
  modal.classList.add("open");
  body.innerHTML = "";
  if (!abc) {
    body.textContent = tr("还没有音符", "No notes yet");
    return;
  }
  body.dataset.abc = abc;
  const holder = document.createElement("div");
  holder.id = "scorePaper";
  body.appendChild(holder);
  // 换行由 ABC 里的硬换行控制（每四小节一处）；abcjs 的 wrap 会打乱多声部排版，不用。
  const rendered = window.ABCJS.renderAbc("scorePaper", abc, {
    responsive: "resize",
    add_classes: true,
  });
  const warnings = rendered && rendered[0] && rendered[0].warnings;
  if (warnings && warnings.length) console.warn("abc warnings:", JSON.stringify(warnings.slice(0, 5)));
  if (status) status.textContent = tr("乐谱已生成", "Score ready");
}

export function downloadScoreSVG() {
  const svg = document.querySelector("#scorePaper svg");
  if (!svg) return;
  const xml = new XMLSerializer().serializeToString(svg);
  const blob = new Blob([`<?xml version="1.0" encoding="UTF-8"?>\n${xml}`], { type: "image/svg+xml" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = tr("乐谱", "Score") + ".svg";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function printScore() {
  const svg = document.querySelector("#scorePaper svg");
  if (!svg) return;
  const w = window.open("", "_blank");
  w.document.write(
    `<html><head><meta charset="utf-8"><title>乐谱</title>
     <style>body{margin:16px;background:#fff} svg{max-width:100%;height:auto}</style>
     </head><body>${new XMLSerializer().serializeToString(svg)}</body></html>`
  );
  w.document.close();
  w.focus();
  w.print();
}
