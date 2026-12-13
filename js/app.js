import { InstrumentBank, Player, renderWav, audibleTracks } from "./audio.js?v=24";
import { PianoRoll } from "./roll.js?v=24";
import { notesToMidi, parseMidi } from "./midi.js?v=24";
import { INSTRUMENTS, INSTRUMENT_IDS, getInstrument, hasInstrument } from "./instruments.js?v=24";
import { openScore, downloadScoreSVG, printScore, buildMusicXML } from "./score.js?v=24";
import { t as tr, getLang, setLang, applyDom } from "./i18n.js?v=24";

const STORAGE_KEY = "symphony-project-v2";
const PPB = 56;

const statusEl = document.getElementById("status");
const playBtn = document.getElementById("play");
const stopBtn = document.getElementById("stop");
const tempoInput = document.getElementById("tempo");
const timeSigSelect = document.getElementById("timeSig");
const keySigSelect = document.getElementById("keySig");
const snapSelect = document.getElementById("snap");
const rowHInput = document.getElementById("rowH");
const playhead = document.getElementById("playhead");
const trackListEl = document.getElementById("trackList");
const midiFileInput = document.getElementById("midiFile");
const timelineEl = document.getElementById("timeline");
const tHead = document.getElementById("tHead");
const showAllBtn = document.getElementById("showAll");
const langSelect = document.getElementById("lang");

// 乐器名和分类的英文对照（中文名在 instruments.js 里）
const INST_EN = {
  piano: "Piano", organ: "Organ", harmonium: "Harmonium",
  violin: "Violin", cello: "Cello", bass: "Double bass", harp: "Harp",
  guitar: "Acoustic guitar", nguitar: "Nylon guitar", eguitar: "Electric guitar", ebass: "Electric bass",
  flute: "Flute", clarinet: "Clarinet", bassoon: "Bassoon", sax: "Saxophone",
  horn: "Horn", trumpet: "Trumpet", trombone: "Trombone", tuba: "Tuba",
  marimba: "Marimba", xylophone: "Xylophone",
};

const GROUP_EN = {
  "键盘": "Keyboards", "弦乐": "Strings", "弹拨": "Plucked",
  "木管": "Woodwinds", "铜管": "Brass", "打击": "Percussion", "其他": "Other",
};

function instLabel(id) {
  const def = getInstrument(id);
  return tr(def.name, INST_EN[id] || def.name);
}

function groupLabel(g) {
  return tr(g, GROUP_EN[g] || g);
}

const TRACK_COLORS = ["#5b9e7c", "#e8b45a", "#6aa9e0", "#c77dd8", "#e07a7a", "#62c7c0", "#b0c46a", "#d89a6a"];

function trackColor(i) {
  return TRACK_COLORS[i % TRACK_COLORS.length];
}

const bank = new InstrumentBank();
const player = new Player(bank);

function newTrack(name = tr("轨道", "Track"), instrument = "piano") {
  return { name, instrument, notes: [], mute: false, solo: false };
}

// 拍号：{num, den}，比如 12/8。一小节几拍（四分音符为 1 拍）= num * 4 / den。
function normalizeTimeSig(ts) {
  const num = Math.max(1, Math.min(32, Math.round(Number(ts && ts.num) || 4)));
  const den = [2, 4, 8, 16].includes(Number(ts && ts.den)) ? Number(ts.den) : 4;
  return { num, den };
}

function beatsPerBar(ts = state.timeSig) {
  return ts.num * 4 / ts.den;
}

// 换拍号：下拉里没有的组合（比如导入的 5/4）临时补一条
// 调号：fifths 正数是升号调，负数是降号调，0 为 C
function normalizeKeySig(k) {
  const f = Math.round(Number(k && k.fifths));
  return { fifths: Number.isFinite(f) ? Math.max(-7, Math.min(7, f)) : 0 };
}

function applyKeySig(k) {
  state.keySig = normalizeKeySig(k);
  const v = String(state.keySig.fifths);
  if (!Array.from(keySigSelect.options).some((o) => o.value === v)) {
    keySigSelect.add(new Option(v, v));
  }
  keySigSelect.value = v;
}

function applyTimeSig(ts) {
  state.timeSig = normalizeTimeSig(ts);
  const v = `${state.timeSig.num}/${state.timeSig.den}`;
  if (!Array.from(timeSigSelect.options).some((o) => o.value === v)) {
    timeSigSelect.add(new Option(v, v));
  }
  timeSigSelect.value = v;
  roll.setBarBeats(beatsPerBar());
}

