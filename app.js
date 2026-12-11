/* Sticker Studio · 贴纸上架助手
 * 全部在浏览器本地运行：AI 去背景用 @imgly/background-removal（ONNX 模型在浏览器里跑），
 * 导出 2800x2800 透明 PNG，文案按 Redbubble 上架规范自动生成。
 * 不上传图片到任何服务器，不调用任何付费 API。
 */
'use strict';

/* ---------- DOM ---------- */
const $ = (id) => document.getElementById(id);
const tabImage = $('tabImage'), tabText = $('tabText');
const paneImage = $('paneImage'), paneText = $('paneText');
const dropzone = $('dropzone'), fileInput = $('fileInput'), pickFile = $('pickFile');
const imgMeta = $('imgMeta');
const phraseInput = $('phraseInput'), textColor = $('textColor'), outlineColor = $('outlineColor');
const bgShape = $('bgShape'), renderTextBtn = $('renderTextBtn');
const bgTools = $('bgTools'), aiRemoveBtn = $('aiRemoveBtn'), aiStatus = $('aiStatus');
const tolRange = $('tolRange'), tolVal = $('tolVal'), manualRemoveBtn = $('manualRemoveBtn');
const resetBtn = $('resetBtn'), pickedColor = $('pickedColor');
const previewCanvas = $('previewCanvas'), previewStatus = $('previewStatus');
const downloadPngBtn = $('downloadPngBtn'), downloadAllBtn = $('downloadAllBtn');
const promptInput = $('promptInput'), genListingBtn = $('genListingBtn');
const titleOut = $('titleOut'), tagsOut = $('tagsOut'), descOut = $('descOut');
const tagCount = $('tagCount'), copyListingBtn = $('copyListingBtn'), copyStatus = $('copyStatus');
const pctx = previewCanvas.getContext('2d');

/* ---------- 状态 ---------- */
let mode = 'image';            // 'image' | 'text'
let originalCanvas = null;     // 上传的原图（离屏 canvas）
let workCanvas = null;         // 当前处理结果（离屏 canvas）
let pickedRGB = null;          // 手动取色
let currentFileName = 'sticker';

/* ---------- 工具 ---------- */
function elCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}
function setStatus(node, msg, kind) {
  node.textContent = msg;
  node.className = 'status' + (kind ? ' ' + kind : '');
}
function downloadBlob(blob, filename) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

/* ---------- 预览 ---------- */
function renderPreview() {
  pctx.clearRect(0, 0, previewCanvas.width, previewCanvas.height);
  if (!workCanvas) return;
  const s = Math.min(previewCanvas.width / workCanvas.width, previewCanvas.height / workCanvas.height);
  const w = workCanvas.width * s, h = workCanvas.height * s;
  pctx.drawImage(workCanvas, (previewCanvas.width - w) / 2, (previewCanvas.height - h) / 2, w, h);
}
function markReady(msg) {
  renderPreview();
  downloadPngBtn.disabled = false;
  downloadAllBtn.disabled = false;
  setStatus(previewStatus, msg || '已就绪：可以导出 2800×2800 透明 PNG 或一键下载全部上架材料。', 'ok');
}

/* ---------- 页签 ---------- */
function switchTab(next) {
  mode = next;
  const isImage = next === 'image';
  tabImage.classList.toggle('active', isImage);
  tabText.classList.toggle('active', !isImage);
  tabImage.setAttribute('aria-selected', String(isImage));
  tabText.setAttribute('aria-selected', String(!isImage));
  paneImage.classList.toggle('hidden', !isImage);
  paneText.classList.toggle('hidden', isImage);
}
tabImage.addEventListener('click', () => switchTab('image'));
tabText.addEventListener('click', () => switchTab('text'));

