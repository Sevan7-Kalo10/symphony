# Symphony

浏览器里的钢琴卷帘音序器。纯前端（HTML/JS/CSS）＋ 一个本地 Python 静态服务器，没有构建步骤，没有框架，没有依赖。

## 跑起来

双击 `启动.bat`（Windows），或者：

```
cd 项目所在目录
python server.py
```

然后打开 http://127.0.0.1:8123/ 。想换端口改 `server.py` 顶上的 `PORT`。

需要 Python 3.8+，只用标准库。浏览器用 Chrome/Edge。

## 有什么

- 钢琴卷帘编辑，多轨，每轨独立颜色
- 21 件采样乐器，按分类选，输入名称或分类都能筛：
  - 键盘：钢琴、管风琴、簧风琴
  - 弦乐：小提琴、大提琴、低音提琴、竖琴
  - 弹拨：原声吉他、尼龙弦吉他、电吉他、电贝斯
  - 木管：长笛、单簧管、巴松、萨克斯
  - 铜管：圆号、小号、长号、大号
  - 打击：马林巴、木琴
- 每件乐器有音域：卷帘只画这件乐器发得出的音；换乐器后点「整理音域」，超出范围的音按八度挪回来——原音高记着，换回宽音域的乐器会自动还原
- 拍号：4/4、3/4、2/4、6/8、9/8、12/8，小节线、ABC、MusicXML、MIDI 都跟着走；导入的 MIDI 自带拍号就自动读
- 调号：升降号按调号拼写（降 E 大调里写 B♭ 而不是 A♯），ABC、MusicXML、MIDI 都带；导入的 MIDI 自带调号就自动读
- 界面中英双语，顶栏的「语言」切换，选择记在浏览器里
- MIDI 导入 / 导出
- 离线渲染导出 WAV
- 乐谱：
  - `乐谱` 按钮看快速预览（abcjs，MIT）
  - `导出 MusicXML` 出标准乐谱文件，MuseScore/Sibelius/Finale 都能开，AI 也能直接解析
  - `导出 PDF` 由服务端调用本机 MuseScore 排版导出；没装 MuseScore 会提示
- 合轨、Alt 叠音、Alt+数字与 `[` `]` 切轨
- 撤销 / 重做（Ctrl+Z、Ctrl+Shift+Z 或 Ctrl+Y），多选复制粘贴（Ctrl+A / Ctrl+C / Ctrl+V，Shift+点加选）

## 用 AI 写谱

页面把控制器挂在 `window.symphony` 上。服务端 `/api/commands` 是个队列，页面每 400ms 拉一次并执行——本地脚本或本地 AI 往这儿 POST，就是直接操作开着的那台琴：

```
curl -X POST http://127.0.0.1:8123/api/commands -H "Content-Type: application/json" \
  -d '[{"method":"setNotes","args":[0,[{"pitch":60,"start":0,"dur":1,"vel":0.8}]]}]'
```

能调的方法：`getState`、`setTempo`、`addTrack`、`removeTrack`、`selectTrack`、`renameTrack`、`setInstrument`、`setNotes`、`addNote`、`clearTrack`、`setShowAll`、`save`、`replaceProject`。

音符是 `{pitch, start, dur, vel}`，start 和 dur 的单位是拍，pitch 用 MIDI 编号。要让某个 AI 接上来，把这条 curl 交给它能执行命令就行。

## 采样来源

- 钢琴：Salamander Grand Piano（CC-BY 3.0，Alexander Holm）
- 小提琴、大提琴、长笛、单簧管、低音提琴、马林巴：VSCO 2 Community Edition（CC0）
- 原声吉他、尼龙弦吉他、电吉他、电贝斯、巴松、萨克斯、圆号、小号、长号、大号、管风琴、簧风琴、竖琴、木琴：tonejs-instruments 采样集（CC-BY 3.0，作者 nbrosowsky）

代码 MIT，采样各自的许可证见上。

## 结构

```
index.html      页面骨架
style.css       样式
js/instruments.js  乐器与采样表
js/audio.js     采样播放、离线渲染
js/roll.js      钢琴卷帘
js/midi.js      MIDI 读写
js/score.js     乐谱视图（音轨 -> ABC -> abcjs）
js/vendor/      第三方库（abcjs-basic-min.js 6.7.3）
js/app.js       主逻辑、window.symphony
server.py       静态服务 + 指令队列
samples/        采样（mp3）
test/           开发期的截图与冒烟脚本
```

## PDF 导出

需要装 MuseScore 4（`winget install Musescore.Musescore`）。服务端找到 `MuseScore4.exe` 就用它把 MusicXML 排成 PDF；找不到会返回提示，不影响其他功能。

## 还没做

- 音频文件直接导入当乐器（`registerInstrument` 接口已留，含音高自动判定）