function loadProject() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem("symphony-project-v1");
    if (!raw) return null;
    const data = JSON.parse(raw);
    let tracks = Array.isArray(data.tracks) ? data.tracks : null;
    if (!tracks && Array.isArray(data.notes)) {
      tracks = [{ name: tr("钢琴", "Piano"), instrument: "piano", notes: data.notes, mute: false, solo: false }];
    }
    if (!tracks || !tracks.length) return null;
    tracks = tracks.map((t, i) => ({
      name: t.name || tr("轨道 ", "Track ") + (i + 1),
      instrument: hasInstrument(t.instrument) ? t.instrument : "piano",
      notes: Array.isArray(t.notes) ? t.notes : [],
      mute: !!t.mute,
      solo: !!t.solo,
    }));
    return {
      tempo: Number(data.tempo) || 100,
      snap: Number(data.snap) || 0.25,
      rowHeight: Number(data.rowHeight) || 13,
      timeSig: normalizeTimeSig(data.timeSig),
      keySig: normalizeKeySig(data.keySig),
      tracks,
        activeTrack: Math.min(Number(data.activeTrack) || 0, tracks.length - 1),
      showAll: !!data.showAll,
    };
  } catch (e) {
    return null;
  }
}

const state = loadProject() || {
  tempo: 100,
  snap: 0.25,
  rowHeight: 13,
  timeSig: { num: 4, den: 4 },
  keySig: { fifths: 0 },
  tracks: [newTrack(tr("钢琴", "Piano"))],
  activeTrack: 0,
  showAll: false,
  playFrom: 0,
};

// 存档里没有 playFrom（旧版本），补齐成 0，否则播放起点是 undefined，音符全排不上。
state.playFrom = Number(state.playFrom) || 0;

tempoInput.value = state.tempo;
snapSelect.value = String(state.snap);
rowHInput.value = state.rowHeight;

const roll = new PianoRoll(document.getElementById("roll"), {
  onChange: saveProject,
  onPreview: previewNote,
  rowHeight: state.rowHeight,
});
roll.setSnap(state.snap);
applyTimeSig(state.timeSig);
applyKeySig(state.keySig);

// 换语言：静态文字、轨道条、乐器菜单、提示都要重刷一遍
function updateBtnTitles() {
  playBtn.textContent = player.playing ? tr("暂停", "Pause") : tr("播放", "Play");
  showAllBtn.title = tr("把其他轨道淡化显示在一起", "Show every track faded together");
  document.getElementById("fitRange").title =
    tr("超出乐器音域的音移八度回来，并标出按不下的和弦", "Fold out-of-range notes back by octaves, flag chords over six notes");
}

function applyLang(next) {
  setLang(next);
  applyDom();
  updateBtnTitles();
  renderTrackList();
  refreshRoll();
  statusEl.textContent = "";
}

langSelect.value = getLang();
applyDom();
refreshRoll();
updateBtnTitles();

function active() {
  return state.tracks[state.activeTrack];
}

function songEnd() {
  return state.tracks.reduce((m, t) => t.notes.reduce((mm, n) => Math.max(mm, n.start + n.dur), m), 0);
}

function updateTimeline(beat) {
  const end = songEnd();
  tHead.style.left = (end > 0 ? Math.max(0, Math.min(1, beat / end)) : 0) * 100 + "%";
}

function seekTo(beat) {
  const end = songEnd();
  if (end <= 0) return;
  const wasPlaying = player.playing;
  if (wasPlaying) {
    player.stop();
    cancelAnimationFrame(rafId);
    playhead.style.display = "none";
    playBtn.textContent = tr("播放", "Play");
  }
  state.playFrom = Math.max(0, Math.min(end, beat));
  updateTimeline(state.playFrom);
  if (wasPlaying) startPlayback();
}

let scrubbing = false;
timelineEl.addEventListener("pointerdown", (e) => {
  scrubbing = true;
  timelineEl.setPointerCapture(e.pointerId);
  seekTo((e.offsetX / timelineEl.clientWidth) * songEnd());
});
timelineEl.addEventListener("pointermove", (e) => {
  if (!scrubbing) return;
  seekTo((e.offsetX / timelineEl.clientWidth) * songEnd());
});
timelineEl.addEventListener("pointerup", () => { scrubbing = false; });
timelineEl.addEventListener("pointercancel", () => { scrubbing = false; });

