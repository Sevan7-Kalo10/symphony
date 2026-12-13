const PPB = 56;         // 每拍像素
const DEFAULT_LOW = 36;   // C2
const DEFAULT_HIGH = 96;  // C7

const BLACK = new Set([1, 3, 6, 8, 10]);

function isBlack(midi) {
  return BLACK.has(((midi % 12) + 12) % 12);
}

function noteName(midi) {
  const names = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  return names[((midi % 12) + 12) % 12] + (Math.floor(midi / 12) - 1);
}

export class PianoRoll {
  constructor(canvas, { onChange, onPreview, rowHeight = 13 }) {
    this.canvas = canvas;
    this.ctx2d = canvas.getContext("2d");
    this.notes = [];
    this.color = "#5b9e7c";
    this.ghosts = [];
    this.snap = 0.25;
    this.selected = null;
    this.selection = new Set();
    this.clipboard = null;
    this.drag = null;
    this.onChange = onChange || (() => {});
    this.onPreview = onPreview || (() => {});
    this.totalBeats = 64;
    this.barBeats = 4;          // 一小节几拍（4/4 = 4，12/8 = 6）
    this.rowH = rowHeight;
    this.keyW = rowHeight * 5;
    this.low = DEFAULT_LOW;
    this.high = DEFAULT_HIGH;

    canvas.addEventListener("pointerdown", (e) => this.pointerDown(e));
    canvas.addEventListener("pointermove", (e) => this.pointerMove(e));
    canvas.addEventListener("pointerup", () => this.pointerUp());
    canvas.addEventListener("pointercancel", () => this.pointerUp());
    canvas.addEventListener("contextmenu", (e) => this.contextMenu(e));

    this.resizeCanvas();
  }

  resizeCanvas() {
    this.width = this.keyW + this.totalBeats * PPB;
    this.height = (this.high - this.low + 1) * this.rowH;
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.round(this.width * dpr);
    this.canvas.height = Math.round(this.height * dpr);
    this.canvas.style.width = this.width + "px";
    this.canvas.style.height = this.height + "px";
    this.ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.draw();
  }

  setTotalBeats(beats) {
    const next = Math.max(64, Math.ceil(beats));
    if (next === this.totalBeats) return;
    this.totalBeats = next;
    this.resizeCanvas();
  }

  // 卷帘只画当前乐器能发出的音，乐器换了范围跟着换。
  setRange(low, high) {
    const lo = Math.max(0, Math.min(127, Number(low)));
    const hi = Math.max(lo, Math.min(127, Number(high)));
    if (lo === this.low && hi === this.high) return;
    this.low = lo;
    this.high = hi;
    this.resizeCanvas();
  }

  // 拍号换了，小节线跟着走（1 拍 = 1 个四分音符，12/8 = 6 拍一小节）
  setBarBeats(beats) {
    const next = Math.max(1, Math.min(24, beats));
    if (next === this.barBeats) return;
    this.barBeats = next;
    this.draw();
  }

  setRowHeight(rowHeight) {
    this.totalBeats = 64;
    this.rowH = rowHeight;
    this.keyW = rowHeight * 5;
    this.resizeCanvas();
  }

  setNotes(notes) {
    this.notes = notes;
    this.draw();
  }

  setColor(color) {
    this.color = color;
    this.draw();
  }

  // 合轨：把其他轨道的音符用淡色垫在底下
  setGhosts(groups) {
    this.ghosts = groups;
    this.draw();
  }

  setSnap(snap) {
    this.snap = snap;
  }

  beatOf(x) {
    return Math.max(0, Math.min(this.totalBeats, (x - this.keyW) / PPB));
  }

  pitchOf(y) {
    return Math.max(this.low, Math.min(this.high, this.high - Math.floor(y / this.rowH)));
  }

  snapBeat(beat) {
    return Math.round(beat / this.snap) * this.snap;
  }

  snapFloor(beat) {
    return Math.floor(beat / this.snap) * this.snap;
  }

  noteAt(x, y) {
    const pitch = this.pitchOf(y);
    const beat = this.beatOf(x);
    for (let i = this.notes.length - 1; i >= 0; i -= 1) {
      const n = this.notes[i];
      if (n.pitch === pitch && beat >= n.start && beat <= n.start + n.dur) return n;
    }
    return null;
  }

