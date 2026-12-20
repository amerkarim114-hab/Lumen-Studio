/* Lumen Studio — layer-based image editor.
   Real pixel math: separable composite with blend modes, curve LUTs, convolution filters.
   No dependencies, everything runs in the tab. */

const $ = (s) => document.querySelector(s);
const MAX_DIM = 2400;

const I18N = {
  ar: {
    tagline: 'محرّر صور بطبقات — داخل المتصفح',
    open: 'افتح صورة', demo: 'صورة تجربة', undo: 'تراجع', redo: 'إعادة', export: 'تصدير PNG',
    role: 'باني المشروع', docs: 'التوثيق',
    layers: 'الطبقات', addLayer: '+ طبقة لون', duplicate: 'تكرار', delete: 'حذف',
    blend: 'نمط الدمج', bNormal: 'عادي', bMultiply: 'ضرب', bScreen: 'شاشة', bOverlay: 'تراكب', bDiff: 'فرق',
    opacity: 'الشفافية', noDoc: 'لا توجد صورة', hint: 'افتح صورة أو جرّب صورة التجربة',
    sSize: 'المقاس', sLayers: 'طبقات', sOp: 'آخر عملية',
    adjust: 'الضبط', brightness: 'الإضاءة', contrast: 'التباين', saturation: 'التشبّع', hue: 'إزاحة اللون',
    apply: 'طبّق على الطبقة', curves: 'المنحنيات', chRGB: 'كل القنوات', reset: 'تصفير',
    filters: 'الفلاتر', fGray: 'رمادي', fSepia: 'سيبيا', fInvert: 'عكس', fBlur: 'تنعيم', fSharp: 'وضوح',
    fEdge: 'حدود', fNoise: 'ضوضاء',
    foot: 'مشروع من مشاريع Eng Amer Karim', hub: 'الموقع الرئيسي',
    layer: 'طبقة', base: 'الأساس', colorLayer: 'طبقة لون'
  },
  en: {
    tagline: 'Layer-based image editor — in the browser',
    open: 'Open image', demo: 'Sample image', undo: 'Undo', redo: 'Redo', export: 'Export PNG',
    role: 'Project author', docs: 'Docs',
    layers: 'Layers', addLayer: '+ Colour layer', duplicate: 'Duplicate', delete: 'Delete',
    blend: 'Blend mode', bNormal: 'Normal', bMultiply: 'Multiply', bScreen: 'Screen', bOverlay: 'Overlay', bDiff: 'Difference',
    opacity: 'Opacity', noDoc: 'No image open', hint: 'Open an image or try the sample',
    sSize: 'Size', sLayers: 'Layers', sOp: 'Last operation',
    adjust: 'Adjust', brightness: 'Brightness', contrast: 'Contrast', saturation: 'Saturation', hue: 'Hue shift',
    apply: 'Apply to layer', curves: 'Curves', chRGB: 'All channels', reset: 'Reset',
    filters: 'Filters', fGray: 'Grayscale', fSepia: 'Sepia', fInvert: 'Invert', fBlur: 'Blur', fSharp: 'Sharpen',
    fEdge: 'Edges', fNoise: 'Noise',
    foot: 'A project by Eng Amer Karim', hub: 'Main site',
    layer: 'Layer', base: 'Base', colorLayer: 'Colour layer'
  }
};
let lang = 'ar';
const T = (k) => I18N[lang][k] || k;

/* ---------------- document model ---------------- */
const doc = { w: 0, h: 0, layers: [], activeId: null, seq: 0 };
let history = [];
let future = [];
let dirty = false;

function newLayer(name, data, w, h) {
  doc.seq += 1;
  return { id: doc.seq, name, visible: true, opacity: 1, blend: 'normal', data, w, h };
}

function activeLayer() {
  return doc.layers.find((l) => l.id === doc.activeId) || null;
}

/* ---------------- compositing ---------------- */
function blendChannel(mode, s, b) {
  switch (mode) {
    case 'multiply': return (s * b) / 255;
    case 'screen': return 255 - ((255 - s) * (255 - b)) / 255;
    case 'overlay': return b < 128 ? (2 * s * b) / 255 : 255 - (2 * (255 - s) * (255 - b)) / 255;
    case 'difference': return Math.abs(s - b);
    default: return s;
  }
}