function refreshRoll() {
  const i = state.activeTrack;
  roll.setColor(trackColor(i));
  const def = getInstrument(active().instrument);
  if (def.range) roll.setRange(def.range[0], def.range[1]);
  const end = state.tracks.reduce((m, t) => t.notes.reduce((mm, n) => Math.max(mm, n.start + n.dur), m), 0);
  roll.setTotalBeats(end + 8);
  roll.setNotes(active().notes);
  roll.setGhosts(state.showAll
    ? state.tracks.map((t, j) => ({ notes: t.notes, color: trackColor(j) })).filter((_, j) => j !== i)
    : []);
  showAllBtn.classList.toggle("on", state.showAll);
}

// ---- 撤销 / 重做：按"音轨内容变了"记快照，选轨、改视图不入栈 ----
const undoStack = [];
const redoStack = [];
let lastEditKey = "";

function snapshotKey() {
  return JSON.stringify({
    tempo: Math.max(30, Math.min(240, Number(tempoInput.value) || 100)),
    tracks: state.tracks,
  });
}

function applySnapshot(json) {
  const data = JSON.parse(json);
  state.tracks = data.tracks;
  state.activeTrack = Math.min(state.activeTrack, state.tracks.length - 1);
  tempoInput.value = data.tempo;
  state.tempo = data.tempo;
  roll.selected = null;
  refreshRoll();
  renderTrackList();
  lastEditKey = snapshotKey();
  saveProject(true);
}

function undo() {
  if (!undoStack.length) return false;
  redoStack.push(snapshotKey());
  applySnapshot(undoStack.pop());
  statusEl.textContent = tr("已撤销", "Undone");
  return true;
}

function redo() {
  if (!redoStack.length) return false;
  undoStack.push(snapshotKey());
  applySnapshot(redoStack.pop());
  statusEl.textContent = tr("已重做", "Redone");
  return true;
}

function saveProject(skipHistory) {
  state.tempo = Math.max(30, Math.min(240, Number(tempoInput.value) || 100));
  state.snap = roll.snap;
  state.rowHeight = roll.rowH;
  localStorage.setItem(STORAGE_KEY, JSON.stringify({
    tempo: state.tempo,
    snap: state.snap,
    rowHeight: state.rowHeight,
    timeSig: state.timeSig,
    keySig: state.keySig,
    tracks: state.tracks,
    activeTrack: state.activeTrack,
    showAll: state.showAll,
  }));
  const key = snapshotKey();
  if (!skipHistory && key !== lastEditKey) {
    if (lastEditKey) {
      undoStack.push(lastEditKey);
      if (undoStack.length > 100) undoStack.shift();
    }
    redoStack.length = 0;
  }
  lastEditKey = key;
}

function usedInstruments(tracks = state.tracks) {
  return [...new Set(audibleTracks(tracks).map((t) => t.instrument))];
}

async function ensureInstruments(tracks = state.tracks) {
  const ids = usedInstruments(tracks);
  await bank.loadAll(ids, (id, done, total) => {
    statusEl.textContent = tr(`${getInstrument(id).name} 采样 ${done}/${total}`, `Loading ${instLabel(id)} ${done}/${total}`);
  });
}

// 乐器菜单：点轨道上的乐器按钮弹出，按分类分组，顶上一条搜索框。
let instMenuEl = null;

function instrumentGroups() {
  const groups = [];
  for (const id of INSTRUMENT_IDS) {
    const g = INSTRUMENTS[id].group || (getLang() === "en" ? "Other" : "其他");
    if (!groups.includes(g)) groups.push(g);
  }
  return groups;
}

function openInstrumentMenu(anchor, current, onPick) {
  const menu = instMenuEl || buildInstrumentMenu();
  menu.hidden = false;
  const search = menu.querySelector(".inst-search");
  search.value = "";
  renderInstrumentList(menu, current, "", (id) => {
    menu.hidden = true;
    onPick(id);
  });
  const r = anchor.getBoundingClientRect();
  menu.style.left = Math.min(r.left, window.innerWidth - 210) + "px";
  menu.style.top = r.bottom + 4 + "px";
  search.focus();
}

