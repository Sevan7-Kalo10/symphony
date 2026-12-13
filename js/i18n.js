// 界面语言：中文 / English。选择存在 localStorage，默认跟浏览器语言走。
// 用法：t("中文", "English")；页面上的静态文字用 data-zh / data-en 两个属性。

const KEY = "symphony-lang";
let lang = null;

export function getLang() {
  if (!lang) {
    const saved = localStorage.getItem(KEY);
    if (saved === "zh" || saved === "en") lang = saved;
    else lang = String(navigator.language || "").toLowerCase().startsWith("zh") ? "zh" : "en";
  }
  return lang;
}

export function setLang(next) {
  lang = next === "en" ? "en" : "zh";
  localStorage.setItem(KEY, lang);
  applyDom();
}

// 按当前语言取一条文案
export function t(zh, en) {
  return getLang() === "en" ? en : zh;
}

// 把带 data-zh / data-en 的节点刷一遍
export function applyDom(root = document) {
  const en = getLang() === "en";
  for (const el of root.querySelectorAll("[data-zh]")) {
    const v = en ? (el.dataset.en ?? el.dataset.zh) : el.dataset.zh;
    if (el.dataset.attr === "placeholder") el.placeholder = v;
    else if (el.dataset.attr === "title") el.title = v;
    else el.textContent = v;
  }
}