function composite() {
  const { w, h } = doc;
  const out = new Uint8ClampedArray(w * h * 4);
  for (const layer of doc.layers) {
    if (!layer.visible) continue;
    const s = layer.data;
    const alpha = layer.opacity;
    for (let i = 0; i < out.length; i += 4) {
      const sa = (s[i + 3] / 255) * alpha;
      if (sa <= 0) continue;
      const da = out[i + 3] / 255;
      const oa = sa + da * (1 - sa);
      if (oa <= 0) continue;
      for (let c = 0; c < 3; c++) {
        const src = s[i + c];
        const dst = out[i + c];
        const blended = blendChannel(layer.blend, src, dst);
        out[i + c] = (blended * sa + dst * da * (1 - sa)) / oa;
      }
      out[i + 3] = oa * 255;
    }
  }
  return out;
}

let compositeCache = null;
function invalidate() { compositeCache = null; dirty = true; }

function render() {
  if (!doc.w) return;
  const data = compositeCache || (compositeCache = composite());
  const cv = $('#cv');
  cv.width = doc.w;
  cv.height = doc.h;
  const ctx = cv.getContext('2d');
  ctx.putImageData(new ImageData(new Uint8ClampedArray(data), doc.w, doc.h), 0, 0);
  $('#st-size').textContent = `${doc.w} × ${doc.h}`;
  $('#st-layers').textContent = doc.layers.length;
  const hint = $('#hint');
  hint.hidden = true;
  hint.style.display = 'none';
  $('#btn-export').disabled = false;
  renderLayers();
  drawCurves();
}

/* ---------------- history ---------------- */
function snapshot() {
  return {
    activeId: doc.activeId,
    layers: doc.layers.map((l) => ({ ...l, data: new Uint8ClampedArray(l.data) }))
  };
}

function pushHistory() {
  history.push(snapshot());
  if (history.length > 10) history.shift();
  future = [];
  syncHistoryButtons();
}

function restore(state) {
  doc.layers = state.layers.map((l) => ({ ...l, data: new Uint8ClampedArray(l.data) }));
  doc.activeId = state.activeId;
  invalidate();
  render();
}

function syncHistoryButtons() {
  $('#btn-undo').disabled = history.length === 0;
  $('#btn-redo').disabled = future.length === 0;
}

function undo() {
  if (!history.length) return;
  future.push(snapshot());
  restore(history.pop());
  syncHistoryButtons();
  $('#st-op').textContent = 'undo';
}

function redo() {
  if (!future.length) return;
  history.push(snapshot());
  restore(future.pop());
  syncHistoryButtons();
  $('#st-op').textContent = 'redo';
}

/* ---------------- loading ---------------- */
async function loadFile(file) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, MAX_DIM / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * k);
  const h = Math.round(bmp.height * k);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bmp, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;
  doc.w = w; doc.h = h; doc.layers = []; doc.seq = 0;
  const base = newLayer(T('base'), data, w, h);
  doc.layers.push(base);
  doc.activeId = base.id;
  history = []; future = [];
  syncHistoryButtons();
  $('#doc-name').textContent = file.name;
  $('#doc-meta').textContent = `${w} × ${h}`;
  $('#st-op').textContent = 'open';
  invalidate();
  render();
  bmp.close?.();
}

/* ---------------- pixel operations ---------------- */
function eachPixel(layer, fn) {
  const d = layer.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) continue;
    const [r, g, b] = fn(d[i], d[i + 1], d[i + 2]);
    d[i] = r; d[i + 1] = g; d[i + 2] = b;
  }
}