function buildInstrumentMenu() {
  const menu = document.createElement("div");
  menu.className = "inst-menu";
  menu.hidden = true;
  const search = document.createElement("input");
  search.className = "inst-search";
  search.placeholder = tr("搜索乐器或分类", "Search instrument or group");
  const list = document.createElement("div");
  list.className = "inst-list";
  menu.append(search, list);
  document.body.append(menu);
  menu.addEventListener("mousedown", (e) => e.stopPropagation());
  document.addEventListener("mousedown", () => { menu.hidden = true; });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") menu.hidden = true; });
  search.addEventListener("input", () => {
    renderInstrumentList(menu, menu.dataset.current, search.value, menu._onPick);
  });
  instMenuEl = menu;
  return menu;
}

function renderInstrumentList(menu, current, query, onPick) {
  menu.dataset.current = current || "";
  menu._onPick = onPick;
  const list = menu.querySelector(".inst-list");
  list.innerHTML = "";
  const q = String(query || "").trim().toLowerCase();
  let any = false;
  for (const g of instrumentGroups()) {
    const ids = INSTRUMENT_IDS.filter((id) => {
      if ((INSTRUMENTS[id].group || "其他") !== g && groupLabel(INSTRUMENTS[id].group || "其他") !== g) return false;
      return !q || INSTRUMENTS[id].name.toLowerCase().includes(q) || g.toLowerCase().includes(q);
    });
    if (!ids.length) continue;
    any = true;
    const head = document.createElement("div");
    head.className = "inst-group";
    head.textContent = groupLabel(g);
    list.append(head);
    for (const id of ids) {
      const item = document.createElement("div");
      item.className = "inst-item" + (id === current ? " on" : "");
      item.textContent = instLabel(id);
      item.addEventListener("click", () => onPick(id));
      list.append(item);
    }
  }
  if (!any) {
    const empty = document.createElement("div");
    empty.className = "inst-empty";
    empty.textContent = tr("没有匹配的乐器", "No matching instrument");
    list.append(empty);
  }
}

function renderTrackList() {
  trackListEl.innerHTML = "";
  state.tracks.forEach((track, i) => {
    const row = document.createElement("div");
    row.className = "track" + (i === state.activeTrack ? " active" : "");
    row.addEventListener("click", (e) => {
      if (e.target.closest("button, select, input")) return;
      selectTrack(i);
    });

    const swatch = document.createElement("span");
    swatch.className = "track-swatch";
    swatch.style.background = trackColor(i);
    swatch.title = tr("切到这条轨", "Switch to this track");

    const name = document.createElement("input");
    name.className = "track-name";
    name.value = track.name;
    name.addEventListener("change", () => {
      track.name = name.value.trim() || tr("轨道 ", "Track ") + (i + 1);
      name.value = track.name;
      saveProject();
    });

    const picker = document.createElement("button");
    picker.type = "button";
    picker.className = "inst-btn";
    picker.textContent = instLabel(track.instrument);
    picker.title = tr("换乐器", "Change instrument");
    picker.addEventListener("click", (e) => {
      e.stopPropagation();
      openInstrumentMenu(picker, track.instrument, (id) => {
        track.instrument = id;
        refitTrack(track);
        saveProject();
        if (player.playing) stopPlayback();
        renderTrackList();
        refreshRoll();
      });
    });

    const mute = document.createElement("button");
    mute.textContent = "M";
    mute.className = track.mute ? "on" : "";
    mute.title = tr("静音", "Mute");
    mute.addEventListener("click", () => {
      track.mute = !track.mute;
      saveProject();
      renderTrackList();
    });

    const solo = document.createElement("button");
    solo.textContent = "S";
    solo.className = track.solo ? "on" : "";
    solo.title = tr("独奏", "Solo");
    solo.addEventListener("click", () => {
      track.solo = !track.solo;
      saveProject();
      renderTrackList();
    });

    const del = document.createElement("button");
    del.textContent = "×";
    del.title = tr("删除轨道", "Delete track");
    del.addEventListener("click", () => {
      if (state.tracks.length <= 1) return;
      state.tracks.splice(i, 1);
      if (state.activeTrack >= state.tracks.length) state.activeTrack = state.tracks.length - 1;
      refreshRoll();
      saveProject();
      renderTrackList();
    });

    row.append(swatch, name, picker, mute, solo, del);
    trackListEl.append(row);
  });
}

function selectTrack(i) {
  state.activeTrack = i;
  refreshRoll();
  saveProject();
  renderTrackList();
  stopPlayback();
}

function addTrack() {
  state.tracks.push(newTrack(tr("轨道 ", "Track ") + (state.tracks.length + 1)));
  selectTrack(state.tracks.length - 1);
}

let rafId = 0;

