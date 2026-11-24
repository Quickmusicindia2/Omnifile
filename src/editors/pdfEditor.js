import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { PDFDocument, StandardFonts, rgb, degrees } from 'pdf-lib';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;

function hexToRgb(hex) {
  const clean = (hex || '#0f172a').replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return rgb(isNaN(r) ? 0.06 : r, isNaN(g) ? 0.09 : g, isNaN(b) ? 0.16 : b);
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

async function renderUnicodeLineToPngBytes({
  text,
  fontSize = 15,
  color = '#0f172a',
  bgColor = '#ffffff',
  minWidthPt = 0,
  minHeightPt = 0,
  padX = 2,
  padY = 2
}) {
  const dpr = 3;
  const lines = String(text || '').split(/\r?\n/);
  const fontSpec = `600 ${Math.max(8, Math.round(fontSize * dpr))}px "Noto Sans Devanagari", "Noto Sans", system-ui, -apple-system, sans-serif`;

  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d');
  mCtx.font = fontSpec;

  let maxWidth = 12;
  for (const line of lines) {
    const w = mCtx.measureText(line || ' ').width;
    if (w > maxWidth) maxWidth = w;
  }

  const lineHeight = Math.ceil(fontSize * dpr * 1.28);
  const computedW = maxWidth + padX * 2 * dpr;
  const computedH = lines.length * lineHeight + padY * 2 * dpr;

  const totalW = Math.max(Math.ceil(computedW), Math.ceil((minWidthPt || 0) * dpr));
  const totalH = Math.max(Math.ceil(computedH), Math.ceil((minHeightPt || 0) * dpr));

  const canvas = document.createElement('canvas');
  canvas.width = totalW;
  canvas.height = totalH;
  const ctx = canvas.getContext('2d');

  if (bgColor) {
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, totalW, totalH);
  }

  ctx.font = fontSpec;
  ctx.fillStyle = color || '#0f172a';
  ctx.textBaseline = 'middle';

  const blockHeight = lines.length * lineHeight;
  const startY = Math.max(padY * dpr, (totalH - blockHeight) / 2) + lineHeight / 2;

  lines.forEach((line, idx) => {
    ctx.fillText(line, padX * dpr, startY + idx * lineHeight);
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
  constructor(canvas, pageInfoEl, onBytesUpdated, onLineOpened) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.pageInfoEl = pageInfoEl;
    this.onBytesUpdated = onBytesUpdated;
    this.onLineOpened = onLineOpened;

    this.pdfBytes = null;
    this.pdfJsDoc = null;
    this.currentPage = 1;
    this.totalPages = 1;
    this.scale = 1.15;
    this.lastPageWidthPt = 595.28;
    this.lastPageHeightPt = 841.89;

    // Extracted horizontal text lines on current page
    this.pageTextLines = [];
    this.activeLine = null;
    this.showLineGuides = true;

    // Selected coordinates / area in PDF points (bottom-left origin)
    this.selectedX = 60;
    this.selectedY = 700;
    this.selectedWidth = 180;
    this.selectedHeight = 24;
    this.selectedFontSize = 15;

    // Freehand draw state
    this.drawMode = false;
    this.drawColor = '#ef4444';
    this.drawStrokeWidth = 3;
    this.isDrawing = false;
    this.drawPaths = [];
    this.currentPath = null;

    this._bindGestures();
  }

  _clientToPdfPt(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) {
      return { xPt: this.selectedX, yPt: this.selectedY, relX: 0, relY: 0 };
    }
    const relX = Math.max(0, Math.min(rect.width, clientX - rect.left));
    const relY = Math.max(0, Math.min(rect.height, clientY - rect.top));
    const xPt = Math.round((relX / rect.width) * this.lastPageWidthPt);
    const yPt = Math.round(this.lastPageHeightPt - (relY / rect.height) * this.lastPageHeightPt);
    return { xPt, yPt, relX, relY };
  }

  getLineCssBox(lineObj) {
    if (!lineObj) return null;
    const rect = this.canvas.getBoundingClientRect();
    const scaleX = rect.width / this.lastPageWidthPt;
    const scaleY = rect.height / this.lastPageHeightPt;
    const left = lineObj.xPt * scaleX;
    const top = (this.lastPageHeightPt - (lineObj.yPt + lineObj.heightPt)) * scaleY;
    const width = Math.max(90, lineObj.widthPt * scaleX + 12);
    const height = Math.max(24, lineObj.heightPt * scaleY + 6);
    return { left, top, width, height };
  }

  _findLineAtPt(xPt, yPt) {
    for (let i = this.pageTextLines.length - 1; i >= 0; i--) {
      const ln = this.pageTextLines[i];
      const padV = 6;
      const padH = 8;
      if (
        xPt >= ln.xPt - padH &&
        xPt <= ln.xPt + ln.widthPt + padH &&
        yPt >= ln.yPt - padV &&
        yPt <= ln.yPt + ln.heightPt + padV
      ) {
        return ln;
      }
    }
    return null;
  }

  openLineEditorAt(lineObj, fallbackX = null, fallbackY = null) {
    if (lineObj) {
      this.activeLine = lineObj;
      this.selectedX = Math.round(lineObj.xPt);
      this.selectedY = Math.round(lineObj.yPt);
      this.selectedWidth = Math.max(40, Math.round(lineObj.widthPt + 8));
      this.selectedHeight = Math.max(16, Math.round(lineObj.heightPt + 4));
      this.selectedFontSize = Math.max(9, Math.min(44, Math.round(lineObj.fontSizePt || 14)));
    } else {
      this.activeLine = {
        text: '',
        xPt: fallbackX != null ? fallbackX : this.selectedX,
        yPt: fallbackY != null ? fallbackY : this.selectedY,
        widthPt: 180,
        heightPt: 22,
        fontSizePt: this.selectedFontSize || 14,
        isNewLine: true
      };
      this.selectedX = Math.round(this.activeLine.xPt);
      this.selectedY = Math.round(this.activeLine.yPt);
      this.selectedWidth = 180;
      this.selectedHeight = 22;
    }

    this.renderPage();
    if (this.onLineOpened) {
      this.onLineOpened({
        line: this.activeLine,
        box: this.getLineCssBox(this.activeLine)
      });
    }
  }

  toggleLineGuides() {
    this.showLineGuides = !this.showLineGuides;
    this.renderPage();
    return this.showLineGuides;
  }

  _bindGestures() {
    const wrap = this.canvas.parentElement;
    if (!wrap) return;

    let pinchStartDist = 0;
    let pinchStartScale = this.scale;
    let isPinching = false;
    let touchMoved = false;

    const getTouchDist = (t1, t2) => {
      const dx = t2.clientX - t1.clientX;
      const dy = t2.clientY - t1.clientY;
      return Math.hypot(dx, dy);
    };

    wrap.addEventListener(
      'touchstart',
      (e) => {
        touchMoved = false;
        if (e.touches.length === 2) {
          isPinching = true;
          this.isDrawing = false;
          pinchStartDist = getTouchDist(e.touches[0], e.touches[1]);
          pinchStartScale = this.scale;
          e.preventDefault();
          return;
        }

        if (e.touches.length === 1 && this.drawMode) {
          const pt = this._clientToPdfPt(e.touches[0].clientX, e.touches[0].clientY);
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
          return;
        }

        if (this.isDrawing && this.drawMode && e.touches.length === 1 && this.currentPath) {
          touchMoved = true;
          const pt = this._clientToPdfPt(e.touches[0].clientX, e.touches[0].clientY);
          this.currentPath.points.push({ xPt: pt.xPt, yPt: pt.yPt });
          this._redrawOverlays();
          e.preventDefault();
          return;
        }

        if (e.touches.length === 1) {
          touchMoved = true;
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

      if (!this.drawMode && !touchMoved && e.changedTouches.length === 1) {
        const touch = e.changedTouches[0];
        const pt = this._clientToPdfPt(touch.clientX, touch.clientY);
        const hitLine = this._findLineAtPt(pt.xPt, pt.yPt);
        this.openLineEditorAt(hitLine, pt.xPt, pt.yPt);
      }
    });

    this.canvas.addEventListener('click', (e) => {
      if (this.drawMode) return;
      const pt = this._clientToPdfPt(e.clientX, e.clientY);
      const hitLine = this._findLineAtPt(pt.xPt, pt.yPt);
      this.openLineEditorAt(hitLine, pt.xPt, pt.yPt);
    });
  }

  _redrawOverlays() {
    const cssWidth = this.canvas.width / (window.devicePixelRatio || 1);
    const cssHeight = this.canvas.height / (window.devicePixelRatio || 1);
    const scaleX = cssWidth / this.lastPageWidthPt;
    const scaleY = cssHeight / this.lastPageHeightPt;

    if (this.showLineGuides && this.pageTextLines.length) {
      for (const ln of this.pageTextLines) {
        const isSelected = this.activeLine && this.activeLine === ln;
        const bx = ln.xPt * scaleX;
        const by = (this.lastPageHeightPt - (ln.yPt + ln.heightPt)) * scaleY;
        const bw = Math.max(12, ln.widthPt * scaleX);
        const bh = Math.max(12, ln.heightPt * scaleY);

        this.ctx.save();
        this.ctx.strokeStyle = isSelected ? '#22c55e' : 'rgba(59, 130, 246, 0.25)';
        this.ctx.fillStyle = isSelected ? 'rgba(34, 197, 94, 0.14)' : 'rgba(59, 130, 246, 0.02)';
        this.ctx.lineWidth = isSelected ? 2 : 1;
        this.ctx.fillRect(bx, by, bw, bh);
        this.ctx.strokeRect(bx, by, bw, bh);
        this.ctx.restore();
      }
    }

    if (this.drawPaths.length) {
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

  async _extractCurrentPageLines(page, baseViewport) {
    try {
      const textContent = await page.getTextContent();
      const rawItems = [];
      for (const raw of textContent.items || []) {
        if (!raw || !raw.str || !raw.str.trim()) continue;
        const tr = raw.transform || [12, 0, 0, 12, 50, 700];
        const tx = pdfjsLib.Util.transform(baseViewport.transform, tr);
        const fontHeightPx = Math.max(8, Math.hypot(tx[2], tx[3]) || raw.height || 12);
        const widthPx = Math.max(10, raw.width || raw.str.length * (fontHeightPx * 0.5));
        const topPx = tx[5] - fontHeightPx * 0.85;
        const leftPx = tx[4];

        rawItems.push({
          str: raw.str,
          xPt: Math.max(0, leftPx),
          yPt: Math.max(0, baseViewport.height - (topPx + fontHeightPx)),
          widthPt: Math.max(12, widthPx),
          heightPt: Math.max(12, fontHeightPx * 1.15),
          fontSizePt: fontHeightPx
        });
      }

      // Group items on the same horizontal line (yPt within 6pt) left-to-right
      rawItems.sort((a, b) => (Math.abs(b.yPt - a.yPt) > 6 ? b.yPt - a.yPt : a.xPt - b.xPt));
      const groupedLines = [];
      for (const item of rawItems) {
        let targetLine = null;
        for (const g of groupedLines) {
          if (Math.abs(g.yPt - item.yPt) <= 6) {
            targetLine = g;
            break;
          }
        }
        if (!targetLine) {
          groupedLines.push({
            text: item.str,
            xPt: item.xPt,
            yPt: item.yPt,
            rightPt: item.xPt + item.widthPt,
            widthPt: item.widthPt,
            heightPt: item.heightPt,
            fontSizePt: item.fontSizePt
          });
        } else {
          const gap = item.xPt - targetLine.rightPt;
          const spacer = gap > 2.5 && !targetLine.text.endsWith(' ') && !item.str.startsWith(' ') ? ' ' : '';
          targetLine.text += spacer + item.str;
          targetLine.xPt = Math.min(targetLine.xPt, item.xPt);
          targetLine.rightPt = Math.max(targetLine.rightPt, item.xPt + item.widthPt);
          targetLine.widthPt = Math.max(16, targetLine.rightPt - targetLine.xPt);
          targetLine.heightPt = Math.max(targetLine.heightPt, item.heightPt);
          targetLine.fontSizePt = Math.max(targetLine.fontSizePt, item.fontSizePt);
        }
      }
      this.pageTextLines = groupedLines;
    } catch (_) {
      this.pageTextLines = [];
    }
  }

  async loadBytes(bytes) {
    this.pdfBytes = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const loadingTask = pdfjsLib.getDocument({ data: this.pdfBytes.slice() });
    this.pdfJsDoc = await loadingTask.promise;
    this.totalPages = this.pdfJsDoc.numPages;
    if (this.currentPage > this.totalPages) this.currentPage = this.totalPages;
    if (this.currentPage < 1) this.currentPage = 1;
    this.activeLine = null;
    await this.renderPage();
  }

  async renderPage() {
    if (!this.pdfJsDoc) return;
    const page = await this.pdfJsDoc.getPage(this.currentPage);
    const baseViewport = page.getViewport({ scale: 1.0 });
    this.lastPageWidthPt = baseViewport.width;
    this.lastPageHeightPt = baseViewport.height;

    await this._extractCurrentPageLines(page, baseViewport);

    const viewport = page.getViewport({ scale: this.scale });
    const dpr = window.devicePixelRatio || 1;

    this.canvas.width = Math.floor(viewport.width * dpr);
    this.canvas.height = Math.floor(viewport.height * dpr);
    this.canvas.style.width = `${Math.floor(viewport.width)}px`;
    this.canvas.style.height = `${Math.floor(viewport.height)}px`;

    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    await page.render({ canvasContext: this.ctx, viewport }).promise;
    this._redrawOverlays();
    this.pageInfoEl.textContent = `${this.currentPage} / ${this.totalPages}`;
  }

  async prevPage() {
    if (this.currentPage > 1) {
      this.currentPage--;
      this.drawPaths = [];
      this.activeLine = null;
      await this.renderPage();
    }
  }

  async nextPage() {
    if (this.currentPage < this.totalPages) {
      this.currentPage++;
      this.drawPaths = [];
      this.activeLine = null;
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

  // Commit inline line edit: erases/masks old line cleanly and writes the updated line in place
  async commitLineEdit({ text, x, y, width, height, fontSize, color = '#0f172a' }) {
    if (!this.pdfBytes) return;
    const doc = await this._loadEditableDoc();
    const page = doc.getPage(this.currentPage - 1);

    const posX = Number(x != null ? x : this.selectedX) || 50;
    const posY = Number(y != null ? y : this.selectedY) || 700;
    const fSize = Number(fontSize || this.selectedFontSize) || 14;
    const oldW = Number(width || this.selectedWidth) || 160;
    const oldH = Number(height || this.selectedHeight) || Math.max(18, fSize + 4);

    // Mask out old line area cleanly with white
    page.drawRectangle({
      x: Math.max(0, posX - 2),
      y: Math.max(0, posY - 2),
      width: oldW + 6,
      height: oldH + 4,
      color: rgb(1, 1, 1)
    });

    const trimmed = String(text || '');
    if (trimmed.trim().length > 0) {
      const { pngBytes, widthPt, heightPt } = await renderUnicodeLineToPngBytes({
        text: trimmed,
        fontSize: fSize,
        color,
        bgColor: '#ffffff',
        minWidthPt: oldW,
        minHeightPt: oldH
      });
      const embeddedPng = await doc.embedPng(pngBytes);
      page.drawImage(embeddedPng, {
        x: Math.max(0, posX - 1),
        y: Math.max(0, posY - 1),
        width: widthPt,
        height: heightPt
      });
    }

    this.activeLine = null;
    const updated = await doc.save();
    await this.loadBytes(updated);
    if (this.onBytesUpdated) this.onBytesUpdated(updated);
  }

  async addTextToCurrentPage(opts) {
    return this.commitLineEdit(opts);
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