/* ---------- 上传图片 ---------- */
async function handleFile(file) {
  if (!file || !file.type.startsWith('image/')) {
    setStatus(previewStatus, '请选择一张图片文件（JPG / PNG / WebP）。', 'err');
    return;
  }
  try {
    const img = await loadImage(URL.createObjectURL(file));
    const maxSide = 1600;
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    originalCanvas = elCanvas(Math.round(img.naturalWidth * scale), Math.round(img.naturalHeight * scale));
    originalCanvas.getContext('2d').drawImage(img, 0, 0, originalCanvas.width, originalCanvas.height);
    workCanvas = originalCanvas;
    currentFileName = file.name.replace(/\.[^.]+$/, '') || 'sticker';
    imgMeta.classList.remove('hidden');
    imgMeta.textContent = `已上传：${file.name}（${img.naturalWidth}×${img.naturalHeight}）`;
    bgTools.classList.remove('hidden');
    pickedRGB = null;
    setStatus(pickedColor, '未取色：先点预览图上的背景区域');
    markReady('原图已载入。点“AI 一键去背景”，或用手动去底色。');
    if (!promptInput.value.trim()) {
      promptInput.value = currentFileName.replace(/[-_]+/g, ' ');
      generateListing();
    }
  } catch (e) {
    setStatus(previewStatus, '图片读取失败，请换一张图再试。', 'err');
  }
}
pickFile.addEventListener('click', (e) => { e.stopPropagation(); fileInput.click(); });
dropzone.addEventListener('click', () => fileInput.click());
dropzone.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') fileInput.click(); });
fileInput.addEventListener('change', () => handleFile(fileInput.files[0]));
['dragenter', 'dragover'].forEach((ev) => dropzone.addEventListener(ev, (e) => { e.preventDefault(); dropzone.classList.add('drag'); }));
['dragleave', 'drop'].forEach((ev) => dropzone.addEventListener(ev, (e) => { e.preventDefault(); dropzone.classList.remove('drag'); }));
dropzone.addEventListener('drop', (e) => handleFile(e.dataTransfer.files[0]));

/* ---------- AI 去背景 ---------- */
let imglyPromise = null;
function loadImgly() {
  if (!imglyPromise) {
    // 浏览器端 ONNX 模型，首次使用需下载约 40MB 模型文件
    imglyPromise = import('https://esm.sh/@imgly/background-removal');
  }
  return imglyPromise;
}
aiRemoveBtn.addEventListener('click', async () => {
  if (!workCanvas) return;
  aiRemoveBtn.disabled = true;
  setStatus(aiStatus, '正在加载本地 AI 模型（首次约 40MB，之后秒开）…');
  try {
    const { removeBackground } = await loadImgly();
    setStatus(aiStatus, '模型已就绪，正在去背景…');
    const blob = await new Promise((res, rej) => workCanvas.toBlob((b) => b ? res(b) : rej(new Error('toBlob failed')), 'image/png'));
    const out = await removeBackground(blob, {
      progress: (key, current, total) => {
        if (total > 0) setStatus(aiStatus, `AI 处理中… ${Math.round((current / total) * 100)}%`);
      },
    });
    const img = await loadImage(URL.createObjectURL(out));
    const c = elCanvas(img.naturalWidth, img.naturalHeight);
    c.getContext('2d').drawImage(img, 0, 0);
    workCanvas = c;
    markReady('AI 去背景完成。检查一下边缘，不满意可以点“恢复原图”重来。');
    setStatus(aiStatus, 'AI 去背景完成 ✓', 'ok');
  } catch (e) {
    console.error(e);
    setStatus(aiStatus, 'AI 去背景失败（可能是模型 CDN 被挡）。请用下面的“手动去底色”，纯色背景一样好用。', 'err');
  } finally {
    aiRemoveBtn.disabled = false;
  }
});

/* ---------- 手动去底色（点击取色 + 边缘连通洪水填充） ---------- */
previewCanvas.addEventListener('click', (e) => {
  if (!workCanvas || mode !== 'image') return;
  const rect = previewCanvas.getBoundingClientRect();
  const px = (e.clientX - rect.left) / rect.width * previewCanvas.width;
  const py = (e.clientY - rect.top) / rect.height * previewCanvas.height;
  const s = Math.min(previewCanvas.width / workCanvas.width, previewCanvas.height / workCanvas.height);
  const ox = (previewCanvas.width - workCanvas.width * s) / 2;
  const oy = (previewCanvas.height - workCanvas.height * s) / 2;
  const wx = Math.floor((px - ox) / s), wy = Math.floor((py - oy) / s);
  if (wx < 0 || wy < 0 || wx >= workCanvas.width || wy >= workCanvas.height) return;
  const d = workCanvas.getContext('2d').getImageData(wx, wy, 1, 1).data;
  pickedRGB = [d[0], d[1], d[2]];
  setStatus(pickedColor, `已取色：rgb(${d[0]}, ${d[1]}, ${d[2]})，再点“按取色去底”。`, 'ok');
});
tolRange.addEventListener('input', () => { tolVal.textContent = tolRange.value; });