function previewNote(pitch) {
  const inst = active().instrument;
  bank.load(inst).then(() => {
    const ctx = bank.ctx;
    bank.scheduleNote(ctx, ctx.destination, { pitch, start: 0, dur: 0.8, vel: 0.8 }, inst, 1, ctx.currentTime + 0.02, 0);
  }).catch(() => {});
}

function tick() {
  if (!player.playing) return;
  const tempo = Number(tempoInput.value) || 100;
  const beat = player.positionBeat(tempo);
  const endBeat = state.tracks.reduce((m, t) => t.notes.reduce((mm, n) => Math.max(mm, n.start + n.dur), m), 0);
  if (beat > endBeat + 0.25) {
    stopPlayback();
    return;
  }
  playhead.style.display = "block";
  playhead.style.left = roll.keyW + beat * PPB + "px";
  updateTimeline(beat);
  rafId = requestAnimationFrame(tick);
}

async function startPlayback() {
  if (!state.tracks.some((t) => t.notes.length)) {
    statusEl.textContent = tr("还没有音符", "No notes yet");
    return;
  }
  try {
    await ensureInstruments();
  } catch (e) {
    statusEl.textContent = tr("采样加载失败：", "Sample load failed: ") + e.message;
    return;
  }
  if (state.playFrom >= songEnd()) state.playFrom = 0;
  await player.play(state.tracks, Number(tempoInput.value) || 100, state.playFrom);
  playBtn.textContent = tr("暂停", "Pause");
  playhead.style.display = "block";
  cancelAnimationFrame(rafId);
  rafId = requestAnimationFrame(tick);
}

function stopPlayback() {
  if (player.playing) {
    const tempo = Number(tempoInput.value) || 100;
    state.playFrom = Math.max(0, Math.min(player.positionBeat(tempo), songEnd()));
  }
  player.stop();
  cancelAnimationFrame(rafId);
  playhead.style.display = "none";
  playBtn.textContent = tr("播放", "Play");
  updateTimeline(state.playFrom);
}

playBtn.addEventListener("click", () => {
  if (player.playing) stopPlayback();
  else startPlayback();
});
stopBtn.addEventListener("click", stopPlayback);

tempoInput.addEventListener("change", () => {
  const tempo = Math.max(30, Math.min(240, Number(tempoInput.value) || 100));
  tempoInput.value = tempo;
  saveProject();
  if (player.playing) {
    const beat = player.positionBeat(tempo);
    player.play(state.tracks, tempo, beat);
  }
});

keySigSelect.addEventListener("change", () => {
  applyKeySig({ fifths: Number(keySigSelect.value) });
  saveProject();
});

langSelect.addEventListener("change", () => {
  applyLang(langSelect.value);
});

timeSigSelect.addEventListener("change", () => {
  const [num, den] = timeSigSelect.value.split("/").map(Number);
  applyTimeSig({ num, den });
  saveProject();
  refreshRoll();
});

snapSelect.addEventListener("change", () => {
  roll.setSnap(Number(snapSelect.value));
  saveProject();
});

rowHInput.addEventListener("change", () => {
  const h = Math.max(8, Math.min(24, Number(rowHInput.value) || 13));
  rowHInput.value = h;
  roll.setRowHeight(h);
  saveProject();
});

document.getElementById("addTrack").addEventListener("click", addTrack);

showAllBtn.addEventListener("click", () => {
  state.showAll = !state.showAll;
  saveProject();
  refreshRoll();
});

// 把音高按八度折进乐器音域
function foldIntoRange(pitch, lo, hi) {
  let p = pitch;
  while (p < lo) p += 12;
  while (p > hi) p -= 12;
  return Math.max(0, Math.min(127, p));
}

// 换乐器后按原音高重算：新乐器装得下就还原，装不下再折回去。
// 手动拖过的音没有 src，就以实际音高为准。
function refitTrack(track) {
  const def = getInstrument(track.instrument);
  if (!def.range) return;
  const [lo, hi] = def.range;
  for (const n of track.notes) {
    if (n.src == null) continue;
    n.pitch = foldIntoRange(n.src, lo, hi);
  }
}

