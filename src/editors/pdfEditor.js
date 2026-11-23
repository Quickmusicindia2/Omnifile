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
  page.drawText('OmniFile Studio — Editable PDF', {
    x: 50,
    y: 780,
    size: 18,
    font,
    color: rgb(0.1, 0.15, 0.3)
  });
  return await doc.save();
}

export class PdfEditorController {
  constructor(canvas, pageInfoEl, onBytesUpdated) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.pageInfoEl = pageInfoEl;
    this.onBytesUpdated = onBytesUpdated;
    this.pdfBytes = null;
    this.pdfJsDoc = null;
    this.currentPage = 1;
    this.totalPages = 1;
    this.scale = 1.25;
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
    const viewport = page.getViewport({ scale: this.scale });
    const dpr = window.devicePixelRatio || 1;

    this.canvas.width = Math.floor(viewport.width * dpr);
    this.canvas.height = Math.floor(viewport.height * dpr);
    this.canvas.style.width = `${Math.floor(viewport.width)}px`;
    this.canvas.style.height = `${Math.floor(viewport.height)}px`;

    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    await page.render({ canvasContext: this.ctx, viewport }).promise;
    this.pageInfoEl.textContent = `${this.currentPage} / ${this.totalPages}`;
  }

  async prevPage() {
    if (this.currentPage > 1) {
      this.currentPage--;
      await this.renderPage();
    }
  }

  async nextPage() {
    if (this.currentPage < this.totalPages) {
      this.currentPage++;
      await this.renderPage();
    }
  }

  async zoomIn() {
    this.scale = Math.min(3.0, +(this.scale + 0.25).toFixed(2));
    await this.renderPage();
  }

  async zoomOut() {
    this.scale = Math.max(0.5, +(this.scale - 0.25).toFixed(2));
    await this.renderPage();
  }

  async addTextToCurrentPage({ text, x, y, size, color }) {
    if (!this.pdfBytes || !text) return;
    const doc = await PDFDocument.load(this.pdfBytes);
    const page = doc.getPage(this.currentPage - 1);
    const font = await doc.embedFont(StandardFonts.Helvetica);

    page.drawText(text, {
      x: Number(x) || 50,
      y: Number(y) || 700,
      size: Number(size) || 16,
      font,
      color: hexToRgb(color)
    });

    const updated = await doc.save();
    await this.loadBytes(updated);
    if (this.onBytesUpdated) this.onBytesUpdated(updated);
  }

  async rotateCurrentPage() {
    if (!this.pdfBytes) return;
    const doc = await PDFDocument.load(this.pdfBytes);
    const page = doc.getPage(this.currentPage - 1);
    const currentRot = page.getRotation().angle;
    page.setRotation(degrees((currentRot + 90) % 360));
    const updated = await doc.save();
    await this.loadBytes(updated);
    if (this.onBytesUpdated) this.onBytesUpdated(updated);
  }

  async deleteCurrentPage() {
    if (!this.pdfBytes || this.totalPages <= 1) return false;
    const doc = await PDFDocument.load(this.pdfBytes);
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
    const doc = await PDFDocument.load(this.pdfBytes);
    doc.addPage([595.28, 841.89]);
    const updated = await doc.save();
    this.currentPage = doc.getPageCount();
    await this.loadBytes(updated);
    if (this.onBytesUpdated) this.onBytesUpdated(updated);
  }
  }