function applyAdjust() {
  const layer = activeLayer();
  if (!layer) return;
  pushHistory();
  const br = Number($('#rng-bright').value);
  const ct = Number($('#rng-contrast').value);
  const sat = Number($('#rng-sat').value);
  const hue = Number($('#rng-hue').value);
  eachPixel(layer, (r, g, b) => {
    let R = r + br * 2.55;
    let G = g + br * 2.55;
    let B = b + br * 2.55;
    const cf = (1 + ct / 100) ** 2;
    R = (R - 128) * cf + 128; G = (G - 128) * cf + 128; B = (B - 128) * cf + 128;
    if (sat !== 0) {
      const luma = 0.2126 * R + 0.7152 * G + 0.0722 * B;
      const f = 1 + sat / 100;
      R = luma + (R - luma) * f; G = luma + (G - luma) * f; B = luma + (B - luma) * f;
    }
    if (hue !== 0) {
      const [h, s, l] = rgbToHsl(R, G, B);
      const [nr, ng, nb] = hslToRgb((h + hue / 360 + 1) % 1, s, l);
      R = nr; G = ng; B = nb;
    }
    return [R, G, B];
  });
  $('#st-op').textContent = lang === 'ar' ? 'ضبط' : 'adjust';
  invalidate();
  render();
}

function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0, s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (max === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;
  }
  return [h, s, l];
}

function hslToRgb(h, s, l) {
  if (s === 0) return [l * 255, l * 255, l * 255];
  const hue2rgb = (p, q, t) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [hue2rgb(p, q, h + 1 / 3) * 255, hue2rgb(p, q, h) * 255, hue2rgb(p, q, h - 1 / 3) * 255];
}

/* ---------------- filters ---------------- */
function filter(kind) {
  const layer = activeLayer();
  if (!layer) return;
  pushHistory();
  const { w, h } = doc;
  const src = new Uint8ClampedArray(layer.data);
  const out = layer.data;
  if (kind === 'gray' || kind === 'sepia' || kind === 'invert') {
    eachPixel(layer, (r, g, b) => {
      if (kind === 'gray') { const v = 0.2126 * r + 0.7152 * g + 0.0722 * b; return [v, v, v]; }
      if (kind === 'invert') return [255 - r, 255 - g, 255 - b];
      return [0.393 * r + 0.769 * g + 0.189 * b, 0.349 * r + 0.686 * g + 0.168 * b, 0.272 * r + 0.534 * g + 0.131 * b];
    });
  } else if (kind === 'blur') {
    boxBlurInPlace(src, out, w, h, 3);
  } else if (kind === 'sharpen') {
    const blur = new Uint8ClampedArray(src.length);
    boxBlurInPlace(src, blur, w, h, 2);
    for (let i = 0; i < src.length; i += 4) {
      for (let c = 0; c < 3; c++) out[i + c] = src[i + c] + (src[i + c] - blur[i + c]) * 1.2;
      out[i + 3] = src[i + 3];
    }
  } else if (kind === 'edge') {
    const gx = [-1, 0, 1, -2, 0, 2, -1, 0, 1];
    const gy = [-1, -2, -1, 0, 0, 0, 1, 2, 1];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let sx = 0, sy = 0;
        for (let ky = -1; ky <= 1; ky++) {
          for (let kx = -1; kx <= 1; kx++) {
            const px = Math.min(w - 1, Math.max(0, x + kx));
            const py = Math.min(h - 1, Math.max(0, y + ky));
            const p = (py * w + px) * 4;
            const v = 0.299 * src[p] + 0.587 * src[p + 1] + 0.114 * src[p + 2];
            const k = (ky + 1) * 3 + (kx + 1);
            sx += v * gx[k]; sy += v * gy[k];
          }
        }
        const m = Math.min(255, Math.hypot(sx, sy));
        const o = (y * w + x) * 4;
        out[o] = m; out[o + 1] = m; out[o + 2] = m; out[o + 3] = src[o + 3];
      }
    }
  } else if (kind === 'noise') {
    let seed = 1337;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296 - 0.5; };
    for (let i = 0; i < src.length; i += 4) {
      const n = rnd() * 34;
      out[i] = src[i] + n; out[i + 1] = src[i + 1] + n; out[i + 2] = src[i + 2] + n; out[i + 3] = src[i + 3];
    }
  }
  $('#st-op').textContent = kind;
  invalidate();
  render();
}

