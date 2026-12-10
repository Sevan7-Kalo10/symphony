// 音色定义：每个乐器几个采样根音，播放时按最近的根音变调。
// 采样来源：钢琴 Salamander (CC-BY)，管弦乐与马林巴 VSCO 2 Community Edition (CC0)，
// 其余来自 nbrosowsky/tonejs-instruments 的采样集 (CC-BY 3.0)。

export const INSTRUMENTS = {
  piano: {
    name: "钢琴",
    group: "键盘",
    path: "samples/piano/",
    roots: { 24: "C1.mp3", 36: "C2.mp3", 48: "C3.mp3", 60: "C4.mp3", 72: "C5.mp3", 84: "C6.mp3", 96: "C7.mp3", 108: "C8.mp3" },
  },
  organ: {
    name: "管风琴",
    group: "键盘",
    path: "samples/organ/",
    roots: { 24: "C1.mp3", 48: "C3.mp3", 72: "C5.mp3", 84: "C6.mp3" },
  },
  harmonium: {
    name: "簧风琴",
    group: "键盘",
    path: "samples/harmonium/",
    roots: { 36: "C2.mp3", 48: "C3.mp3", 60: "C4.mp3", 72: "C5.mp3" },
  },
  violin: {
    name: "小提琴",
    group: "弦乐",
    path: "samples/violin/",
    roots: { 60: "C4.mp3", 72: "C5.mp3", 84: "C6.mp3" },
  },
  cello: {
    name: "大提琴",
    group: "弦乐",
    path: "samples/cello/",
    roots: { 48: "C3.mp3", 55: "G3.mp3", 62: "D4.mp3" },
  },
  bass: {
    name: "低音提琴",
    group: "弦乐",
    path: "samples/bass/",
    roots: { 24: "C1.mp3", 40: "E2.mp3", 44: "Gs2.mp3" },
  },
  harp: {
    name: "竖琴",
    group: "弦乐",
    path: "samples/harp/",
    roots: { 48: "C3.mp3", 62: "D4.mp3", 72: "C5.mp3", 79: "G5.mp3" },
  },
  guitar: {
    name: "原声吉他",
    group: "弹拨",
    path: "samples/guitar/",
    roots: { 45: "A2.mp3", 57: "A3.mp3", 69: "A4.mp3" },
  },
  nguitar: {
    name: "尼龙弦吉他",
    group: "弹拨",
    path: "samples/nguitar/",
    roots: { 45: "A2.mp3", 57: "A3.mp3", 69: "A4.mp3", 81: "A5.mp3" },
  },
  eguitar: {
    name: "电吉他",
    group: "弹拨",
    path: "samples/eguitar/",
    roots: { 48: "C3.mp3", 60: "C4.mp3", 72: "C5.mp3", 84: "C6.mp3" },
  },
  ebass: {
    name: "电贝斯",
    group: "弹拨",
    path: "samples/ebass/",
    roots: { 28: "E1.mp3", 40: "E2.mp3", 52: "E3.mp3", 64: "E4.mp3" },
  },
  flute: {
    name: "长笛",
    group: "木管",
    path: "samples/flute/",
    roots: { 48: "C3.mp3", 60: "C4.mp3", 72: "C5.mp3" },
  },
  clarinet: {
    name: "单簧管",
    group: "木管",
    path: "samples/clarinet/",
    roots: { 50: "D3.mp3", 65: "F4.mp3", 70: "As4.mp3" },
  },
  bassoon: {
    name: "巴松",
    group: "木管",
    path: "samples/bassoon/",
    roots: { 43: "G2.mp3", 55: "G3.mp3", 67: "G4.mp3" },
  },
  sax: {
    name: "萨克斯",
    group: "木管",
    path: "samples/sax/",
    roots: { 60: "C4.mp3", 67: "G4.mp3", 72: "C5.mp3", 79: "G5.mp3" },
  },
  horn: {
    name: "圆号",
    group: "铜管",
    path: "samples/horn/",
    roots: { 36: "C2.mp3", 53: "F3.mp3", 60: "C4.mp3", 74: "D5.mp3" },
  },
  trumpet: {
    name: "小号",
    group: "铜管",
    path: "samples/trumpet/",
    roots: { 60: "C4.mp3", 67: "G4.mp3", 74: "D5.mp3", 81: "A5.mp3" },
  },
  trombone: {
    name: "长号",
    group: "铜管",
    path: "samples/trombone/",
    roots: { 48: "C3.mp3", 58: "As3.mp3", 65: "F4.mp3" },
  },
  tuba: {
    name: "大号",
    group: "铜管",
    path: "samples/tuba/",
    roots: { 29: "F1.mp3", 41: "F2.mp3", 46: "As2.mp3", 50: "D3.mp3" },
  },
  marimba: {
    name: "马林巴",
    group: "打击",
    path: "samples/marimba/",
    roots: { 36: "C2.mp3", 60: "C4.mp3", 84: "C6.mp3" },
  },
  xylophone: {
    name: "木琴",
    group: "打击",
    path: "samples/xylophone/",
    roots: { 72: "C5.mp3", 84: "C6.mp3", 96: "C7.mp3", 108: "C8.mp3" },
  },
};

export const INSTRUMENT_IDS = Object.keys(INSTRUMENTS);

export function instrumentLabel(id) {
  return (INSTRUMENTS[id] || INSTRUMENTS.piano).name;
}

// 「名称（分类）」形式的全名，乐器选择框就显示它，顺带能按分类搜。
export function instrumentFullName(id) {
  const def = INSTRUMENTS[id] || INSTRUMENTS.piano;
  return def.group ? `${def.name}（${def.group}）` : def.name;
}

// 从显示名反查 id，也接受只输名称、只输分类或乱输。
export function resolveInstrument(text) {
  const q = String(text || "").trim().toLowerCase();
  if (!q) return null;
  for (const id of INSTRUMENT_IDS) {
    if (id.toLowerCase() === q || INSTRUMENTS[id].name === q) return id;
  }
  for (const id of INSTRUMENT_IDS) {
    const def = INSTRUMENTS[id];
    if (instrumentFullName(id) === String(text).trim()) return id;
  }
  const loose = INSTRUMENT_IDS.filter((id) => {
    const def = INSTRUMENTS[id];
    return def.name.includes(q) || (def.group || "").includes(q);
  });
  return loose.length === 1 ? loose[0] : null;
}

// 运行时注册表。以后做「导入音频当乐器」时，把检测出的根音和采样地址
// 组装成和上面同形状的定义，调 registerInstrument 注册，再把轨道的
// instrument 指向这个 id 即可，播放与导出不需要改。
const registry = new Map();

export function registerInstrument(id, def) {
  registry.set(id, def);
}

export function getInstrument(id) {
  return registry.get(id) || INSTRUMENTS[id] || INSTRUMENTS.piano;
}

export function hasInstrument(id) {
  return registry.has(id) || Object.prototype.hasOwnProperty.call(INSTRUMENTS, id);
}