// 整理音域：超出范围的音按八度挪回来，原音高记在 src 里；顺手数一下按不下的和弦。
document.getElementById("fitRange").addEventListener("click", () => {
  let moved = 0;
  let dense = 0;
  for (const t of state.tracks) {
    const def = getInstrument(t.instrument);
    if (!def.range) continue;
    const [lo, hi] = def.range;
    for (const n of t.notes) {
      const p = foldIntoRange(n.src ?? n.pitch, lo, hi);
      if (p !== n.pitch) {
        if (n.src == null) n.src = n.pitch;
        n.pitch = p;
        moved += 1;
      }
    }
    const byStart = new Map();
    for (const n of t.notes) {
      const key = n.start.toFixed(4);
      byStart.set(key, (byStart.get(key) || 0) + 1);
    }
    for (const count of byStart.values()) if (count > 6) dense += 1;
  }
  saveProject();
  refreshRoll();
  const parts = [moved ? tr(`移了 ${moved} 个音`, `moved ${moved} note(s)`) : tr("音域内，没动", "already in range")];
  if (dense) parts.push(tr(`${dense} 处和弦超过六音（红框）`, `${dense} chord(s) over six notes (red)`));
  statusEl.textContent = parts.join(tr("；", "; "));
});

document.getElementById("clear").addEventListener("click", () => {
  const track = active();
  if (!track.notes.length) return;
  if (!confirm(`清空「${track.name}」的所有音符？`)) return;
  track.notes.length = 0;
  roll.selected = null;
  stopPlayback();
  saveProject();
  roll.draw();
});

document.getElementById("exportWav").addEventListener("click", async () => {
  if (!state.tracks.some((t) => t.notes.length)) {
    statusEl.textContent = tr("还没有音符", "No notes yet");
    return;
  }
  statusEl.textContent = tr("渲染中…", "Rendering…");
  try {
    await ensureInstruments();
    const blob = await renderWav(bank, state.tracks, Number(tempoInput.value) || 100);
    download(blob, "symphony-" + stamp() + ".wav");
    statusEl.textContent = tr("wav 已导出", "WAV exported");
  } catch (e) {
    statusEl.textContent = tr("导出失败：", "Export failed: ") + e.message;
  }
});

document.getElementById("exportMidi").addEventListener("click", () => {
  if (!state.tracks.some((t) => t.notes.length)) {
    statusEl.textContent = tr("还没有音符", "No notes yet");
    return;
  }
  const data = notesToMidi(state.tracks, Number(tempoInput.value) || 100, state.timeSig, state.keySig);
  download(new Blob([data], { type: "audio/midi" }), "symphony-" + stamp() + ".mid");
  statusEl.textContent = tr("MIDI 已导出", "MIDI exported");
});

document.getElementById("exportXML").addEventListener("click", () => {
  if (!state.tracks.some((t) => t.notes.length)) {
    statusEl.textContent = tr("还没有音符", "No notes yet");
    return;
  }
  const xml = buildMusicXML(Number(tempoInput.value) || 100);
  if (!xml) {
    statusEl.textContent = tr("还没有音符", "No notes yet");
    return;
  }
  download(new Blob([xml], { type: "application/vnd.recordare.musicxml+xml" }), "symphony-" + stamp() + ".musicxml");
  statusEl.textContent = tr("MusicXML 已导出", "MusicXML exported");
});

document.getElementById("exportPDF").addEventListener("click", async () => {
  if (!state.tracks.some((t) => t.notes.length)) {
    statusEl.textContent = tr("还没有音符", "No notes yet");
    return;
  }
  const xml = buildMusicXML(Number(tempoInput.value) || 100);
  if (!xml) return;
  statusEl.textContent = tr("排版中…", "Engraving…");
  try {
    const res = await fetch("/api/score-pdf", { method: "POST", body: xml });
    if (!res.ok) {
      const info = await res.json().catch(() => ({}));
      statusEl.textContent = info.error || tr("导出失败", "Export failed");
      return;
    }
    download(await res.blob(), "symphony-" + stamp() + ".pdf");
    statusEl.textContent = tr("PDF 已导出（MuseScore 排版）", "PDF exported (MuseScore)");
  } catch (e) {
    statusEl.textContent = tr("导出失败：", "Export failed: ") + e.message;
  }
});

document.getElementById("exportScore").addEventListener("click", () => {
  if (!state.tracks.some((t) => t.notes.length)) {
    statusEl.textContent = tr("还没有音符", "No notes yet");
    return;
  }
  openScore(Number(tempoInput.value) || 100);
});

document.getElementById("scoreClose").addEventListener("click", () => {
  document.getElementById("scoreModal").classList.remove("open");
});
document.getElementById("scoreDownload").addEventListener("click", downloadScoreSVG);
document.getElementById("scorePrint").addEventListener("click", printScore);