function boxBlurInPlace(src, out, w, h, r) {
  const tmp = new Uint8ClampedArray(src.length);
  const span = 2 * r + 1;
  for (let y = 0; y < h; y++) {
    for (let c = 0; c < 3; c++) {
      let sum = 0;
      const row = y * w * 4 + c;
      for (let i = -r; i <= r; i++) sum += src[row + Math.min(w - 1, Math.max(0, i)) * 4];
      for (let x = 0; x < w; x++) {
        tmp[row + x * 4] = sum / span;
        sum += src[row + Math.min(w - 1, x + r + 1) * 4] - src[row + Math.max(0, x - r) * 4];
      }
    }
  }
  for (let x = 0; x < w; x++) {
    for (let c = 0; c < 3; c++) {
      const col = x * 4 + c;
      let sum = 0;
      for (let i = -r; i <= r; i++) sum += tmp[Math.min(h - 1, Math.max(0, i)) * w * 4 + col];
      for (let y = 0; y < h; y++) {
        out[y * w * 4 + col] = sum / span;
        sum += tmp[Math.min(h - 1, y + r + 1) * w * 4 + col] - tmp[Math.max(0, y - r) * w * 4 + col];
      }
    }
  }
  for (let i = 3; i < out.length; i += 4) out[i] = src[i];
}

/* ---------------- curves ---------------- */
const curves = {
  rgb: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
  r: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
  g: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
  b: [{ x: 0, y: 0 }, { x: 1, y: 1 }]
};
let channel = 'rgb';
let dragPoint = null;

function curveLut(points) {
  const lut = new Uint8ClampedArray(256);
  const pts = [...points].sort((a, b) => a.x - b.x);
  for (let i = 0; i < 256; i++) {
    const x = i / 255;
    let k = 0;
    while (k < pts.length - 2 && x > pts[k + 1].x) k++;
    const p0 = pts[Math.max(0, k - 1)];
    const p1 = pts[k];
    const p2 = pts[Math.min(pts.length - 1, k + 1)];
    const p3 = pts[Math.min(pts.length - 1, k + 2)];
    const t = p2.x === p1.x ? 0 : (x - p1.x) / (p2.x - p1.x);
    // Catmull-Rom on y with clamped tangents
    const m1 = (p2.y - p0.y) / Math.max(1e-6, p2.x - p0.x);
    const m2 = (p3.y - p1.y) / Math.max(1e-6, p3.x - p1.x);
    const t2 = t * t, t3 = t2 * t;
    const y = (2 * t3 - 3 * t2 + 1) * p1.y + (t3 - 2 * t2 + t) * m1 * (p2.x - p1.x)
      + (-2 * t3 + 3 * t2) * p2.y + (t3 - t2) * m2 * (p2.x - p1.x);
    lut[i] = Math.max(0, Math.min(1, y)) * 255;
  }
  return lut;
}

function drawCurves() {
  const cv = $('#cv-curves');
  if (!cv) return;
  const ctx = cv.getContext('2d');
  const W = cv.width, H = cv.height;
  ctx.clearRect(0, 0, W, H);
  // histogram of active layer luminance
  const layer = activeLayer();
  if (layer) {
    const hist = new Uint32Array(256);
    const d = layer.data;
    for (let i = 0; i < d.length; i += 4) {
      hist[Math.round(0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2])]++;
    }
    const max = Math.max(...hist);
    ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--ln');
    for (let i = 0; i < 256; i++) {
      const hgt = (hist[i] / max) * H * 0.6;
      ctx.fillRect((i / 255) * W, H - hgt, W / 256 + 0.6, hgt);
    }
  }
  // grid
  ctx.strokeStyle = getComputedStyle(document.body).getPropertyValue('--ln');
  ctx.lineWidth = 1;
  for (let i = 1; i < 4; i++) {
    ctx.beginPath(); ctx.moveTo((i * W) / 4, 0); ctx.lineTo((i * W) / 4, H); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, (i * H) / 4); ctx.lineTo(W, (i * H) / 4); ctx.stroke();
  }
  // curve
  const lut = curveLut(curves[channel]);
  ctx.strokeStyle = channel === 'rgb' ? '#c8f751' : channel === 'r' ? '#f87171' : channel === 'g' ? '#4ade80' : '#60a5fa';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i < 256; i++) {
    const x = (i / 255) * W;
    const y = H - (lut[i] / 255) * H;
    i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  }
  ctx.stroke();
  // points
  ctx.fillStyle = '#f3f1fa';
  for (const p of curves[channel]) {
    ctx.beginPath();
    ctx.arc(p.x * W, H - p.y * H, 4, 0, Math.PI * 2);
    ctx.fill();
  }
}

