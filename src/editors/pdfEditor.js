import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { PDFDocument, StandardFonts, rgb, degrees } from 'pdf-lib';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;

function hexToRgb(hex) {
  const clean = (hex || '#1e293b').replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return rgb(isNaN(r) ? 0.1 : r, isNaN(g) ? 0.1 : g, isNaN(b) ? 0.2 : b);
}

export async function createBlankPdfBytes() {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595.28, 841.89]); // A4
  const font = await doc.embedFont(StandardFonts.Helvetica);
  page.drawText('OmniFile Studio - Editable PDF', {
    x: 50,
    y: 780,
    size: 18,
    font,
    color: rgb(0.1, 0.15, 0.3)
  });
  return await doc.save();
}

// Render any Unicode text (including Hindi/Devanagari, emojis, symbols) onto a transparent high-DPI PNG
// so pdf-lib can embed it on ANY PDF without WinAnsi encoding crashes!
async function renderUnicodeTextToPngBytes({ text, fontSize = 16, color = '#1e293b', bgColor = '', padX = 4, padY = 3 }) {
  const dpr = 3;
  const lines = String(text || '').split(/\r?\n/);
  const fontSpec = `600 ${fontSize * dpr}px "Noto Sans Devanagari", "Noto Sans", system-ui, -apple-system, sans-serif`;

  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d');
  mCtx.font = fontSpec;

  let maxWidth = 20;
  for (const line of lines) {
    const w = mCtx.measureText(line || ' ').width;
    if (w > maxWidth) maxWidth = w;
  }

  const lineHeight = Math.ceil(fontSize * dpr * 1.32);
  const totalW = Math.ceil(maxWidth + padX * 2 * dpr);
  const totalH = Math.ceil(lines.length * lineHeight + padY * 2 * dpr);

  const canvas = document.createElement('canvas');
  canvas.width = totalW;
  canvas.height = totalH;
  const ctx = canvas.getContext('2d');

  if (bgColor) {
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, totalW, totalH);
  }

  ctx.font = fontSpec;
  ctx.fillStyle = color || '#1e293b';
  ctx.textBaseline = 'top';

  lines.forEach((line, idx) => {
    ctx.fillText(line, padX * dpr, padY * dpr + idx * lineHeight);
  });

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  const buf = await blob.arrayBuffer();
  return {
    pngBytes: new Uint8Array(buf),
    widthPt: totalW / dpr,
    heightPt: totalH / dpr
  };
}

export class PdfEditorController {
  constructor(canvas, pageInfoEl, onBytesUpdated, onTapCoords) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.pageInfoEl = pageInfoEl;
    this.onBytesUpdated = onBytesUpdated;
    this.onTapCoords = onTapCoords;
    this.pdfBytes = null;
    this.pdfJsDoc = null;
    this.currentPage = 1;
    this.totalPages = 1;
    this.scale = 1.15;
    this.lastPageWidthPt = 595.28;
    this.lastPageHeightPt = 841.89;
    this.selectedX = 60;
    this.selectedY = 700;

    // Draw mode state
    this.drawMode = false;
    this.drawColor = '#ef4444';
    this.drawStrokeWidth = 3;
    this.isDrawing = false;
    this.drawPaths = []; // [{ points: [{xPt, yPt}], color, width }]
    this.currentPath = null;

