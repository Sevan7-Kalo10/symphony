// 音色定义：每个乐器几个采样根音，播放时按最近的根音变调。
// 采样来源：钢琴 Salamander (CC-BY)，管弦乐 VSCO 2 Community Edition (CC0)，
// 吉他 tonejs-instruments，马林巴 VSCO 2 (CC0)。

export const INSTRUMENTS = {
  piano: {
    name: "钢琴",
    path: "samples/piano/",
    roots: { 24: "C1.mp3", 36: "C2.mp3", 48: "C3.mp3", 60: "C4.mp3", 72: "C5.mp3", 84: "C6.mp3", 96: "C7.mp3", 108: "C8.mp3" },
  },
  violin: {
    name: "小提琴",
    path: "samples/violin/",
    roots: { 60: "C4.mp3", 72: "C5.mp3", 84: "C6.mp3" },
  },
  cello: {
    name: "大提琴",
    path: "samples/cello/",
    roots: { 48: "C3.mp3", 55: "G3.mp3", 62: "D4.mp3" },
  },
  flute: {
    name: "长笛",
    path: "samples/flute/",
    roots: { 48: "C3.mp3", 60: "C4.mp3", 72: "C5.mp3" },
  },
  clarinet: {
    name: "单簧管",
    path: "samples/clarinet/",
    roots: { 50: "D3.mp3", 65: "F4.mp3", 70: "As4.mp3" },
  },
  bass: {
    name: "低音提琴",
    path: "samples/bass/",
    roots: { 24: "C1.mp3", 40: "E2.mp3", 44: "Gs2.mp3" },
  },
  guitar: {
    name: "原声吉他",
    path: "samples/guitar/",
    roots: { 45: "A2.mp3", 57: "A3.mp3", 69: "A4.mp3" },
  },
  marimba: {
    name: "马林巴",
    path: "samples/marimba/",
    roots: { 36: "C2.mp3", 60: "C4.mp3", 84: "C6.mp3" },
  },
};

export const INSTRUMENT_IDS = Object.keys(INSTRUMENTS);

export function instrumentLabel(id) {
  return (INSTRUMENTS[id] || INSTRUMENTS.piano).name;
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