  pointerDown(e) {
    if (e.button === 2) return;
    const x = e.offsetX;
    const y = e.offsetY;
    if (x < this.keyW) {
      this.onPreview(this.pitchOf(y));
      return;
    }
    const hit = this.noteAt(x, y);
    if (hit && e.shiftKey) {
      if (this.selection.has(hit)) this.selection.delete(hit);
      else this.selection.add(hit);
      this.selected = hit;
      this.draw();
      return;
    }
    if (hit && !e.altKey) {
      const endX = this.keyW + (hit.start + hit.dur) * PPB;
      if (!this.selection.has(hit)) this.selection.clear();
      this.selected = hit;
      this.drag = {
        mode: x > endX - 7 ? "resize" : "move",
        note: hit,
        startX: x,
        startY: y,
        origStart: hit.start,
        origPitch: hit.pitch,
        origDur: hit.dur,
        active: false,
      };
      this.draw();
      return;
    }

    const beat = this.snapFloor(this.beatOf(x));
    const pitch = this.pitchOf(y);
    if (beat + this.snap > this.totalBeats) return;
    const dur = Math.max(1, this.snap);
    const note = { pitch, start: beat, dur, vel: 0.8 };
    this.notes.push(note);
    this.selected = note;
    this.drag = null;
    this.onChange();
    this.draw();
  }

  pointerMove(e) {
    if (!this.drag) return;
    const { mode, note } = this.drag;
    const x = e.offsetX;
    const y = e.offsetY;

    if (mode === "resize") {
      // resize 不走阈值，抓边就是要调
    } else if (!this.drag.active) {
      if (Math.hypot(x - this.drag.startX, y - this.drag.startY) < 4) return;
      this.drag.active = true;
    }

    if (mode === "move") {
      const deltaBeat = (x - this.drag.startX) / PPB;
      let start = this.snapBeat(this.drag.origStart + deltaBeat);
      start = Math.max(0, Math.min(this.totalBeats - note.dur, start));
      const pitch = this.pitchOf(y);
      if (start !== note.start || pitch !== note.pitch) {
        note.start = start;
        if (pitch !== note.pitch) delete note.src; // 手动改过音高，原音高作废
        note.pitch = pitch;
        this.onChange();
        this.draw();
      }
    } else if (mode === "resize") {
      // 时长细分固定 1/16，不受吸附档限制，最短能缩到一格
      const step = 0.25;
      const end = Math.round(this.beatOf(x) / step) * step;
      const dur = Math.max(step, end - note.start);
      if (dur !== note.dur) {
        note.dur = dur;
        this.onChange();
        this.draw();
      }
    }
  }

  pointerUp() {
    if (this.drag) {
      this.drag = null;
      this.onChange();
    }
  }

  contextMenu(e) {
    e.preventDefault();
    const hit = this.noteAt(e.offsetX, e.offsetY);
    if (!hit) return;
    const idx = this.notes.indexOf(hit);
    if (idx >= 0) this.notes.splice(idx, 1);
    if (this.selected === hit) this.selected = null;
    this.onChange();
    this.draw();
  }

  deleteSelected() {
    const targets = this.selection.size ? [...this.selection] : (this.selected ? [this.selected] : []);
    if (!targets.length) return false;
    for (const n of targets) {
      const idx = this.notes.indexOf(n);
      if (idx >= 0) this.notes.splice(idx, 1);
    }
    this.selection.clear();
    this.selected = null;
    this.onChange();
    this.draw();
    return true;
  }

  // 复制选中的音（没选就复制整条轨），记下相对起点
  copySelection() {
    const src = this.selection.size ? [...this.selection] : this.notes.slice();
    if (!src.length) return 0;
    const anchor = Math.min(...src.map((n) => n.start));
    this.clipboard = src.map((n) => ({
      pitch: n.pitch, start: n.start - anchor, dur: n.dur, vel: n.vel,
    }));
    return this.clipboard.length;
  }