    this._bindGestures();
  }

  _bindGestures() {
    const wrap = this.canvas.parentElement;
    if (!wrap) return;

    let pinchStartDist = 0;
    let pinchStartScale = this.scale;
    let isPinching = false;
    let lastTapTime = 0;

    const getTouchDist = (t1, t2) => {
      const dx = t2.clientX - t1.clientX;
      const dy = t2.clientY - t1.clientY;
      return Math.hypot(dx, dy);
    };

    const clientToPdfPt = (clientX, clientY) => {
      const rect = this.canvas.getBoundingClientRect();
      const relX = Math.max(0, Math.min(rect.width, clientX - rect.left));
      const relY = Math.max(0, Math.min(rect.height, clientY - rect.top));
      const xPt = Math.round((relX / rect.width) * this.lastPageWidthPt);
      const yPt = Math.round(this.lastPageHeightPt - (relY / rect.height) * this.lastPageHeightPt);
      return { xPt, yPt, relX, relY };
    };

    wrap.addEventListener(
      'touchstart',
      (e) => {
        if (e.touches.length === 2) {
          isPinching = true;
          this.isDrawing = false;
          pinchStartDist = getTouchDist(e.touches[0], e.touches[1]);
          pinchStartScale = this.scale;
          e.preventDefault();
        } else if (e.touches.length === 1 && this.drawMode) {
          const pt = clientToPdfPt(e.touches[0].clientX, e.touches[0].clientY);
          this.isDrawing = true;
          this.currentPath = {
            color: this.drawColor,
            width: this.drawStrokeWidth,
            points: [{ xPt: pt.xPt, yPt: pt.yPt }]
          };
          this.drawPaths.push(this.currentPath);
          e.preventDefault();
        }
      },
      { passive: false }
    );

    wrap.addEventListener(
      'touchmove',
      (e) => {
        if (isPinching && e.touches.length === 2) {
          const dist = getTouchDist(e.touches[0], e.touches[1]);
          if (pinchStartDist > 0) {
            const ratio = dist / pinchStartDist;
            const previewScale = Math.max(0.45, Math.min(4.0, pinchStartScale * ratio));
            const visualFactor = previewScale / this.scale;
            this.canvas.style.transformOrigin = 'top left';
            this.canvas.style.transform = `scale(${visualFactor.toFixed(3)})`;
            this._pendingPinchScale = +previewScale.toFixed(2);
          }
          e.preventDefault();
        } else if (this.isDrawing && this.drawMode && e.touches.length === 1 && this.currentPath) {
          const pt = clientToPdfPt(e.touches[0].clientX, e.touches[0].clientY);
          this.currentPath.points.push({ xPt: pt.xPt, yPt: pt.yPt });
          this._redrawStrokeOverlay();
          e.preventDefault();
        }
      },
      { passive: false }
    );

    wrap.addEventListener('touchend', async (e) => {
      if (isPinching && e.touches.length < 2) {
        isPinching = false;
        this.canvas.style.transform = '';
        if (this._pendingPinchScale) {
          this.scale = this._pendingPinchScale;
          this._pendingPinchScale = null;
          await this.renderPage();
        }
        return;
      }

      if (this.isDrawing && e.touches.length === 0) {
        this.isDrawing = false;
        this.currentPath = null;
        return;
      }

      if (!this.drawMode && e.changedTouches.length === 1) {
        const touch = e.changedTouches[0];
        const pt = clientToPdfPt(touch.clientX, touch.clientY);
        this.selectedX = pt.xPt;
        this.selectedY = pt.yPt;
        if (this.onTapCoords) {
          this.onTapCoords({ x: pt.xPt, y: pt.yPt });
        }

        const now = Date.now();
        if (now - lastTapTime < 280) {
          this.scale = this.scale < 1.8 ? +(this.scale + 0.6).toFixed(2) : 1.15;
          await this.renderPage();
        }
        lastTapTime = now;
      }
    });

    // Also allow mouse click on desktop/emulator to pick exact X/Y coordinates
    this.canvas.addEventListener('click', (e) => {
      if (this.drawMode) return;
      const pt = clientToPdfPt(e.clientX, e.clientY);
      this.selectedX = pt.xPt;
      this.selectedY = pt.yPt;
      if (this.onTapCoords) {
        this.onTapCoords({ x: pt.xPt, y: pt.yPt });
      }
    });
  }

  _redrawStrokeOverlay() {
    if (!this.drawPaths.length) return;
    const scaleX = (this.canvas.width / (window.devicePixelRatio || 1)) / this.lastPageWidthPt;
    const scaleY = (this.canvas.height / (window.devicePixelRatio || 1)) / this.lastPageHeightPt;

    for (const path of this.drawPaths) {
      if (!path.points.length) continue;
      this.ctx.save();
      this.ctx.strokeStyle = path.color;
      this.ctx.lineWidth = path.width * scaleX;
      this.ctx.lineCap = 'round';
      this.ctx.lineJoin = 'round';
      this.ctx.beginPath();
      path.points.forEach((p, idx) => {
        const cx = p.xPt * scaleX;
        const cy = (this.lastPageHeightPt - p.yPt) * scaleY;
        if (idx === 0) this.ctx.moveTo(cx, cy);
        else this.ctx.lineTo(cx, cy);
      });
      this.ctx.stroke();
      this.ctx.restore();
    }
  }

  setDrawMode(enabled, color = '#ef4444') {
    this.drawMode = Boolean(enabled);
    this.drawColor = color || this.drawColor;
    if (!this.drawMode) {
      this.drawPaths = [];
    }
  }

  async commitDrawingsToPdf() {
    if (!this.pdfBytes || !this.drawPaths.length) return false;
    const doc = await this._loadEditableDoc();
    const page = doc.getPage(this.currentPage - 1);

    for (const path of this.drawPaths) {
      if (path.points.length < 2) continue;
      const col = hexToRgb(path.color);
      for (let i = 1; i < path.points.length; i++) {
        const p1 = path.points[i - 1];
        const p2 = path.points[i];
        page.drawLine({
          start: { x: p1.xPt, y: p1.yPt },
          end: { x: p2.xPt, y: p2.yPt },
          thickness: path.width,
          color: col
        });
      }
    }

    this.drawPaths = [];
    const updated = await doc.save();
    await this.loadBytes(updated);
    if (this.onBytesUpdated) this.onBytesUpdated(updated);
    return true;
  }

  async _loadEditableDoc() {
    try {
      return await PDFDocument.load(this.pdfBytes, { ignoreEncryption: true });
    } catch (_) {
      // Fallback for non-standard/corrupt XRef external PDFs: rebuild clean editable pages from rendered high-res canvases
      const rebuilt = await PDFDocument.create();
      for (let p = 1; p <= this.pdfJsDoc.numPages; p++) {
        const page = await this.pdfJsDoc.getPage(p);
        const vp = page.getViewport({ scale: 2.0 });
        const tmpCanvas = document.createElement('canvas');
        tmpCanvas.width = Math.floor(vp.width);
        tmpCanvas.height = Math.floor(vp.height);
        await page.render({ canvasContext: tmpCanvas.getContext('2d'), viewport: vp }).promise;
        const blob = await new Promise((r) => tmpCanvas.toBlob(r, 'image/jpeg', 0.92));
        const jpgBytes = new Uint8Array(await blob.arrayBuffer());
        const jpgImg = await rebuilt.embedJpg(jpgBytes);
        const baseVp = page.getViewport({ scale: 1.0 });
        const newPage = rebuilt.addPage([baseVp.width, baseVp.height]);
        newPage.drawImage(jpgImg, { x: 0, y: 0, width: baseVp.width, height: baseVp.height });
      }
      return rebuilt;
    }
  }

  async loadBytes(bytes) {
    this.pdfBytes = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const loadingTask = pdfjsLib.getDocument({ data: this.pdfBytes.slice() });
    this.pdfJsDoc = await loadingTask.promise;
    this.totalPages = this.pdfJsDoc.numPages;
    if (this.currentPage > this.totalPages) this.currentPage = this.totalPages;
    if (this.currentPage < 1) this.currentPage = 1;
    await this.renderPage();
  }

  async renderPage() {
    if (!this.pdfJsDoc) return;
    const page = await this.pdfJsDoc.getPage(this.currentPage);
    const baseViewport = page.getViewport({ scale: 1.0 });
    this.lastPageWidthPt = baseViewport.width;
    this.lastPageHeightPt = baseViewport.height;

    const viewport = page.getViewport({ scale: this.scale });
    const dpr = window.devicePixelRatio || 1;

    this.canvas.width = Math.floor(viewport.width * dpr);
    this.canvas.height = Math.floor(viewport.height * dpr);
    this.canvas.style.width = `${Math.floor(viewport.width)}px`;
    this.canvas.style.height = `${Math.floor(viewport.height)}px`;

    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    await page.render({ canvasContext: this.ctx, viewport }).promise;
    this._redrawStrokeOverlay();
    this.pageInfoEl.textContent = `${this.currentPage} / ${this.totalPages}`;
  }

  async prevPage() {
    if (this.currentPage > 1) {
      this.currentPage--;
      this.drawPaths = [];
      await this.renderPage();
    }
  }

  async nextPage() {
    if (this.currentPage < this.totalPages) {
      this.currentPage++;
      this.drawPaths = [];
      await this.renderPage();
    }
  }

  async zoomIn() {
    this.scale = Math.min(4.0, +(this.scale + 0.25).toFixed(2));
    await this.renderPage();
  }

  async zoomOut() {
    this.scale = Math.max(0.45, +(this.scale - 0.25).toFixed(2));
    await this.renderPage();
  }

  async addTextToCurrentPage({ text, x, y, size, color, coverBg = false, coverWidth = 180, coverHeight = 28 }) {
    if (!this.pdfBytes || !text) return;
    const doc = await this._loadEditableDoc();
    const page = doc.getPage(this.currentPage - 1);
    const posX = Number(x) || this.selectedX || 50;
    const posY = Number(y) || this.selectedY || 700;
    const fontSize = Number(size) || 16;

    if (coverBg) {
      page.drawRectangle({
        x: Math.max(0, posX - 2),
        y: Math.max(0, posY - 6),
        width: Number(coverWidth) || 180,
        height: Number(coverHeight) || Math.max(24, fontSize + 10),
        color: rgb(1, 1, 1)
      });
    }

    // Use Unicode high-DPI PNG stamping so Hindi/Devanagari & any language text works cleanly on ALL PDFs
    const { pngBytes, widthPt, heightPt } = await renderUnicodeTextToPngBytes({
      text,
      fontSize,
      color: color || '#1e293b',
      bgColor: coverBg ? '#ffffff' : ''
    });

    const embeddedPng = await doc.embedPng(pngBytes);
    page.drawImage(embeddedPng, {
      x: posX,
      y: Math.max(0, posY - heightPt * 0.25),
      width: widthPt,
      height: heightPt
    });

    const updated = await doc.save();
    await this.loadBytes(updated);
    if (this.onBytesUpdated) this.onBytesUpdated(updated);
  }

  async addImageToCurrentPage({ imageBytes, mimeType, x, y, width, height }) {
    if (!this.pdfBytes || !imageBytes) return;
    const doc = await this._loadEditableDoc();
    const page = doc.getPage(this.currentPage - 1);

    let embeddedImg;
    const isPng = (mimeType || '').toLowerCase().includes('png');
    if (isPng) {
      embeddedImg = await doc.embedPng(imageBytes);
    } else {
      try {
        embeddedImg = await doc.embedJpg(imageBytes);
      } catch (_) {
        embeddedImg = await doc.embedPng(imageBytes);
      }
    }

    const drawW = Number(width) || 140;
    const aspect = embeddedImg.height / Math.max(1, embeddedImg.width);
    const drawH = Number(height) || Math.round(drawW * aspect);
    const posX = Number(x) || this.selectedX || 60;
    const posY = Number(y) || this.selectedY || 600;

    page.drawImage(embeddedImg, {
      x: posX,
      y: Math.max(0, posY - drawH),
      width: drawW,
      height: drawH
    });

    const updated = await doc.save();
    await this.loadBytes(updated);
    if (this.onBytesUpdated) this.onBytesUpdated(updated);
  }

  async rotateCurrentPage() {
    if (!this.pdfBytes) return;
    const doc = await this._loadEditableDoc();
    const page = doc.getPage(this.currentPage - 1);
    const currentRot = page.getRotation().angle;
    page.setRotation(degrees((currentRot + 90) % 360));
    const updated = await doc.save();
    await this.loadBytes(updated);
    if (this.onBytesUpdated) this.onBytesUpdated(updated);
  }

  async deleteCurrentPage() {
    if (!this.pdfBytes || this.totalPages <= 1) return false;
    const doc = await this._loadEditableDoc();
    doc.removePage(this.currentPage - 1);
    const updated = await doc.save();
    if (this.currentPage > doc.getPageCount()) {
      this.currentPage = doc.getPageCount();
    }
    await this.loadBytes(updated);
    if (this.onBytesUpdated) this.onBytesUpdated(updated);
    return true;
  }

  async addBlankPage() {
    if (!this.pdfBytes) return;
    const doc = await this._loadEditableDoc();
    doc.addPage([595.28, 841.89]);
    const updated = await doc.save();
    this.currentPage = doc.getPageCount();
    await this.loadBytes(updated);
    if (this.onBytesUpdated) this.onBytesUpdated(updated);
  }
}
