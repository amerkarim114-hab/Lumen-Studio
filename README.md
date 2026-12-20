# Lumen Studio — Eng Amer Karim

A layer-based image editor that runs entirely in the browser. Real pixel math: blend modes,
Catmull-Rom curve LUTs, convolution filters, undo history and PNG export. No dependencies,
no server, no upload.

- **Live (GitHub Pages):** https://amerkarim114-hab.github.io/Lumen-Studio/
- **Vercel:** https://lumen-studio-amoura1.vercel.app/ (deployment protection pending)
- **Author:** Eng Amer Karim — https://eng-amer-karim.vercel.app/

## What it does

| Area | Detail |
| --- | --- |
| Layers | Add colour layers, duplicate, delete, reorder by stacking order, per-layer visibility, opacity and blend mode |
| Blend modes | Normal, Multiply, Screen, Overlay, Difference — composited per pixel with correct alpha maths |
| Adjustments | Brightness, contrast, saturation and hue shift, applied to the selected layer |
| Curves | Interactive 4-channel curve editor with a live histogram, Catmull-Rom interpolation, per-channel LUTs |
| Filters | Grayscale, sepia, invert, box blur, unsharp sharpen, Sobel edges, deterministic noise |
| History | Undo and redo (Ctrl/Cmd+Z, Shift+Z) across pixel operations and layer changes |
| Export | Full composite as PNG at document resolution |
| UI | Arabic/English (RTL/LTR), dark and light theme, sample image for a one-click demo |

## Run locally

```bash
python3 -m http.server 8080
# http://localhost:8080
```

`?demo=1` opens the sample photo, applies a sharpen pass and adds a colour layer.

## Structure

```
index.html          editor shell
docs.html           documentation (Arabic)
assets/editor.css   design system, dark and light
assets/studio.js    document model, compositor, curves, filters, UI
assets/demo.jpg     sample photo — NASA, Apollo 17 (public domain)
assets/amer.png     project author
```

## Credits

Sample image: NASA — Apollo 17, AS17-148-22727 (public domain).
Built and maintained by Eng Amer Karim.