document.getElementById("importMidi").addEventListener("click", () => midiFileInput.click());

async function importMidiFile(file) {
  try {
    const parsed = parseMidi(await file.arrayBuffer());
    if (!parsed.tracks.length) {
      statusEl.textContent = tr("这个 MIDI 里没有音符", "That MIDI has no notes");
      return;
    }
    state.tracks = parsed.tracks.map((t) => ({ ...newTrack(t.name, t.instrument), notes: t.notes }));
    state.activeTrack = 0;
    tempoInput.value = parsed.tempo;
    state.tempo = parsed.tempo;
    if (parsed.timeSig) applyTimeSig(parsed.timeSig);
    if (parsed.keyFifths != null) applyKeySig({ fifths: parsed.keyFifths });
    refreshRoll();
    saveProject();
    renderTrackList();
    stopPlayback();
    statusEl.textContent = tr(`已导入 ${parsed.tracks.length} 条轨，${parsed.tempo} BPM，${state.timeSig.num}/${state.timeSig.den}`, `Imported ${parsed.tracks.length} track(s), ${parsed.tempo} BPM, ${state.timeSig.num}/${state.timeSig.den}`);
  } catch (e) {
    statusEl.textContent = tr("导入失败：", "Import failed: ") + e.message;
  }
}

midiFileInput.addEventListener("change", () => {
  const file = midiFileInput.files && midiFileInput.files[0];
  midiFileInput.value = "";
  if (file) importMidiFile(file);
});

let dragDepth = 0;
const hasFiles = (e) => e.dataTransfer && Array.from(e.dataTransfer.types || []).includes("Files");

window.addEventListener("dragenter", (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  dragDepth += 1;
  document.body.classList.add("dragging");
});

window.addEventListener("dragover", (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
});

window.addEventListener("dragleave", (e) => {
  if (!hasFiles(e)) return;
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) document.body.classList.remove("dragging");
});

window.addEventListener("drop", (e) => {
  e.preventDefault();
  dragDepth = 0;
  document.body.classList.remove("dragging");
  const files = Array.from(e.dataTransfer.files || []);
  const midi = files.find((f) => /\.(mid|midi)$/i.test(f.name));
  if (midi) importMidiFile(midi);
  else statusEl.textContent = tr("只接 .mid / .midi 文件", "Only .mid / .midi files");
});

document.addEventListener("keydown", (e) => {
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
  if (e.altKey && /^[1-9]$/.test(e.key)) {
    const i = Number(e.key) - 1;
    if (i < state.tracks.length) {
      e.preventDefault();
      selectTrack(i);
    }
  } else if (e.key === "[" || e.key === "]") {
    e.preventDefault();
    const step = e.key === "]" ? 1 : -1;
    const next = (state.activeTrack + step + state.tracks.length) % state.tracks.length;
    selectTrack(next);
  } else if (e.key === "Delete" || e.key === "Backspace") {
    if (roll.deleteSelected()) e.preventDefault();
  } else if (e.key === " ") {
    e.preventDefault();
    playBtn.click();
  } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
    e.preventDefault();
    if (e.shiftKey) redo(); else undo();
  } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
    e.preventDefault();
    redo();
  } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "c") {
    e.preventDefault();
    const n = roll.copySelection();
    if (n) statusEl.textContent = `已复制 ${n} 个音`;
  } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "v") {
    e.preventDefault();
    const n = roll.pasteAt(state.playFrom);
    if (n) statusEl.textContent = `已粘贴 ${n} 个音`;
  } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a") {
    e.preventDefault();
    statusEl.textContent = `已选中 ${roll.selectAll()} 个音`;
  }
});