function applyCurves() {
  const layer = activeLayer();
  if (!layer) return;
  pushHistory();
  const luts = {
    rgb: curveLut(curves.rgb),
    r: curveLut(curves.r),
    g: curveLut(curves.g),
    b: curveLut(curves.b)
  };
  eachPixel(layer, (r, g, b) => [
    luts.r[luts.rgb[r]],
    luts.g[luts.rgb[g]],
    luts.b[luts.rgb[b]]
  ]);
  $('#st-op').textContent = 'curves';
  invalidate();
  render();
}

/* ---------------- layers UI ---------------- */
function renderLayers() {
  const ul = $('#layer-list');
  ul.innerHTML = '';
  [...doc.layers].reverse().forEach((l) => {
    const li = document.createElement('li');
    li.className = l.id === doc.activeId ? 'active' : '';
    const eye = document.createElement('span');
    eye.className = 'eye';
    eye.textContent = l.visible ? '◉' : '○';
    eye.onclick = (e) => {
      e.stopPropagation();
      l.visible = !l.visible;
      invalidate(); render();
    };
    const nm = document.createElement('span');
    nm.className = 'nm';
    nm.textContent = l.name;
    li.append(eye, nm);
    li.onclick = () => {
      doc.activeId = l.id;
      $('#rng-opacity').value = Math.round(l.opacity * 100);
      $('#out-opacity').textContent = Math.round(l.opacity * 100) + '%';
      $('#sel-blend').value = l.blend;
      renderLayers();
      drawCurves();
    };
    ul.appendChild(li);
  });
}

function addColorLayer() {
  if (!doc.w) return;
  pushHistory();
  const data = new Uint8ClampedArray(doc.w * doc.h * 4);
  const hue = Math.random();
  const [r, g, b] = hslToRgb(hue, 0.6, 0.5);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = 255;
  }
  const layer = newLayer(T('colorLayer'), data, doc.w, doc.h);
  layer.opacity = 0.4;
  layer.blend = 'overlay';
  doc.layers.push(layer);
  doc.activeId = layer.id;
  invalidate();
  render();
}

function duplicateLayer() {
  const l = activeLayer();
  if (!l) return;
  pushHistory();
  const copy = newLayer(l.name + ' copy', new Uint8ClampedArray(l.data), l.w, l.h);
  copy.blend = l.blend;
  copy.opacity = l.opacity;
  doc.layers.splice(doc.layers.indexOf(l) + 1, 0, copy);
  doc.activeId = copy.id;
  invalidate();
  render();
}

function deleteLayer() {
  if (doc.layers.length <= 1) return;
  const l = activeLayer();
  if (!l) return;
  pushHistory();
  doc.layers = doc.layers.filter((x) => x.id !== l.id);
  doc.activeId = doc.layers[doc.layers.length - 1].id;
  invalidate();
  render();
}

/* ---------------- export ---------------- */
function exportPng() {
  if (!doc.w) return;
  const data = composite();
  const c = document.createElement('canvas');
  c.width = doc.w; c.height = doc.h;
  c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(data), doc.w, doc.h), 0, 0);
  c.toBlob((blob) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'lumen-studio.png';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }, 'image/png');
}

/* ---------------- wiring ---------------- */
function applyLang(next) {
  lang = next;
  document.documentElement.lang = next;
  document.documentElement.dir = next === 'ar' ? 'rtl' : 'ltr';
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const v = I18N[lang][el.dataset.i18n];
    if (typeof v === 'string') el.textContent = v;
  });
  $('#btn-lang').textContent = next === 'ar' ? 'EN' : 'ع';
  document.title = next === 'ar'
    ? 'Lumen Studio — Eng Amer Karim | محرّر صور بطبقات'
    : 'Lumen Studio — Eng Amer Karim | Layer-based image editor';
  renderLayers();
  drawCurves();
}