manualRemoveBtn.addEventListener('click', () => {
  if (!workCanvas || !pickedRGB) {
    setStatus(pickedColor, '先在预览图上点一下背景区域取色。', 'err');
    return;
  }
  const tol = Number(tolRange.value);
  const src = workCanvas;
  // 在缩小图上做洪水填充（只清除与边缘连通的同色区域，主体内部同色不会被误伤）
  const maxSide = 600;
  const scale = Math.min(1, maxSide / Math.max(src.width, src.height));
  const sw = Math.max(1, Math.round(src.width * scale));
  const sh = Math.max(1, Math.round(src.height * scale));
  const small = elCanvas(sw, sh);
  const sctx = small.getContext('2d');
  sctx.drawImage(src, 0, 0, sw, sh);
  const imgData = sctx.getImageData(0, 0, sw, sh);
  const data = imgData.data;
  const [pr, pg, pb] = pickedRGB;
  const dist2 = (i) => {
    const dr = data[i] - pr, dg = data[i + 1] - pg, db = data[i + 2] - pb;
    return dr * dr + dg * dg + db * db;
  };
  const tol2 = tol * tol;
  const visited = new Uint8Array(sw * sh);
  const mask = elCanvas(sw, sh);
  const mctx = mask.getContext('2d');
  const mImg = mctx.createImageData(sw, sh);
  const stack = [];
  const pushIf = (x, y) => {
    if (x < 0 || y < 0 || x >= sw || y >= sh) return;
    const idx = y * sw + x;
    if (visited[idx]) return;
    visited[idx] = 1;
    if (dist2(idx * 4) <= tol2) stack.push(idx);
  };
  for (let x = 0; x < sw; x++) { pushIf(x, 0); pushIf(x, sh - 1); }
  for (let y = 0; y < sh; y++) { pushIf(0, y); pushIf(sw - 1, y); }
  while (stack.length) {
    const idx = stack.pop();
    const x = idx % sw, y = (idx / sw) | 0;
    mImg.data[idx * 4 + 3] = 255; // 标记为“要清除”
    pushIf(x + 1, y); pushIf(x - 1, y); pushIf(x, y + 1); pushIf(x, y - 1);
  }
  mctx.putImageData(mImg, 0, 0);
  // 轻微羽化边缘
  const maskBlur = elCanvas(sw, sh);
  const bctx = maskBlur.getContext('2d');
  bctx.filter = 'blur(1px)';
  bctx.drawImage(mask, 0, 0);
  // 把遮罩放大应用到原图
  const out = elCanvas(src.width, src.height);
  const octx = out.getContext('2d');
  octx.drawImage(src, 0, 0);
  octx.globalCompositeOperation = 'destination-out';
  octx.drawImage(maskBlur, 0, 0, src.width, src.height);
  octx.globalCompositeOperation = 'source-over';
  workCanvas = out;
  markReady('手动去底完成。边缘如果有残留，可以调大容差再点一次。');
});

resetBtn.addEventListener('click', () => {
  if (!originalCanvas) return;
  workCanvas = originalCanvas;
  markReady('已恢复原图。');
});

