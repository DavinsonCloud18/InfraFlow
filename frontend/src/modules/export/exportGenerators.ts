import { jsPDF } from 'jspdf';
import {
  assessExportDimensions,
  calculatePdfLayoutPlan,
} from '@/modules/export/sceneBuilder';
import type {
  ExportConfig,
  PdfLayoutPlan,
  PreparedExportScene,
} from '@/modules/export/types';

export interface GeneratedExportResult {
  blob: Blob;
  filename: string;
  format: ExportConfig['format'];
  pixelWidth: number;
  pixelHeight: number;
  pageCount: number;
  pdfPlan?: PdfLayoutPlan;
}

function sanitizeFilenameBase(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'infraflow-diagram';
}

export function buildExportFilename(
  diagramName: string,
  mode: ExportConfig['mode'],
  format: ExportConfig['format'],
): string {
  const ext = format === 'jpeg' ? 'jpg' : format;
  const dateStamp = new Date().toISOString().slice(0, 10);
  return `${sanitizeFilenameBase(diagramName)}-${mode}-${dateStamp}.${ext}`;
}

export function serializeSvgElement(svgElement: SVGSVGElement): string {
  const clone = svgElement.cloneNode(true) as SVGSVGElement;
  // Strip any preview-only PDF page grid overlay before generating the actual export file
  const previewOverlay = clone.querySelector('[data-testid="pdf-multipage-preview-overlay"]');
  if (previewOverlay) {
    previewOverlay.remove();
  }
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  return new XMLSerializer().serializeToString(clone);
}

export async function rasterizeExportSvgToCanvas(
  svgElement: SVGSVGElement,
  scene: PreparedExportScene,
  scale: number,
  options?: { forceSolidBackgroundHex?: string | null; timeoutMs?: number },
): Promise<HTMLCanvasElement> {
  const assessment = assessExportDimensions(scene.totalWidth, scene.totalHeight, scale);
  if (assessment.error) {
    throw new Error(assessment.error);
  }

  const svgMarkup = serializeSvgElement(svgElement);
  const svgBlob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
  const objectUrl = URL.createObjectURL(svgBlob);
  const timeoutMs = options?.timeoutMs ?? 20_000;

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      const timer = window.setTimeout(() => {
        reject(new Error('Export rendering timed out while rasterizing the diagram.'));
      }, timeoutMs);

      image.onload = () => {
        window.clearTimeout(timer);
        resolve(image);
      };
      image.onerror = () => {
        window.clearTimeout(timer);
        reject(new Error('Failed to render diagram SVG image for export.'));
      };
      image.src = objectUrl;
    });

    const canvas = document.createElement('canvas');
    canvas.width = assessment.pixelWidth;
    canvas.height = assessment.pixelHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser 2D canvas context is unavailable for export rendering.');
    }

    const bg = options?.forceSolidBackgroundHex ?? scene.backgroundHex;
    if (bg) {
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: 'image/png' | 'image/jpeg',
  quality?: number,
): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error(`Failed to encode ${mimeType} image output.`));
          return;
        }
        resolve(blob);
      },
      mimeType,
      quality,
    );
  });
}

function releaseCanvas(canvas: HTMLCanvasElement): void {
  canvas.width = 0;
  canvas.height = 0;
}