  // 从 beat 开始把剪贴板倒进来，粘完自动选中
  pasteAt(beat) {
    if (!this.clipboard || !this.clipboard.length) return 0;
    this.selection.clear();
    const added = [];
    for (const c of this.clipboard) {
      const n = { pitch: c.pitch, start: Math.max(0, beat + c.start), dur: c.dur, vel: c.vel };
      this.notes.push(n);
      this.selection.add(n);
      added.push(n);
    }
    this.selected = added[0];
    this.onChange();
    this.draw();
    return added.length;
  }

  selectAll() {
    this.selection = new Set(this.notes);
    this.selected = this.notes[this.notes.length - 1] || null;
    this.draw();
    return this.selection.size;
  }

  draw() {
    const g = this.ctx2d;
    const { rowH, keyW } = this;
    g.clearRect(0, 0, this.width, this.height);
    g.fillStyle = "#1b1c21";
    g.fillRect(0, 0, this.width, this.height);

    // 行底色
    for (let p = this.low; p <= this.high; p += 1) {
      const y = (this.high - p) * rowH;
      if (isBlack(p)) {
        g.fillStyle = "#202229";
        g.fillRect(keyW, y, this.width - keyW, rowH);
      }
      g.strokeStyle = "#252830";
      g.beginPath();
      g.moveTo(keyW, y + rowH);
      g.lineTo(this.width, y + rowH);
      g.stroke();
    }

    // 竖向网格
    const sixteenth = PPB / 4;
    const barUnits = this.barBeats * 4;
    for (let b = 0; b <= this.totalBeats * 4; b += 1) {
      const x = keyW + b * sixteenth;
      if (b % barUnits === 0) {
        g.strokeStyle = "#3b3f4a";
        g.lineWidth = 2;
      } else if (b % 4 === 0) {
        g.strokeStyle = "#31343d";
        g.lineWidth = 1;
      } else {
        g.strokeStyle = "#24262d";
        g.lineWidth = 1;
      }
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x, this.height);
      g.stroke();
    }

    // 琴键
    g.fillStyle = "#2b2e36";
    g.fillRect(0, 0, keyW, this.height);
    for (let p = this.low; p <= this.high; p += 1) {
      const y = (this.high - p) * rowH;
      g.fillStyle = isBlack(p) ? "#181a1f" : "#e7e7e7";
      g.fillRect(0, y, keyW - 1, rowH - 1);
      if (!isBlack(p) && p % 12 === 0) {
        g.fillStyle = "#555";
        g.font = Math.round(rowH * 0.62) + "px sans-serif";
        g.fillText(noteName(p), 4, y + rowH - 2);
      }
    }

    // 同一拍上超过六个音的和弦：吉他这类一只手按不出来，标红提醒
    const crowded = new Set();
    const byStart = new Map();
    for (const n of this.notes) {
      const key = n.start.toFixed(4);
      if (!byStart.has(key)) byStart.set(key, []);
      byStart.get(key).push(n);
    }
    for (const group of byStart.values()) {
      if (group.length > 6) for (const n of group) crowded.add(n);
    }

    const rowY = (pitch) => Math.max(0, Math.min(this.height - rowH, (this.high - pitch) * rowH));

    // 其他轨道的音符（淡色）
    g.globalAlpha = 0.35;
    for (const group of this.ghosts) {
      g.fillStyle = group.color;
      for (const n of group.notes) {
        const x = keyW + n.start * PPB;
        const w = Math.max(6, n.dur * PPB - 1);
        g.fillRect(x, rowY(n.pitch) + 1, w, rowH - 2);
      }
    }
    g.globalAlpha = 1;

    // 当前轨道的音符
    for (const n of this.notes) {
      const x = keyW + n.start * PPB;
      const y = rowY(n.pitch);
      const w = Math.max(6, n.dur * PPB - 1);
      const outOfRange = n.pitch < this.low || n.pitch > this.high;
      const sel = this.selection.has(n) || n === this.selected;
      g.fillStyle = sel ? "#f3d9a4" : outOfRange ? "#8a5a5a" : this.color;
      g.fillRect(x, y + 1, w, rowH - 2);
      g.strokeStyle = crowded.has(n) ? "#e05252" : sel ? "#fff2d0" : "rgba(0,0,0,0.35)";
      g.lineWidth = crowded.has(n) ? 2 : 1;
      g.strokeRect(x + 0.5, y + 1.5, w - 1, rowH - 3);
      g.lineWidth = 1;
    }
  }
}