async function loadDemo() {
  const img = new Image();
  img.src = 'assets/demo.jpg';
  await img.decode();
  const c = document.createElement('canvas');
  c.width = 960; c.height = 640;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, 960, 640);
  const data = ctx.getImageData(0, 0, 960, 640).data;
  doc.w = 960; doc.h = 640; doc.layers = []; doc.seq = 0;
  const base = newLayer(T('base'), data, 960, 640);
  doc.layers.push(base);
  doc.activeId = base.id;
  history = []; future = []; syncHistoryButtons();
  $('#doc-name').textContent = 'NASA — sample.jpg';
  $('#doc-meta').textContent = '960 × 640';
  $('#st-op').textContent = 'open';
  invalidate();
  render();
}

function init() {
  applyLang('ar');

  $('#btn-lang').onclick = () => applyLang(lang === 'ar' ? 'en' : 'ar');
  $('#btn-theme').onclick = () => {
    document.body.dataset.theme = document.body.dataset.theme === 'dark' ? 'light' : 'dark';
    $('#btn-theme').textContent = document.body.dataset.theme === 'dark' ? '☾' : '☀';
    drawCurves();
  };
  $('#file-input').onchange = (e) => {
    const f = e.target.files?.[0];
    if (f) loadFile(f).catch(() => alert('load error'));
  };
  $('#btn-demo').onclick = () => loadDemo().catch(() => alert('demo error'));
  $('#btn-undo').onclick = undo;
  $('#btn-redo').onclick = redo;
  $('#btn-export').onclick = exportPng;
  $('#btn-apply').onclick = applyAdjust;
  $('#btn-add-layer').onclick = addColorLayer;
  $('#btn-dup').onclick = duplicateLayer;
  $('#btn-del').onclick = deleteLayer;
  $('#btn-curve-reset').onclick = () => {
    curves[channel] = [{ x: 0, y: 0 }, { x: 1, y: 1 }];
    drawCurves();
  };

  document.querySelectorAll('[data-filter]').forEach((b) => {
    b.onclick = () => filter(b.dataset.filter);
  });
  document.querySelectorAll('.range input').forEach((inp) => {
    inp.oninput = () => {
      const out = inp.parentElement.querySelector('output');
      if (out) out.textContent = inp.value;
    };
  });
  $('#rng-opacity').oninput = (e) => {
    const l = activeLayer();
    if (!l) return;
    l.opacity = Number(e.target.value) / 100;
    $('#out-opacity').textContent = e.target.value + '%';
    invalidate();
    render();
  };
  $('#sel-blend').onchange = (e) => {
    const l = activeLayer();
    if (!l) return;
    l.blend = e.target.value;
    invalidate();
    render();
  };

  // curves interaction
  const cv = $('#cv-curves');
  let active = -1;
  const toLocal = (ev) => {
    const r = cv.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)),
      y: Math.max(0, Math.min(1, 1 - (ev.clientY - r.top) / r.height))
    };
  };
  cv.addEventListener('pointerdown', (ev) => {
    const p = toLocal(ev);
    const pts = curves[channel];
    let best = -1, bd = 1;
    pts.forEach((q, i) => {
      const d = Math.hypot(q.x - p.x, q.y - p.y);
      if (d < bd) { bd = d; best = i; }
    });
    if (bd < 0.06) {
      active = best;
    } else if (pts.length < 6) {
      pts.push(p);
      pts.sort((a, b) => a.x - b.x);
      active = pts.indexOf(p);
    }
    drawCurves();
  });
  cv.addEventListener('pointermove', (ev) => {
    if (active < 0) return;
    const p = toLocal(ev);
    const pts = curves[channel];
    const isEdge = active === 0 || active === pts.length - 1;
    pts[active].y = p.y;
    if (!isEdge) pts[active].x = p.x;
    pts.sort((a, b) => a.x - b.x);
    active = pts.findIndex((q) => q.y === p.y);
    drawCurves();
  });
  window.addEventListener('pointerup', () => { if (active >= 0) { active = -1; applyCurves(); } });
  $('#sel-channel').onchange = (e) => { channel = e.target.value; drawCurves(); };

  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
  });

  if (new URLSearchParams(location.search).has('demo')) {
    loadDemo().then(() => {
      filter('sharpen');
      addColorLayer();
    });
  }
}

init();