export async function generateExportArtifact(
  svgElement: SVGSVGElement,
  scene: PreparedExportScene,
  config: ExportConfig,
): Promise<GeneratedExportResult> {
  if (scene.isEmpty) {
    throw new Error(scene.emptyReason || 'Cannot export an empty diagram.');
  }

  const filename = buildExportFilename(scene.sanitizedMetadata.title, config.mode, config.format);

  if (config.format === 'png') {
    const canvas = await rasterizeExportSvgToCanvas(svgElement, scene, config.scale);
    try {
      const blob = await canvasToBlob(canvas, 'image/png');
      return {
        blob,
        filename,
        format: 'png',
        pixelWidth: canvas.width,
        pixelHeight: canvas.height,
        pageCount: 1,
      };
    } finally {
      releaseCanvas(canvas);
    }
  }

  if (config.format === 'jpeg') {
    const solidBg = scene.backgroundHex ?? '#ffffff';
    const canvas = await rasterizeExportSvgToCanvas(svgElement, scene, config.scale, {
      forceSolidBackgroundHex: solidBg,
    });
    try {
      const clampedQuality = Math.max(0.5, Math.min(1.0, config.jpegQuality));
      const blob = await canvasToBlob(canvas, 'image/jpeg', clampedQuality);
      return {
        blob,
        filename,
        format: 'jpeg',
        pixelWidth: canvas.width,
        pixelHeight: canvas.height,
        pageCount: 1,
      };
    } finally {
      releaseCanvas(canvas);
    }
  }

  // High-resolution Single-Page or Multi-Page PDF via jsPDF (extensible for future vector PDF)
  const pdfPlan = calculatePdfLayoutPlan(scene.totalWidth, scene.totalHeight, config.pdf);
  const fullCanvas = await rasterizeExportSvgToCanvas(svgElement, scene, config.scale, {
    forceSolidBackgroundHex: scene.backgroundHex ?? '#ffffff',
  });

  try {
    const doc = new jsPDF({
      orientation: config.pdf.orientation,
      unit: 'mm',
      format: config.pdf.paperSize,
      compress: true,
    });

    // Sanitized PDF document metadata (never includes masked IPs/hostnames or OS username)
    doc.setProperties({
      title: scene.sanitizedMetadata.title,
      subject:
        scene.sanitizedMetadata.description ||
        `InfraFlow ${scene.mode.replace('_', ' ')} diagram export`,
      creator: 'InfraFlow',
      ...(scene.sanitizedMetadata.preparedBy
        ? { author: scene.sanitizedMetadata.preparedBy }
        : {}),
    });

    for (const tile of pdfPlan.tiles) {
      if (tile.pageIndex > 0) {
        doc.addPage(config.pdf.paperSize, config.pdf.orientation);
      }

      const cropX = Math.max(0, Math.floor(tile.srcX * config.scale));
      const cropY = Math.max(0, Math.floor(tile.srcY * config.scale));
      const cropW = Math.max(
        1,
        Math.min(fullCanvas.width - cropX, Math.ceil(tile.srcWidth * config.scale)),
      );
      const cropH = Math.max(
        1,
        Math.min(fullCanvas.height - cropY, Math.ceil(tile.srcHeight * config.scale)),
      );

      const tileCanvas = document.createElement('canvas');
      tileCanvas.width = cropW;
      tileCanvas.height = cropH;
      const tileCtx = tileCanvas.getContext('2d');
      if (!tileCtx) {
        throw new Error('Failed to allocate temporary tile canvas for PDF generation.');
      }

      tileCtx.fillStyle = scene.backgroundHex ?? '#ffffff';
      tileCtx.fillRect(0, 0, cropW, cropH);
      tileCtx.drawImage(fullCanvas, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);

      const tileDataUrl = tileCanvas.toDataURL('image/png');
      releaseCanvas(tileCanvas);

      // Center on single-page fit; top-left align within margins on multi-page tiles
      const drawX =
        pdfPlan.tiles.length === 1
          ? pdfPlan.marginMm + Math.max(0, (pdfPlan.printableWidthMm - tile.drawWidthMm) / 2)
          : pdfPlan.marginMm;
      const drawY =
        pdfPlan.tiles.length === 1
          ? pdfPlan.marginMm + Math.max(0, (pdfPlan.printableHeightMm - tile.drawHeightMm) / 2)
          : pdfPlan.marginMm;

      doc.addImage(tileDataUrl, 'PNG', drawX, drawY, tile.drawWidthMm, tile.drawHeightMm, undefined, 'FAST');

      // Subtle page border & continuation indicators for Multi-Page PDF
      if (pdfPlan.tiles.length > 1) {
        doc.setDrawColor(203, 213, 225);
        doc.setLineWidth(0.2);
        doc.rect(drawX, drawY, tile.drawWidthMm, tile.drawHeightMm);

        doc.setFontSize(8);
        doc.setTextColor(100, 116, 139);
        const footerY = pdfPlan.paperHeightMm - Math.max(4, pdfPlan.marginMm / 2);
        doc.text(scene.sanitizedMetadata.title, pdfPlan.marginMm, footerY);
        doc.text(
          `Page ${tile.pageIndex + 1} of ${pdfPlan.tiles.length}  (Row ${tile.row + 1}/${tile.totalRows}, Col ${tile.col + 1}/${tile.totalCols})`,
          pdfPlan.paperWidthMm - pdfPlan.marginMm,
          footerY,
          { align: 'right' },
        );

        // Continuation indicators along tiled edges
        if (tile.col < tile.totalCols - 1) {
          doc.text(
            `Continues on Page ${tile.pageIndex + 2} →`,
            drawX + tile.drawWidthMm - 1,
            drawY + tile.drawHeightMm + 3.5,
            { align: 'right' },
          );
        }
        if (tile.row < tile.totalRows - 1) {
          const nextRowPage = (tile.row + 1) * tile.totalCols + tile.col + 1;
          doc.text(
            `↓ Continues on Page ${nextRowPage}`,
            drawX + 1,
            drawY + tile.drawHeightMm + 3.5,
          );
        }
      }
    }

    const pdfBlob = doc.output('blob');
    return {
      blob: pdfBlob,
      filename,
      format: 'pdf',
      pixelWidth: fullCanvas.width,
      pixelHeight: fullCanvas.height,
      pageCount: pdfPlan.tiles.length,
      pdfPlan,
    };
  } finally {
    releaseCanvas(fullCanvas);
  }
}

export function triggerBrowserDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