/* ---------- 文字贴纸 ---------- */
async function ensureFont() {
  try {
    await document.fonts.load('700 100px Fredoka');
    await document.fonts.ready;
  } catch (e) { /* 用系统字体兜底 */ }
}
function wrapText(ctx, text, maxWidth) {
  const words = text.split(/\s+/).filter(Boolean);
  if (!words.length) return [text];
  const lines = [];
  let line = '';
  for (const w of words) {
    const test = line ? line + ' ' + w : w;
    if (ctx.measureText(test).width <= maxWidth || !line) line = test;
    else { lines.push(line); line = w; }
  }
  if (line) lines.push(line);
  return lines;
}
renderTextBtn.addEventListener('click', async () => {
  const text = phraseInput.value.trim();
  if (!text) {
    setStatus(previewStatus, '先输入一句话，比如 Good Vibes Only。', 'err');
    return;
  }
  renderTextBtn.disabled = true;
  setStatus(previewStatus, '正在渲染文字贴纸…');
  await ensureFont();
  const S = 1200;
  const c = elCanvas(S, S);
  const ctx = c.getContext('2d');
  const pad = 90;
  // 底色形状
  const shape = bgShape.value;
  if (shape !== 'none') {
    ctx.fillStyle = '#fff6ec';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 26;
    ctx.beginPath();
    if (shape === 'circle') ctx.arc(S / 2, S / 2, S / 2 - 70, 0, Math.PI * 2);
    else ctx.roundRect(70, 70, S - 140, S - 140, 150);
    ctx.fill();
    ctx.stroke();
  }
  // 自动适配字号
  let size = 230;
  let lines = [];
  const fontFor = (s) => `700 ${s}px Fredoka, "Arial Rounded MT Bold", "Noto Sans SC", sans-serif`;
  while (size > 60) {
    ctx.font = fontFor(size);
    lines = wrapText(ctx, text, S - pad * 2);
    const lineH = size * 1.18;
    if (lines.length <= 3 && lines.length * lineH <= S - pad * 2) break;
    size -= 10;
  }
  ctx.font = fontFor(size);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  const lineH = size * 1.18;
  const totalH = lines.length * lineH;
  let y = S / 2 - totalH / 2 + lineH / 2;
  ctx.shadowColor = 'rgba(0,0,0,0.18)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 8;
  for (const line of lines) {
    ctx.strokeStyle = outlineColor.value;
    ctx.lineWidth = Math.max(10, size * 0.16);
    ctx.strokeText(line, S / 2, y);
    ctx.fillStyle = textColor.value;
    ctx.fillText(line, S / 2, y);
    y += lineH;
  }
  ctx.shadowColor = 'transparent';
  workCanvas = c;
  originalCanvas = c;
  currentFileName = text.replace(/[^\w\u4e00-\u9fa5]+/g, '-').slice(0, 30) || 'text-sticker';
  bgTools.classList.add('hidden');
  markReady('文字贴纸已生成。可以直接导出，或去右边生成上架文案。');
  if (!promptInput.value.trim()) {
    promptInput.value = text;
    generateListing();
  }
  renderTextBtn.disabled = false;
});

/* ---------- 上架文案生成（Redbubble 规范） ---------- */
// 参考：阿里第一批 6 张猫贴纸的真实上架文案（标题/15 标签/描述结构）
const CN_EN = {
  '橘猫': 'orange tabby cat', '橘': 'orange', '三花': 'calico cat', '三花猫': 'calico cat',
  '奶油': 'cream', '黑猫': 'black cat', '白猫': 'white cat', '灰猫': 'grey cat',
  '猫': 'cat', '猫咪': 'cat', '小猫': 'kitten', '狗': 'dog', '狗狗': 'dog',
  '兔子': 'bunny rabbit', '兔': 'rabbit', '熊猫': 'panda', '熊': 'bear',
  '鸟': 'bird', '鱼': 'fish', '花': 'flower', '花朵': 'flower',
  '爱心': 'heart', '心': 'heart', '墨镜': 'sunglasses', '太阳镜': 'sunglasses',
  '茶杯': 'teacup', '咖啡': 'coffee', '招手': 'waving hello', '挥手': 'waving',
  '睡觉': 'sleeping', '抱': 'holding', '戴': 'wearing', '酷': 'cool',
  '可爱': 'cute', '卡哇伊': 'kawaii', '加油': 'you can do it', '好运': 'good luck',
  '微笑': 'smile', '开心': 'happy', '春天': 'spring', '圣诞': 'christmas',
};
const ANIMAL_WORDS = ['cat', 'kitten', 'dog', 'puppy', 'rabbit', 'bunny', 'panda', 'bear', 'bird', 'fish', 'fox', 'owl', 'frog'];
const ACTION_WORDS = new Set(['waving', 'sleeping', 'holding', 'wearing', 'sitting', 'jumping', 'playing', 'reading', 'drinking', 'flying', 'hugging', 'napping']);
const DESCRIPTOR_WORDS = new Set(['orange', 'white', 'black', 'grey', 'gray', 'cream', 'calico', 'brown', 'pink', 'blue', 'red', 'yellow', 'green', 'purple', 'tabby', 'cute', 'cool', 'happy', 'sweet', 'little', 'big', 'fluffy']);
const NOUN_WORDS = new Set([...ANIMAL_WORDS, 'fish', 'flower', 'heart', 'teacup', 'sunglasses', 'coffee', 'star', 'moon', 'rainbow', 'strawberry', 'cake', 'book', 'music', 'balloon', 'tea', 'sun', 'cherry']);
const STOP = new Set(['the', 'a', 'an', 'and', 'with', 'of', 'for', 'in', 'on', 'my', 'to', 'is']);

