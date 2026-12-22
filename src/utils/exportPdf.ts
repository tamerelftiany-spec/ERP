import { toJpeg } from 'html-to-image';
import { jsPDF } from 'jspdf';
import {
  buildReportHeading,
  buildSafeExportFilename,
  buildStandalonePrintableHtml,
  getPageDimensionsPx,
  paginateReportRows,
  renderReportPageInnerHtml,
  type ReportExportParams,
} from './reportExportHelpers';

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * Downloads a self-contained, ready-to-print A4 (portrait or landscape) HTML report file.
 * Keeps crisp vector Arabic RTL text and embedded company logo for offline printing.
 */
export function downloadReportAsHtml(params: ReportExportParams): string {
  const heading = buildReportHeading(params.meta, params.mode, params.customTitle);
  const filename = buildSafeExportFilename(heading, 'html');
  const html = buildStandalonePrintableHtml(params);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  triggerBlobDownload(blob, filename);
  return filename;
}

/**
 * Generates and downloads a real multi-page A4 (portrait or landscape) PDF file (.pdf).
 * Uses html-to-image (SVG foreignObject) so the browser natively shapes Arabic RTL text
 * and embeds the company logo cleanly, avoiding jsPDF built-in Arabic glyph bugs.
 */
export async function downloadReportAsPdf(
  params: ReportExportParams,
  onProgress?: (currentPage: number, totalPages: number) => void,
): Promise<string> {
  const orientation = params.orientation ?? 'portrait';
  const { width: pageWidthPx, height: pageHeightPx } = getPageDimensionsPx(orientation);
  const heading = buildReportHeading(params.meta, params.mode, params.customTitle);
  const filename = buildSafeExportFilename(heading, 'pdf');
  const slices = paginateReportRows(
    params.rows,
    params.mode,
    params.includeHeader,
    params.includeSignatures,
    orientation,
  );
  const totalPages = Math.max(1, slices.length);

  // Wait for loaded webfonts so Arabic shaping matches the on-screen preview
  if (document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Ignore font readiness errors and fall back to installed Arabic fonts
    }
  }

  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  host.style.position = 'fixed';
  host.style.top = '0';
  host.style.left = '-10000px';
  host.style.width = `${pageWidthPx}px`;
  host.style.height = `${pageHeightPx}px`;
  host.style.zIndex = '-1';
  host.style.pointerEvents = 'none';
  host.style.background = '#FFFFFF';
  document.body.appendChild(host);

  try {
    const pdf = new jsPDF({
      orientation,
      unit: 'mm',
      format: 'a4',
      compress: true,
    });

    const pageWidthMm = pdf.internal.pageSize.getWidth();
    const pageHeightMm = pdf.internal.pageSize.getHeight();

    for (let i = 0; i < totalPages; i += 1) {
      onProgress?.(i + 1, totalPages);
      const slice = slices[i];
      host.innerHTML = renderReportPageInnerHtml(params, slice, i, totalPages);
      const pageNode = host.firstElementChild as HTMLElement | null;
      if (!pageNode) continue;

      // Allow any embedded data-URL logo image to finish decoding
      const images = Array.from(pageNode.querySelectorAll('img'));
      await Promise.all(
        images.map((img) =>
          img.complete
            ? Promise.resolve()
            : new Promise<void>((resolve) => {
                img.onload = () => resolve();
                img.onerror = () => resolve();
              }),
        ),
      );

      let dataUrl: string;
      try {
        dataUrl = await toJpeg(pageNode, {
          quality: 0.94,
          pixelRatio: 2,
          width: pageWidthPx,
          height: pageHeightPx,
          backgroundColor: '#FFFFFF',
          skipFonts: true,
        });
      } catch {
        // Retry once with standard scale if browser memory is constrained
        dataUrl = await toJpeg(pageNode, {
          quality: 0.9,
          pixelRatio: 1.5,
          width: pageWidthPx,
          height: pageHeightPx,
          backgroundColor: '#FFFFFF',
          skipFonts: true,
        });
      }

      if (i > 0) pdf.addPage('a4', orientation);
      pdf.addImage(dataUrl, 'JPEG', 0, 0, pageWidthMm, pageHeightMm, undefined, 'FAST');
    }

    pdf.save(filename);
    return filename;
  } finally {
    document.body.removeChild(host);
  }
}