function download(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

function stamp() {
  const d = new Date();
  const pad = (v) => String(v).padStart(2, "0");
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
}

renderTrackList();
updateTimeline(0);
ensureInstruments().then(() => { statusEl.textContent = tr("就绪", "Ready"); }).catch((e) => { statusEl.textContent = tr("采样加载失败：", "Sample load failed: ") + e.message; });

// 给外部（我、以后的 AI 桥）用的页面接口。直接操作轨道数据，改完立刻重绘。
window.symphony = {
  getState() {
    return JSON.parse(JSON.stringify({
      tempo: state.tempo,
      timeSig: state.timeSig,
      keySig: state.keySig,
      activeTrack: state.activeTrack,
      tracks: state.tracks,
      showAll: state.showAll,
      playFrom: state.playFrom,
    }));
  },
  setKeySig(fifths) {
    applyKeySig({ fifths });
    saveProject();
  },
  setTimeSig(num, den) {
    applyTimeSig({ num, den });
    saveProject();
    refreshRoll();
  },
  setTempo(bpm) {
    tempoInput.value = Math.max(30, Math.min(240, Number(bpm) || 100));
    tempoInput.dispatchEvent(new Event("change"));
  },
  addTrack(name, instrument = "piano") {
    state.tracks.push(newTrack(name || tr("轨道 ", "Track ") + (state.tracks.length + 1), hasInstrument(instrument) ? instrument : "piano"));
    selectTrack(state.tracks.length - 1);
    return state.activeTrack;
  },
  removeTrack(i) {
    if (state.tracks.length <= 1 || !state.tracks[i]) return;
    state.tracks.splice(i, 1);
    if (state.activeTrack >= state.tracks.length) state.activeTrack = state.tracks.length - 1;
    refreshRoll();
    renderTrackList();
    saveProject();
  },
  selectTrack(i) {
    if (state.tracks[i]) selectTrack(i);
  },
  renameTrack(i, name) {
    if (!state.tracks[i]) return;
    state.tracks[i].name = String(name || tr("轨道", "Track"));
    renderTrackList();
    saveProject();
  },
  setInstrument(i, id) {
    if (!state.tracks[i]) return;
    state.tracks[i].instrument = hasInstrument(id) ? id : "piano";
    refitTrack(state.tracks[i]);
    renderTrackList();
    refreshRoll();
    saveProject();
  },
  // 按乐器整体换音（AI 用）：第一条用这件乐器的轨生效
  setNotesByInstrument(id, notes) {
    const idx = state.tracks.findIndex((t) => t.instrument === id);
    if (idx < 0) return;
    this.setNotes(idx, notes);
  },
  setNotes(i, notes) {
    if (!state.tracks[i] || !Array.isArray(notes)) return;
    state.tracks[i].notes = notes.map((n) => ({
      pitch: Math.max(0, Math.min(127, Math.round(n.pitch))),
      start: Math.max(0, Number(n.start) || 0),
      dur: Math.max(0.0625, Number(n.dur) || 0.25),
      vel: n.vel == null ? 0.8 : Math.max(0.01, Math.min(1, Number(n.vel))),
    }));
    if (i === state.activeTrack) refreshRoll();
    saveProject();
  },
  addNote(i, note) {
    if (!state.tracks[i]) return;
    this.setNotes(i, [...state.tracks[i].notes, note]);
  },
  clearTrack(i) {
    if (state.tracks[i]) this.setNotes(i, []);
  },
  setShowAll(on) {
    state.showAll = !!on;
    refreshRoll();
    saveProject();
  },
  save() {
    saveProject();
  },
  // 整份替换，替换前把当前项目存到 symphony-backup
  replaceProject(data) {
    try {
      localStorage.setItem("symphony-backup", localStorage.getItem(STORAGE_KEY) || "");
    } catch (e) { /* 存不下就算了 */ }
    if (!data || !Array.isArray(data.tracks) || !data.tracks.length) return;
    state.tracks = data.tracks.map((t, i) => ({
      name: t.name || tr("轨道 ", "Track ") + (i + 1),
      instrument: hasInstrument(t.instrument) ? t.instrument : "piano",
      notes: Array.isArray(t.notes) ? t.notes : [],
      mute: !!t.mute,
      solo: !!t.solo,
    }));
    state.activeTrack = 0;
    if (data.tempo) tempoInput.value = Math.max(30, Math.min(240, Number(data.tempo) || 100));
    refreshRoll();
    renderTrackList();
    saveProject();
    statusEl.textContent = tr("已载入新项目", "Project loaded");
  },
};

// 本地指令通道：服务端队列 -> 页面执行。刷新后生效。
async function pollCommands() {
  try {
    const res = await fetch("/api/commands", { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      for (const cmd of data.commands || []) {
        const fn = window.symphony && window.symphony[cmd.method];
        if (typeof fn === "function") {
          try { fn.apply(window.symphony, cmd.args || []); } catch (e) { console.error(e); }
        }
      }
    }
  } catch (e) { /* 服务没开也不影响 */ }
  setTimeout(pollCommands, 400);
}
if (location.protocol === "http:" || location.protocol === "https:") pollCommands();