function parseSubject(raw) {
  let text = (raw || '').trim();
  if (!text) return { subject: '', keywords: [], animal: null };
  // 中文关键词映射（长词优先）
  const keys = Object.keys(CN_EN).sort((a, b) => b.length - a.length);
  for (const k of keys) {
    if (text.includes(k)) text = text.split(k).join(' ' + CN_EN[k] + ' ');
  }
  const words = text.toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').split(/[\s-]+/).filter((w) => w && !STOP.has(w));
  if (!words.length) return { subject: '', keywords: [], animal: null };
  const animal = words.find((w) => ANIMAL_WORDS.includes(w)) || null;
  // 语序整理：动物前面的修饰词 + 动物 + 动作 + 其余（更像自然英文标题）
  // 注意：“red fish”里的 red 修饰的是鱼不是猫，只取动物前面的词作修饰词
  let ordered, descriptors = [];
  if (animal) {
    const ai = words.indexOf(animal);
    descriptors = words.slice(0, ai).filter((w) => DESCRIPTOR_WORDS.has(w));
    const after = words.slice(ai + 1);
    const actions = after.filter((w) => ACTION_WORDS.has(w));
    const rest = after.filter((w) => !ACTION_WORDS.has(w));
    ordered = [...descriptors, animal, ...actions, ...rest];
  } else {
    ordered = words;
  }
  const subject = ordered.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
  return { subject, keywords: words, animal, descriptors };
}
function uniq(arr) {
  return [...new Set(arr.map((s) => s.trim().toLowerCase()).filter(Boolean))];
}
function titleCase(s) {
  return s.split(' ').map((w) => w ? w.charAt(0).toUpperCase() + w.slice(1) : w).join(' ');
}

const GENERIC_TAGS = ['cute sticker', 'kawaii sticker', 'cute animal', 'pet lover', 'adorable', 'kawaii', 'aesthetic sticker', 'cute', 'sticker lover', 'animal sticker', 'happy sticker', 'gift for pet lover', 'funny sticker', 'cozy vibes', 'sweet sticker'];

function generateListing() {
  const raw = promptInput.value.trim();
  const { subject, keywords, animal, descriptors } = parseSubject(raw);
  if (!subject) {
    titleOut.value = 'Cute Kawaii Sticker';
    tagsOut.value = GENERIC_TAGS.join(', ');
    tagCount.textContent = '（15 个）';
    descOut.value = 'A cute kawaii sticker, designed in a sweet kawaii style. Perfect for sticker collectors — stick it on your laptop, water bottle, notebook, or journal. Printed on durable, weather-resistant vinyl.';
    setStatus(copyStatus, '');
    return;
  }
  const subjLower = subject.toLowerCase();
  // 标题
  let title = subjLower.endsWith('sticker') ? titleCase(subjLower) : `Cute ${subject} Kawaii Sticker`;
  title = title.replace(/Cute Cute /i, 'Cute ');
  titleOut.value = title;
  // 标签：主体派生（只给实词加 sticker，动物才加 lover）+ 通用池，恰好 15 个
  const tags = [];
  const push = (...ts) => {
    for (const t of ts) {
      const tag = t.toLowerCase();
      if (tags.length < 15 && tag && tag.length <= 45 && !tags.includes(tag)) tags.push(tag);
    }
  };
  if (!subjLower.endsWith('sticker')) push(`${subjLower} sticker`);
  push(subjLower);
  if (animal) {
    push(`${animal} sticker`, `${animal} lover`, `cute ${animal}`, `funny ${animal}`);
    const descWords = descriptors || [];
    if (descWords.length) push(`${descWords.join(' ')} ${animal} sticker`);
  }
  for (const kw of keywords) {
    if (NOUN_WORDS.has(kw) && kw !== animal) push(`${kw} sticker`);
  }
  push(...GENERIC_TAGS);
  tagsOut.value = tags.slice(0, 15).join(', ');
  tagCount.textContent = `（${tags.slice(0, 15).length} 个）`;
  // 描述：受众按动物走，非动物不写 cat lovers
  const audience = animal === 'cat' ? 'cat lovers' : animal === 'dog' ? 'dog lovers' : 'sticker lovers';
  const descSubject = subjLower.replace(/ sticker$/, '');
  descOut.value = `A cute ${descSubject} sticker, designed in a sweet kawaii style. Perfect for ${audience} and sticker collectors — stick it on your laptop, water bottle, notebook, or journal. Printed on durable, weather-resistant vinyl.`.replace(/A cute cute /i, 'A cute ');
  setStatus(copyStatus, '');
}
genListingBtn.addEventListener('click', generateListing);
tagsOut.addEventListener('input', () => {
  const n = tagsOut.value.split(',').map((s) => s.trim()).filter(Boolean).length;
  tagCount.textContent = `（${n} 个）`;
});
copyListingBtn.addEventListener('click', async () => {
  const text = `Title: ${titleOut.value}\nTags: ${tagsOut.value}\nDescription: ${descOut.value}`;
  try {
    await navigator.clipboard.writeText(text);
    setStatus(copyStatus, '已复制 ✓ 直接粘贴到 Redbubble 上架表单。', 'ok');
  } catch (e) {
    setStatus(copyStatus, '复制失败，请手动选中复制。', 'err');
  }
});

/* ---------- 导出 ---------- */
function exportCanvas2800() {
  if (!workCanvas) return null;
  const out = elCanvas(2800, 2800);
  const ctx = out.getContext('2d');
  const pad = Math.round(2800 * 0.04);
  const avail = 2800 - pad * 2;
  const s = Math.min(avail / workCanvas.width, avail / workCanvas.height);
  const w = workCanvas.width * s, h = workCanvas.height * s;
  ctx.drawImage(workCanvas, (2800 - w) / 2, (2800 - h) / 2, w, h);
  return out;
}
function listingText() {
  return [
    `Sticker Studio · 上架材料`,
    ``,
    `Title: ${titleOut.value || '(未填写)'}`,
    ``,
    `Tags (${tagsOut.value.split(',').filter((s) => s.trim()).length}):`,
    tagsOut.value || '(未填写)',
    ``,
    `Description:`,
    descOut.value || '(未填写)',
    ``,
    `Image: sticker-2800x2800.png (2800x2800 transparent PNG)`,
    `Tip: Redbubble 上传时选 Sticker 产品，分成默认 10.0%。`,
  ].join('\n');
}
downloadPngBtn.addEventListener('click', () => {
  const out = exportCanvas2800();
  if (!out) return;
  out.toBlob((b) => { if (b) downloadBlob(b, 'sticker-2800x2800.png'); }, 'image/png');
});
downloadAllBtn.addEventListener('click', async () => {
  const out = exportCanvas2800();
  if (!out) return;
  const pngBlob = await new Promise((res) => out.toBlob(res, 'image/png'));
  const listing = listingText();
  if (window.JSZip) {
    try {
      const zip = new JSZip();
      zip.file('sticker-2800x2800.png', pngBlob);
      zip.file('listing.txt', listing);
      const zipBlob = await zip.generateAsync({ type: 'blob' });
      downloadBlob(zipBlob, 'sticker-listing-pack.zip');
      setStatus(previewStatus, '已下载 ZIP：2800×2800 透明 PNG + 上架文案 listing.txt。', 'ok');
      return;
    } catch (e) { /* 兜底：分开下载 */ }
  }
  downloadBlob(pngBlob, 'sticker-2800x2800.png');
  downloadBlob(new Blob([listing], { type: 'text/plain;charset=utf-8' }), 'listing.txt');
  setStatus(previewStatus, 'ZIP 库未加载，已分别下载 PNG 和 listing.txt。', 'ok');
});

/* ---------- 初始化 ---------- */
setStatus(previewStatus, '还没有内容：上传图片或输入一句话开始。');

// 导出纯函数供测试（浏览器端加载不受影响）
export { parseSubject, generateListing };
