import ExcelJS from 'exceljs';
import {
  STAGE_DEFINITIONS,
  type ComputedInventoryItem,
  type FactorySheetMeta,
  type PageOrientation,
  type PrintSheetMode,
  type SheetSummary,
} from '../types/inventory';
import { computeSummary } from './calculations';
import { isSafeLogoDataUrl } from './branding';
import {
  buildReportHeading,
  buildSafeExportFilename,
  paginateReportRows,
} from './reportExportHelpers';

export interface StyledExcelExportParams {
  meta: FactorySheetMeta;
  companyLogo?: string | null;
  rows: ComputedInventoryItem[];
  customTitle?: string;
  sortLabel?: string;
  mode?: PrintSheetMode;
  orientation?: PageOrientation;
  includeHeader?: boolean;
  includeSignatures?: boolean;
  blankCountSheet?: boolean;
  dateLabel?: string;
}

// Exact color palette matching the PDF export
const COLORS = {
  navy: 'FF172B4D',
  darkNavy: 'FF0F172A',
  borderSlate: 'FF1E293B',
  greenHdr: 'FF14532D',
  amberHdr: 'FF92400E',
  blueHdr: 'FF2E75B6',
  greenBg: 'FFE8F5E9',
  amberBg: 'FFFEF3C7',
  redBg: 'FFFEE2E2',
  redText: 'FF991B1B',
  slateSoft: 'FFEEF2F6',
  zebraBg: 'FFF8FAFC',
  totalsBg: 'FFE2E8F0',
  white: 'FFFFFFFF',
  black: 'FF000000',
  subtitle: 'FF334155',
  notesText: 'FF475569',
  sigLine: 'FF334155',
} as const;

const FONT_NAME = 'IBM Plex Sans Arabic';
const NUMBER_FMT = '#,##0';

const THIN_CELL_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: COLORS.borderSlate } },
  bottom: { style: 'thin', color: { argb: COLORS.borderSlate } },
  left: { style: 'thin', color: { argb: COLORS.borderSlate } },
  right: { style: 'thin', color: { argb: COLORS.borderSlate } },
};

const HEADER_CELL_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: COLORS.darkNavy } },
  bottom: { style: 'medium', color: { argb: COLORS.darkNavy } },
  left: { style: 'thin', color: { argb: COLORS.darkNavy } },
  right: { style: 'thin', color: { argb: COLORS.darkNavy } },
};

const TOTALS_CELL_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'medium', color: { argb: COLORS.darkNavy } },
  bottom: { style: 'thin', color: { argb: COLORS.borderSlate } },
  left: { style: 'thin', color: { argb: COLORS.borderSlate } },
  right: { style: 'thin', color: { argb: COLORS.borderSlate } },
};

function solidFill(argb: string): ExcelJS.Fill {
  return {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb },
  };
}

function escapeExcelHeaderFooterText(value: string): string {
  return value.replace(/&/g, '&&');
}

function getColumnLetter(colNumber: number): string {
  let num = colNumber;
  let letter = '';
  while (num > 0) {
    const rem = (num - 1) % 26;
    letter = String.fromCharCode(65 + rem) + letter;
    num = Math.floor((num - 1) / 26);
  }
  return letter;
}

function parseExcelImageDataUrl(
  dataUrl: string | null | undefined,
): { base64: string; extension: 'png' | 'jpeg' | 'gif' } | null {
  if (!dataUrl || !isSafeLogoDataUrl(dataUrl)) return null;
  const match = dataUrl.match(/^data:image\/(png|jpeg|gif);base64,([A-Za-z0-9+/=]+)$/);
  if (!match) return null;
  const extension = match[1] as 'png' | 'jpeg' | 'gif';
  return { base64: match[2], extension };
}

/**
 * In browsers, rasterizes WebP/SVG data URLs to PNG so ExcelJS can embed the logo cleanly.
 */
async function ensureExcelCompatibleLogo(
  logoDataUrl: string | null | undefined,
): Promise<string | null> {
  if (!logoDataUrl || !isSafeLogoDataUrl(logoDataUrl)) return null;
  if (/^data:image\/(png|jpeg|gif);base64,/.test(logoDataUrl)) {
    return logoDataUrl;
  }
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return null;
  }
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('logo decode failed'));
      el.src = logoDataUrl;
    });
    const maxDim = 220;
    const srcW = img.naturalWidth || img.width || 120;
    const srcH = img.naturalHeight || img.height || 60;
    const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(srcW * scale));
    canvas.height = Math.max(1, Math.round(srcH * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const pngUrl = canvas.toDataURL('image/png');
    return isSafeLogoDataUrl(pngUrl) ? pngUrl : null;
  } catch {
    return null;
  }
}

function getPrintableDimensionsPt(orientation: PageOrientation): {
  widthPt: number;
  heightPt: number;
} {
  if (orientation === 'landscape') {
    return {
      widthPt: (297 - 9.2) * 2.8346, // ≈ 815.8 pt
      heightPt: (210 - 11.2) * 2.8346 - 16, // ≈ 547.5 pt
    };
  }
  return {
    widthPt: (210 - 7.2) * 2.8346, // ≈ 574.9 pt
    heightPt: (297 - 10.2) * 2.8346 - 16, // ≈ 796.9 pt
  };
}

function computeFitScale(colWidths: number[], orientation: PageOrientation): number {
  const { widthPt } = getPrintableDimensionsPt(orientation);
  const contentWidthPt = colWidths.reduce((sum, w) => sum + w * 5.25 + 3.75, 0);
  return Math.max(0.45, Math.min(1, widthPt / Math.max(1, contentWidthPt)));
}

function roundHalf(value: number): number {
  return Math.round(value * 2) / 2;
}

/** Converts a desired printed font/row size (in pt) to the exact Excel sheet unit accounting for fitToWidth scaling. */
function toSheetSize(targetPrintedPt: number, fitScale: number): number {
  return roundHalf(targetPrintedPt / fitScale);
}

/**
 * Calculates ideal row height (in Excel points) so each paginated A4 sheet
 * fills the printable page height cleanly just like the PDF output.
 */
function computeExcelPageRowHeightPt(options: {
  orientation: PageOrientation;
  fitScale: number;
  rowCountInSlice: number;
  headerRowsHeightPt: number;
  theadHeightPt: number;
  showTotals: boolean;
  totalsHeightPt: number;
  showSignatures: boolean;
  signaturesHeightPt: number;
  minPrintedHeightPt: number;
  maxPrintedHeightPt: number;
}): number {
  const { heightPt } = getPrintableDimensionsPt(options.orientation);
  const effectiveSheetHeightPt = heightPt / options.fitScale;

  const safetyPt = toSheetSize(16, options.fitScale);
  const fixedPt =
    options.headerRowsHeightPt +
    options.theadHeightPt +
    (options.showTotals ? options.totalsHeightPt : 0) +
    (options.showSignatures ? options.signaturesHeightPt : 0) +
    safetyPt;

  const availableBodyPt = Math.max(120, effectiveSheetHeightPt - fixedPt);
  const rawPt = Math.floor((availableBodyPt / Math.max(1, options.rowCountInSlice)) * 2) / 2;
  const minPt = toSheetSize(options.minPrintedHeightPt, options.fitScale);
  const maxPt = toSheetSize(options.maxPrintedHeightPt, options.fitScale);
  return Math.max(minPt, Math.min(maxPt, rawPt));
}

function configurePrintSetup(
  ws: ExcelJS.Worksheet,
  options: {
    orientation: PageOrientation;
    printTitlesEndRow: number;
    footerLabel: string;
    dateLabel: string;
    fitToHeight?: number;
  },
): void {
  const isLandscape = options.orientation === 'landscape';
  ws.views = [
    {
      rightToLeft: true,
      showGridLines: true,
      activeCell: 'A1',
    },
  ];
  ws.pageSetup = {
    paperSize: 9, // A4
    orientation: options.orientation,
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: options.fitToHeight ?? 0,
    horizontalCentered: true,
    verticalCentered: false,
    showGridLines: false,
    margins: isLandscape
      ? { left: 0.18, right: 0.18, top: 0.2, bottom: 0.24, header: 0.08, footer: 0.1 }
      : { left: 0.14, right: 0.14, top: 0.18, bottom: 0.22, header: 0.08, footer: 0.1 },
    printTitlesRow: `1:${options.printTitlesEndRow}`,
  };
  ws.headerFooter = {
    oddFooter: `&R${escapeExcelHeaderFooterText(options.footerLabel)} · ${escapeExcelHeaderFooterText(options.dateLabel)}&L&P / &N`,
  };
}

/**
 * Adds the company branding + report title + date/count header block matching the PDF.
 * Returns { nextRow, headerHeightPt }.
 */
function addHeaderBlock(
  ws: ExcelJS.Worksheet,
  options: {
    colCount: number;
    meta: FactorySheetMeta;
    logoId: number | null;
    heading: string;
    sortLabel?: string;
    totalCount: number;
    dateLabel: string;
    includeHeader: boolean;
    orientation: PageOrientation;
    fitScale: number;
  },
): { nextRow: number; headerHeightPt: number } {
  if (!options.includeHeader) {
    return { nextRow: 1, headerHeightPt: 0 };
  }

  const isLandscape = options.orientation === 'landscape';
  const s = (pt: number) => toSheetSize(pt, options.fitScale);
  const companyName = options.meta.companyName?.trim() ?? '';
  const subParts = [
    options.meta.department,
    options.meta.subtitle,
    options.sortLabel ? `الترتيب: ${options.sortLabel}` : '',
  ].filter(Boolean);
  const notesText = options.meta.notes?.trim() ?? '';

  const totalCols = options.colCount;
  const metaColSpan = totalCols >= 15 ? 3 : 2;
  const leftEndCol = Math.max(2, totalCols - metaColSpan);
  const metaStartCol = leftEndCol + 1;

  const r1 = 1;
  const r2 = 2;
  const r3 = 3;
  const hasNotes = notesText.length > 0;
  const rNotes = hasNotes ? 4 : 0;
  const spacerRow = hasNotes ? 5 : 4;

  // In RTL Excel, column 1 (A) is the rightmost edge (where the logo sits just like PDF)
  const textStartCol = options.logoId !== null ? 2 : 1;

  ws.mergeCells(r1, textStartCol, r1, leftEndCol);
  const companyCell = ws.getCell(r1, textStartCol);
  companyCell.value = companyName || ' ';
  companyCell.font = {
    name: FONT_NAME,
    size: s(isLandscape ? 10 : 9.5),
    bold: true,
    color: { argb: COLORS.navy },
  };
  companyCell.alignment = {
    horizontal: 'right',
    vertical: 'bottom',
    readingOrder: 'rtl',
    indent: options.logoId !== null ? 1 : 0,
  };
  ws.getRow(r1).height = companyName ? s(isLandscape ? 15 : 14) : s(4);

  ws.mergeCells(r2, textStartCol, r2, leftEndCol);
  const titleCell = ws.getCell(r2, textStartCol);
  titleCell.value = options.heading;
  titleCell.font = {
    name: FONT_NAME,
    size: s(isLandscape ? 13.5 : 12.5),
    bold: true,
    color: { argb: COLORS.darkNavy },
  };
  titleCell.alignment = {
    horizontal: 'right',
    vertical: 'middle',
    readingOrder: 'rtl',
    wrapText: true,
    indent: options.logoId !== null ? 1 : 0,
  };
  ws.getRow(r2).height = s(isLandscape ? 20 : 19);

  ws.mergeCells(r3, textStartCol, r3, leftEndCol);
  const subCell = ws.getCell(r3, textStartCol);
  subCell.value = subParts.join(' · ');
  subCell.font = {
    name: FONT_NAME,
    size: s(isLandscape ? 8.2 : 7.5),
    bold: false,
    color: { argb: COLORS.subtitle },
  };
  subCell.alignment = {
    horizontal: 'right',
    vertical: 'top',
    readingOrder: 'rtl',
    wrapText: true,
    indent: options.logoId !== null ? 1 : 0,
  };
  ws.getRow(r3).height = subParts.length > 0 ? s(isLandscape ? 13 : 12.5) : s(4);

  // Date & Item count (left edge in RTL)
  ws.mergeCells(r1, metaStartCol, r1, totalCols);
  const dateCell = ws.getCell(r1, metaStartCol);
  dateCell.value = `التاريخ: ${options.dateLabel}`;
  dateCell.font = {
    name: FONT_NAME,
    size: s(isLandscape ? 8.2 : 7.6),
    bold: true,
    color: { argb: COLORS.darkNavy },
  };
  dateCell.alignment = {
    horizontal: 'left',
    vertical: 'bottom',
    readingOrder: 'rtl',
  };

  ws.mergeCells(r2, metaStartCol, r2, totalCols);
  const countCell = ws.getCell(r2, metaStartCol);
  countCell.value = `عدد الأصناف: ${options.totalCount}`;
  countCell.font = {
    name: FONT_NAME,
    size: s(isLandscape ? 8.2 : 7.6),
    bold: true,
    color: { argb: COLORS.darkNavy },
  };
  countCell.alignment = {
    horizontal: 'left',
    vertical: 'middle',
    readingOrder: 'rtl',
  };

  if (options.logoId !== null) {
    ws.mergeCells(r1, 1, r3, 1);
    ws.getCell(r1, 1).alignment = { horizontal: 'center', vertical: 'middle' };
    try {
      const logoPx = Math.round(s(isLandscape ? 40 : 36));
      ws.addImage(options.logoId, {
        tl: { col: 0.08, row: 0.12 },
        ext: { width: logoPx, height: logoPx },
        editAs: 'oneCell',
      });
    } catch {
      // Ignore logo placement errors safely without blocking workbook generation
    }
  }

  let borderRow = r3;
  if (hasNotes) {
    ws.mergeCells(rNotes, 1, rNotes, totalCols);
    const notesCell = ws.getCell(rNotes, 1);
    notesCell.value = `ملاحظات: ${notesText}`;
    notesCell.font = {
      name: FONT_NAME,
      size: s(7.2),
      color: { argb: COLORS.notesText },
    };
    notesCell.alignment = {
      horizontal: 'right',
      vertical: 'middle',
      readingOrder: 'rtl',
      wrapText: true,
    };
    ws.getRow(rNotes).height = s(12);
    borderRow = rNotes;
  }

  // Thick dark bottom rule matching PDF header border-bottom: 2.5px solid #0F172A
  for (let c = 1; c <= totalCols; c += 1) {
    const cell = ws.getCell(borderRow, c);
    cell.border = {
      ...cell.border,
      bottom: { style: 'medium', color: { argb: COLORS.darkNavy } },
    };
  }

  ws.getRow(spacerRow).height = s(5);

  const totalPt =
    (ws.getRow(r1).height ?? 0) +
    (ws.getRow(r2).height ?? 0) +
    (ws.getRow(r3).height ?? 0) +
    (hasNotes ? (ws.getRow(rNotes).height ?? 0) : 0) +
    (ws.getRow(spacerRow).height ?? 0);

  return { nextRow: spacerRow + 1, headerHeightPt: totalPt };
}

/**
 * Adds the 3-column signature block matching the PDF verbatim.
 */
function addSignaturesBlock(
  ws: ExcelJS.Worksheet,
  startRow: number,
  colCount: number,
  orientation: PageOrientation,
  fitScale: number,
): number {
  const isLandscape = orientation === 'landscape';
  const s = (pt: number) => toSheetSize(pt, fitScale);
  const spacerRow = startRow;
  ws.getRow(spacerRow).height = s(isLandscape ? 12 : 14);

  const labelRow = spacerRow + 1;
  const blankRow = spacerRow + 2;
  const lineRow = spacerRow + 3;

  ws.getRow(labelRow).height = s(isLandscape ? 16 : 16);
  ws.getRow(blankRow).height = s(isLandscape ? 22 : 24);
  ws.getRow(lineRow).height = s(isLandscape ? 16 : 16);

  const c1End = Math.max(1, Math.floor(colCount / 3));
  const c2Start = c1End + 1;
  const c2End = Math.max(c2Start, Math.floor((colCount * 2) / 3));
  const c3Start = c2End + 1;

  const blocks = [
    { start: 1, end: c1End, label: 'مسؤول الجرد / أمين المخزن' },
    { start: c2Start, end: c2End, label: 'مدير الإنتاج والتخطيط' },
    { start: c3Start, end: colCount, label: 'يعتمد / المدير العام' },
  ].filter((b) => b.start <= b.end);

  for (const block of blocks) {
    if (block.start < block.end) {
      ws.mergeCells(labelRow, block.start, labelRow, block.end);
      ws.mergeCells(lineRow, block.start, lineRow, block.end);
    }
    const labelCell = ws.getCell(labelRow, block.start);
    labelCell.value = block.label;
    labelCell.font = {
      name: FONT_NAME,
      size: s(isLandscape ? 9 : 8.6),
      bold: true,
      color: { argb: COLORS.darkNavy },
    };
    labelCell.alignment = {
      horizontal: 'center',
      vertical: 'middle',
      readingOrder: 'rtl',
    };

    const sigCell = ws.getCell(lineRow, block.start);
    sigCell.value = 'التوقيع';
    sigCell.font = {
      name: FONT_NAME,
      size: s(isLandscape ? 8.6 : 8.2),
      bold: true,
      color: { argb: COLORS.darkNavy },
    };
    sigCell.alignment = {
      horizontal: 'center',
      vertical: 'top',
      readingOrder: 'rtl',
    };
    for (let c = block.start; c <= block.end; c += 1) {
      ws.getCell(lineRow, c).border = {
        top: { style: 'thin', color: { argb: COLORS.sigLine } },
      };
    }
  }

  return lineRow;
}

function buildBalanceWorksheet(
  wb: ExcelJS.Workbook,
  sheetName: string,
  params: {
    meta: FactorySheetMeta;
    logoId: number | null;
    rows: ComputedInventoryItem[];
    summary: SheetSummary;
    heading: string;
    sortLabel?: string;
    withCutting: boolean;
    orientation: PageOrientation;
    includeHeader: boolean;
    includeSignatures: boolean;
    dateLabel: string;
  },
): ExcelJS.Worksheet {
  const ws = wb.addWorksheet(sheetName);
  const isLandscape = params.orientation === 'landscape';
  const withCutting = params.withCutting;

  // 18 columns (balance) or 20 columns (balance + cutting), exact match to PDF
  const colWidths = isLandscape
    ? withCutting
      ? [4.6, 8.2, 23, 7.6, 8.2, 8.2, 8.2, 8.2, 8.2, 8.2, 8.2, 8.2, 8.2, 9.8, 9.5, 10.2, 10.0, 9.8, 9.4, 9.4]
      : [5.0, 9.0, 27, 8.2, 9.2, 9.2, 9.2, 9.2, 9.2, 9.2, 9.2, 9.2, 9.2, 11.0, 10.5, 11.2, 11.0, 10.5]
    : withCutting
      ? [4.0, 7.4, 19, 6.6, 6.7, 6.7, 6.7, 6.7, 6.7, 6.7, 6.7, 6.7, 6.7, 8.4, 8.0, 8.8, 8.6, 8.4, 8.2, 8.2]
      : [4.2, 7.8, 21.5, 7.0, 7.3, 7.3, 7.3, 7.3, 7.3, 7.3, 7.3, 7.3, 7.3, 9.0, 8.8, 9.5, 9.4, 9.0];

  ws.columns = colWidths.map((width) => ({ width }));
  const fitScale = computeFitScale(colWidths, params.orientation);
  const s = (pt: number) => toSheetSize(pt, fitScale);

  const { nextRow, headerHeightPt } = addHeaderBlock(ws, {
    colCount: colWidths.length,
    meta: params.meta,
    logoId: params.logoId,
    heading: params.heading,
    sortLabel: params.sortLabel,
    totalCount: params.rows.length,
    dateLabel: params.dateLabel,
    includeHeader: params.includeHeader,
    orientation: params.orientation,
    fitScale,
  });

  const headers: { label: string; bg: string }[] = [
    { label: 'م', bg: COLORS.navy },
    { label: 'الكود', bg: COLORS.navy },
    { label: 'اسم الصنف', bg: COLORS.navy },
    { label: 'الموديل', bg: COLORS.navy },
    ...STAGE_DEFINITIONS.map((st) => ({ label: st.label, bg: COLORS.navy })),
    { label: 'إجمالي المصنع', bg: COLORS.greenHdr },
    { label: 'متبقي توريد', bg: COLORS.amberHdr },
    { label: 'مطلوب مقصات', bg: COLORS.darkNavy },
    { label: 'مطلوب مكابس', bg: COLORS.navy },
    { label: 'مطلوب لحام', bg: COLORS.navy },
    ...(withCutting
      ? [
          { label: 'ماتم تقطيعه', bg: COLORS.blueHdr },
          { label: 'المتبقي', bg: COLORS.blueHdr },
        ]
      : []),
  ];

  const headerRowIdx = nextRow;
  const headerRow = ws.getRow(headerRowIdx);
  const theadHeightPt = s(isLandscape ? 32 : 34);
  headerRow.height = theadHeightPt;

  const hdrFontSize = s(isLandscape ? (withCutting ? 6.8 : 7.3) : withCutting ? 5.6 : 6.1);
  const bodyFontSize = s(isLandscape ? (withCutting ? 7.6 : 8.2) : withCutting ? 6.1 : 6.6);
  const nameFontSize = s(isLandscape ? (withCutting ? 7.6 : 8.3) : withCutting ? 6.2 : 6.7);

  headers.forEach((h, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = h.label;
    cell.fill = solidFill(h.bg);
    cell.font = {
      name: FONT_NAME,
      size: hdrFontSize,
      bold: true,
      color: { argb: COLORS.white },
    };
    cell.alignment = {
      horizontal: 'center',
      vertical: 'middle',
      wrapText: true,
      readingOrder: 'rtl',
    };
    cell.border = HEADER_CELL_BORDER;
  });

  const slices = paginateReportRows(
    params.rows,
    withCutting ? 'balance_with_cutting' : 'balance',
    params.includeHeader,
    params.includeSignatures,
    params.orientation,
  );

  const firstDataRow = headerRowIdx + 1;
  let currentRow = firstDataRow;
  const totalsHeightPt = s(isLandscape ? 23 : 24);
  const signaturesHeightPt = s(isLandscape ? 66 : 70);

  slices.forEach((slice, sliceIdx) => {
    const isLastSlice = sliceIdx === slices.length - 1;
    const rowHeightPt = computeExcelPageRowHeightPt({
      orientation: params.orientation,
      fitScale,
      rowCountInSlice: Math.max(1, slice.rows.length),
      headerRowsHeightPt: headerHeightPt,
      theadHeightPt,
      showTotals: slice.showTotals,
      totalsHeightPt,
      showSignatures: slice.showSignatures,
      signaturesHeightPt,
      minPrintedHeightPt: isLandscape ? 16 : 18,
      maxPrintedHeightPt: isLandscape ? 23 : 27,
    });

    slice.rows.forEach((item, idxInSlice) => {
      const r = currentRow;
      const row = ws.getRow(r);
      row.height = rowHeightPt;
      const baseBg = idxInSlice % 2 === 1 ? COLORS.zebraBg : COLORS.white;

      const setCell = (
        col: number,
        value: ExcelJS.CellValue,
        opts?: {
          bg?: string;
          color?: string;
          bold?: boolean;
          align?: 'center' | 'right';
          numFmt?: string;
          fontSize?: number;
        },
      ) => {
        const cell = row.getCell(col);
        cell.value = value;
        cell.fill = solidFill(opts?.bg ?? baseBg);
        cell.font = {
          name: FONT_NAME,
          size: opts?.fontSize ?? bodyFontSize,
          bold: opts?.bold ?? false,
          color: { argb: opts?.color ?? COLORS.black },
        };
        cell.alignment = {
          horizontal: opts?.align ?? 'center',
          vertical: 'middle',
          wrapText: opts?.align === 'right',
          readingOrder: opts?.align === 'right' ? 'rtl' : 'ltr',
        };
        cell.border = THIN_CELL_BORDER;
        if (opts?.numFmt) cell.numFmt = opts.numFmt;
      };

      setCell(1, item.order, { bold: true });
      setCell(2, item.code, { bold: true });
      setCell(3, item.name, { bold: true, align: 'right', fontSize: nameFontSize });
      setCell(4, item.model, { bold: true });

      STAGE_DEFINITIONS.forEach((st, sIdx) => {
        setCell(5 + sIdx, item[st.key], { bold: true, numFmt: NUMBER_FMT });
      });

      // Live Excel formulas with cached results for immediate display
      setCell(
        14,
        { formula: `SUM(E${r}:M${r})`, result: item.factoryTotal },
        { bg: COLORS.greenBg, bold: true, numFmt: NUMBER_FMT },
      );
      setCell(15, item.dailySupply, {
        bg: COLORS.amberBg,
        bold: true,
        numFmt: NUMBER_FMT,
      });
      setCell(
        16,
        { formula: `O${r}-N${r}`, result: item.requiredFromShears },
        {
          bg: item.requiredFromShears > 0 ? COLORS.redBg : COLORS.slateSoft,
          color: item.requiredFromShears > 0 ? COLORS.redText : COLORS.black,
          bold: true,
          numFmt: NUMBER_FMT,
        },
      );
      setCell(
        17,
        { formula: `P${r}+E${r}`, result: item.requiredFromPresses },
        {
          bg: item.requiredFromPresses > 0 ? COLORS.redBg : baseBg,
          color: item.requiredFromPresses > 0 ? COLORS.redText : COLORS.black,
          bold: true,
          numFmt: NUMBER_FMT,
        },
      );
      setCell(
        18,
        { formula: `Q${r}+F${r}+G${r}`, result: item.requiredFromWelding },
        {
          bg: item.requiredFromWelding > 0 ? COLORS.redBg : baseBg,
          color: item.requiredFromWelding > 0 ? COLORS.redText : COLORS.black,
          bold: true,
          numFmt: NUMBER_FMT,
        },
      );

      if (withCutting) {
        setCell(19, item.cutDone === 0 ? null : item.cutDone, {
          bold: true,
          numFmt: NUMBER_FMT,
        });
        setCell(
          20,
          { formula: `P${r}-S${r}`, result: item.cutRemaining },
          {
            bg: item.cutRemaining > 0 ? COLORS.redBg : baseBg,
            color: item.cutRemaining > 0 ? COLORS.redText : COLORS.black,
            bold: true,
            numFmt: NUMBER_FMT,
          },
        );
      }

      currentRow += 1;
    });

    if (!isLastSlice && slice.rows.length > 0) {
      ws.getRow(currentRow - 1).addPageBreak();
    }
  });

  const lastDataRow = Math.max(firstDataRow, currentRow - 1);

  const totalsRowIdx = currentRow;
  const totalsRow = ws.getRow(totalsRowIdx);
  totalsRow.height = totalsHeightPt;
  ws.mergeCells(totalsRowIdx, 1, totalsRowIdx, 4);
  const totalLabelCell = totalsRow.getCell(1);
  totalLabelCell.value = `الإجمالي (${params.summary.itemCount} صنف)`;
  totalLabelCell.font = {
    name: FONT_NAME,
    size: nameFontSize,
    bold: true,
    color: { argb: COLORS.darkNavy },
  };
  totalLabelCell.alignment = {
    horizontal: 'right',
    vertical: 'middle',
    readingOrder: 'rtl',
    indent: 1,
  };
  for (let c = 1; c <= 4; c += 1) {
    totalsRow.getCell(c).fill = solidFill(COLORS.totalsBg);
    totalsRow.getCell(c).border = TOTALS_CELL_BORDER;
  }

  const cachedTotals: number[] = [
    ...STAGE_DEFINITIONS.map((st) => params.summary.stageTotals[st.key]),
    params.summary.totalStock,
    params.summary.totalDailySupply,
    params.summary.totalRequiredShears,
    params.summary.totalRequiredPresses,
    params.summary.totalRequiredWelding,
    ...(withCutting
      ? [params.summary.totalCutDone, params.summary.totalCutRemaining]
      : []),
  ];

  cachedTotals.forEach((cachedVal, idx) => {
    const col = 5 + idx;
    const letter = getColumnLetter(col);
    const cell = totalsRow.getCell(col);
    cell.value =
      params.rows.length > 0
        ? { formula: `SUM(${letter}${firstDataRow}:${letter}${lastDataRow})`, result: cachedVal }
        : 0;
    cell.fill = solidFill(COLORS.totalsBg);
    cell.font = {
      name: FONT_NAME,
      size: bodyFontSize,
      bold: true,
      color: { argb: COLORS.darkNavy },
    };
    cell.alignment = { horizontal: 'center', vertical: 'middle', readingOrder: 'ltr' };
    cell.border = TOTALS_CELL_BORDER;
    cell.numFmt = NUMBER_FMT;
  });

  if (params.includeSignatures) {
    addSignaturesBlock(ws, totalsRowIdx + 1, colWidths.length, params.orientation, fitScale);
  }

  const footerLabel = params.meta.companyName?.trim() || params.meta.department || 'رصيد المصنع';
  configurePrintSetup(ws, {
    orientation: params.orientation,
    printTitlesEndRow: headerRowIdx,
    footerLabel,
    dateLabel: params.dateLabel,
  });

  return ws;
}

function buildCuttingWorksheet(
  wb: ExcelJS.Workbook,
  sheetName: string,
  params: {
    meta: FactorySheetMeta;
    logoId: number | null;
    rows: ComputedInventoryItem[];
    summary: SheetSummary;
    heading: string;
    sortLabel?: string;
    orientation: PageOrientation;
    includeHeader: boolean;
    includeSignatures: boolean;
    dateLabel: string;
  },
): ExcelJS.Worksheet {
  const ws = wb.addWorksheet(sheetName);
  const isLandscape = params.orientation === 'landscape';

  // 10 columns matching PDF cutting table verbatim
  const colWidths = isLandscape
    ? [5.5, 11, 35, 10, 15, 14, 16, 15, 14, 24]
    : [5.0, 9.5, 29, 8.8, 12.5, 11.5, 13.5, 12.5, 11.8, 17];
  ws.columns = colWidths.map((width) => ({ width }));
  const fitScale = computeFitScale(colWidths, params.orientation);
  const s = (pt: number) => toSheetSize(pt, fitScale);

  const { nextRow, headerHeightPt } = addHeaderBlock(ws, {
    colCount: colWidths.length,
    meta: params.meta,
    logoId: params.logoId,
    heading: params.heading,
    sortLabel: params.sortLabel,
    totalCount: params.rows.length,
    dateLabel: params.dateLabel,
    includeHeader: params.includeHeader,
    orientation: params.orientation,
    fitScale,
  });

  const headers = [
    { label: 'م', bg: COLORS.navy },
    { label: 'كود الصنف', bg: COLORS.navy },
    { label: 'اسم الصنف', bg: COLORS.navy },
    { label: 'الموديل', bg: COLORS.navy },
    { label: 'إجمالي المصنع', bg: COLORS.greenHdr },
    { label: 'متبقي توريد', bg: COLORS.amberHdr },
    { label: 'المطلوب من المقصات', bg: COLORS.darkNavy },
    { label: 'ماتم تقطيعه', bg: COLORS.blueHdr },
    { label: 'المتبقي', bg: COLORS.blueHdr },
    { label: 'ملاحظات', bg: COLORS.navy },
  ];

  const headerRowIdx = nextRow;
  const headerRow = ws.getRow(headerRowIdx);
  const theadHeightPt = s(isLandscape ? 30 : 32);
  headerRow.height = theadHeightPt;
  const hdrSize = s(isLandscape ? 8.4 : 7.5);
  const bodySize = s(isLandscape ? 9.2 : 8.2);

  headers.forEach((h, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = h.label;
    cell.fill = solidFill(h.bg);
    cell.font = {
      name: FONT_NAME,
      size: hdrSize,
      bold: true,
      color: { argb: COLORS.white },
    };
    cell.alignment = {
      horizontal: 'center',
      vertical: 'middle',
      wrapText: true,
      readingOrder: 'rtl',
    };
    cell.border = HEADER_CELL_BORDER;
  });

  const slices = paginateReportRows(
    params.rows,
    'cutting',
    params.includeHeader,
    params.includeSignatures,
    params.orientation,
  );

  const firstDataRow = headerRowIdx + 1;
  let currentRow = firstDataRow;
  const totalsHeightPt = s(isLandscape ? 23 : 24);
  const signaturesHeightPt = s(isLandscape ? 66 : 70);

  slices.forEach((slice, sliceIdx) => {
    const isLastSlice = sliceIdx === slices.length - 1;
    const rowHeightPt = computeExcelPageRowHeightPt({
      orientation: params.orientation,
      fitScale,
      rowCountInSlice: Math.max(1, slice.rows.length),
      headerRowsHeightPt: headerHeightPt,
      theadHeightPt,
      showTotals: slice.showTotals,
      totalsHeightPt,
      showSignatures: slice.showSignatures,
      signaturesHeightPt,
      minPrintedHeightPt: isLandscape ? 16 : 18,
      maxPrintedHeightPt: isLandscape ? 23 : 27,
    });

    slice.rows.forEach((item, idxInSlice) => {
      const r = currentRow;
      const row = ws.getRow(r);
      row.height = rowHeightPt;
      const baseBg = idxInSlice % 2 === 1 ? COLORS.zebraBg : COLORS.white;

      const setCell = (
        col: number,
        value: ExcelJS.CellValue,
        opts?: {
          bg?: string;
          color?: string;
          bold?: boolean;
          align?: 'center' | 'right';
          numFmt?: string;
        },
      ) => {
        const cell = row.getCell(col);
        cell.value = value;
        cell.fill = solidFill(opts?.bg ?? baseBg);
        cell.font = {
          name: FONT_NAME,
          size: bodySize,
          bold: opts?.bold ?? false,
          color: { argb: opts?.color ?? COLORS.black },
        };
        cell.alignment = {
          horizontal: opts?.align ?? 'center',
          vertical: 'middle',
          wrapText: opts?.align === 'right',
          readingOrder: opts?.align === 'right' ? 'rtl' : 'ltr',
        };
        cell.border = THIN_CELL_BORDER;
        if (opts?.numFmt) cell.numFmt = opts.numFmt;
      };

      setCell(1, item.order, { bold: true });
      setCell(2, item.code, { bold: true });
      setCell(3, item.name, { bold: true, align: 'right' });
      setCell(4, item.model, { bold: true });
      setCell(5, item.factoryTotal, { bg: COLORS.greenBg, bold: true, numFmt: NUMBER_FMT });
      setCell(6, item.dailySupply, { bg: COLORS.amberBg, bold: true, numFmt: NUMBER_FMT });
      setCell(
        7,
        { formula: `F${r}-E${r}`, result: item.requiredFromShears },
        {
          bg: item.requiredFromShears > 0 ? COLORS.redBg : COLORS.slateSoft,
          color: item.requiredFromShears > 0 ? COLORS.redText : COLORS.black,
          bold: true,
          numFmt: NUMBER_FMT,
        },
      );
      setCell(8, item.cutDone === 0 ? null : item.cutDone, { bold: true, numFmt: NUMBER_FMT });
      setCell(
        9,
        { formula: `G${r}-H${r}`, result: item.cutRemaining },
        {
          bg: item.cutRemaining > 0 ? COLORS.redBg : baseBg,
          color: item.cutRemaining > 0 ? COLORS.redText : COLORS.black,
          bold: true,
          numFmt: NUMBER_FMT,
        },
      );
      setCell(10, item.notes || '', { align: 'right' });

      currentRow += 1;
    });

    if (!isLastSlice && slice.rows.length > 0) {
      ws.getRow(currentRow - 1).addPageBreak();
    }
  });

  const lastDataRow = Math.max(firstDataRow, currentRow - 1);
  const totalsRowIdx = currentRow;
  const totalsRow = ws.getRow(totalsRowIdx);
  totalsRow.height = totalsHeightPt;
  ws.mergeCells(totalsRowIdx, 1, totalsRowIdx, 4);
  const totalLabelCell = totalsRow.getCell(1);
  totalLabelCell.value = `الإجمالي (${params.summary.itemCount} صنف)`;
  totalLabelCell.font = {
    name: FONT_NAME,
    size: bodySize,
    bold: true,
    color: { argb: COLORS.darkNavy },
  };
  totalLabelCell.alignment = {
    horizontal: 'right',
    vertical: 'middle',
    readingOrder: 'rtl',
    indent: 1,
  };
  for (let c = 1; c <= 4; c += 1) {
    totalsRow.getCell(c).fill = solidFill(COLORS.totalsBg);
    totalsRow.getCell(c).border = TOTALS_CELL_BORDER;
  }

  const cutTotals = [
    params.summary.totalStock,
    params.summary.totalDailySupply,
    params.summary.totalRequiredShears,
    params.summary.totalCutDone,
    params.summary.totalCutRemaining,
  ];
  cutTotals.forEach((cachedVal, idx) => {
    const col = 5 + idx;
    const letter = getColumnLetter(col);
    const cell = totalsRow.getCell(col);
    cell.value =
      params.rows.length > 0
        ? { formula: `SUM(${letter}${firstDataRow}:${letter}${lastDataRow})`, result: cachedVal }
        : 0;
    cell.fill = solidFill(COLORS.totalsBg);
    cell.font = {
      name: FONT_NAME,
      size: bodySize,
      bold: true,
      color: { argb: COLORS.darkNavy },
    };
    cell.alignment = { horizontal: 'center', vertical: 'middle', readingOrder: 'ltr' };
    cell.border = TOTALS_CELL_BORDER;
    cell.numFmt = NUMBER_FMT;
  });
  const notesTotalCell = totalsRow.getCell(10);
  notesTotalCell.fill = solidFill(COLORS.totalsBg);
  notesTotalCell.border = TOTALS_CELL_BORDER;

  if (params.includeSignatures) {
    addSignaturesBlock(ws, totalsRowIdx + 1, colWidths.length, params.orientation, fitScale);
  }

  const footerLabel = params.meta.companyName?.trim() || params.meta.department || 'رصيد المصنع';
  configurePrintSetup(ws, {
    orientation: params.orientation,
    printTitlesEndRow: headerRowIdx,
    footerLabel,
    dateLabel: params.dateLabel,
  });

  return ws;
}

function buildCountWorksheet(
  wb: ExcelJS.Workbook,
  sheetName: string,
  params: {
    meta: FactorySheetMeta;
    logoId: number | null;
    rows: ComputedInventoryItem[];
    heading: string;
    sortLabel?: string;
    blankCountSheet: boolean;
    orientation: PageOrientation;
    includeHeader: boolean;
    includeSignatures: boolean;
    dateLabel: string;
  },
): ExcelJS.Worksheet {
  const ws = wb.addWorksheet(sheetName);
  const isLandscape = params.orientation === 'landscape';

  // 13 columns matching PDF count sheet verbatim
  const colWidths = isLandscape
    ? [5.2, 10, 32, 9.5, 11.5, 11.5, 11.5, 11.5, 11.5, 11.5, 11.5, 11.5, 11.5]
    : [4.6, 8.6, 25.5, 8.0, 9.5, 9.5, 9.5, 9.5, 9.5, 9.5, 9.5, 9.5, 9.5];
  ws.columns = colWidths.map((width) => ({ width }));
  const fitScale = computeFitScale(colWidths, params.orientation);
  const s = (pt: number) => toSheetSize(pt, fitScale);

  const { nextRow, headerHeightPt } = addHeaderBlock(ws, {
    colCount: colWidths.length,
    meta: params.meta,
    logoId: params.logoId,
    heading: params.heading,
    sortLabel: params.sortLabel,
    totalCount: params.rows.length,
    dateLabel: params.dateLabel,
    includeHeader: params.includeHeader,
    orientation: params.orientation,
    fitScale,
  });

  const headers = [
    'م',
    'الكود',
    'اسم الصنف',
    'الموديل',
    ...STAGE_DEFINITIONS.map((st) => st.label),
  ];

  const headerRowIdx = nextRow;
  const headerRow = ws.getRow(headerRowIdx);
  const theadHeightPt = s(isLandscape ? 32 : 34);
  headerRow.height = theadHeightPt;
  const hdrSize = s(isLandscape ? 7.6 : 6.6);
  const bodySize = s(isLandscape ? 8.8 : 7.6);

  headers.forEach((label, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = label;
    cell.fill = solidFill(COLORS.navy);
    cell.font = {
      name: FONT_NAME,
      size: hdrSize,
      bold: true,
      color: { argb: COLORS.white },
    };
    cell.alignment = {
      horizontal: 'center',
      vertical: 'middle',
      wrapText: true,
      readingOrder: 'rtl',
    };
    cell.border = HEADER_CELL_BORDER;
  });

  const slices = paginateReportRows(
    params.rows,
    'count',
    params.includeHeader,
    params.includeSignatures,
    params.orientation,
  );

  let currentRow = headerRowIdx + 1;
  const signaturesHeightPt = s(isLandscape ? 66 : 70);

  slices.forEach((slice, sliceIdx) => {
    const isLastSlice = sliceIdx === slices.length - 1;
    const rowHeightPt = computeExcelPageRowHeightPt({
      orientation: params.orientation,
      fitScale,
      rowCountInSlice: Math.max(1, slice.rows.length),
      headerRowsHeightPt: headerHeightPt,
      theadHeightPt,
      showTotals: false,
      totalsHeightPt: 0,
      showSignatures: slice.showSignatures,
      signaturesHeightPt,
      minPrintedHeightPt: isLandscape ? 18 : 20,
      maxPrintedHeightPt: isLandscape ? 25 : 29,
    });

    slice.rows.forEach((item, idxInSlice) => {
      const row = ws.getRow(currentRow);
      row.height = rowHeightPt;
      const baseBg = idxInSlice % 2 === 1 ? COLORS.zebraBg : COLORS.white;

      const setCell = (
        col: number,
        value: ExcelJS.CellValue,
        opts?: { bold?: boolean; align?: 'center' | 'right'; numFmt?: string },
      ) => {
        const cell = row.getCell(col);
        cell.value = value;
        cell.fill = solidFill(baseBg);
        cell.font = {
          name: FONT_NAME,
          size: bodySize,
          bold: opts?.bold ?? false,
          color: { argb: COLORS.black },
        };
        cell.alignment = {
          horizontal: opts?.align ?? 'center',
          vertical: 'middle',
          wrapText: opts?.align === 'right',
          readingOrder: opts?.align === 'right' ? 'rtl' : 'ltr',
        };
        cell.border = THIN_CELL_BORDER;
        if (opts?.numFmt) cell.numFmt = opts.numFmt;
      };

      setCell(1, item.order, { bold: true });
      setCell(2, item.code, { bold: true });
      setCell(3, item.name, { bold: true, align: 'right' });
      setCell(4, item.model, { bold: true });

      STAGE_DEFINITIONS.forEach((st, sIdx) => {
        const val = item[st.countKey];
        const cellVal =
          params.blankCountSheet || val === null || val === undefined ? null : val;
        setCell(5 + sIdx, cellVal, { bold: true, numFmt: NUMBER_FMT });
      });

      currentRow += 1;
    });

    if (!isLastSlice && slice.rows.length > 0) {
      ws.getRow(currentRow - 1).addPageBreak();
    }
  });

  if (params.includeSignatures) {
    addSignaturesBlock(ws, currentRow, colWidths.length, params.orientation, fitScale);
  }

  const footerLabel = params.meta.companyName?.trim() || params.meta.department || 'رصيد المصنع';
  configurePrintSetup(ws, {
    orientation: params.orientation,
    printTitlesEndRow: headerRowIdx,
    footerLabel,
    dateLabel: params.dateLabel,
  });

  return ws;
}

function buildSummaryWorksheet(
  wb: ExcelJS.Workbook,
  sheetName: string,
  params: {
    meta: FactorySheetMeta;
    logoId: number | null;
    summary: SheetSummary;
    heading: string;
    totalCount: number;
    orientation: PageOrientation;
    includeHeader: boolean;
    includeSignatures: boolean;
    dateLabel: string;
  },
): ExcelJS.Worksheet {
  const ws = wb.addWorksheet(sheetName);
  const isLandscape = params.orientation === 'landscape';
  const colWidths = isLandscape
    ? [18, 15, 14, 15, 16, 15, 14, 14, 14]
    : [16, 13, 12, 13, 14, 13, 12, 12, 12];
  ws.columns = colWidths.map((width) => ({ width }));
  const fitScale = computeFitScale(colWidths, params.orientation);
  const s = (pt: number) => toSheetSize(pt, fitScale);

  const { nextRow } = addHeaderBlock(ws, {
    colCount: colWidths.length,
    meta: params.meta,
    logoId: params.logoId,
    heading: params.heading,
    totalCount: params.totalCount,
    dateLabel: params.dateLabel,
    includeHeader: params.includeHeader,
    orientation: params.orientation,
    fitScale,
  });

  let r = nextRow;
  const hdrSize = s(isLandscape ? 8.8 : 8.2);
  const bodySize = s(isLandscape ? 10 : 9.2);
  const sectionSize = s(isLandscape ? 11.5 : 10.8);

  // Section 1: KPI summary table
  const kpiHeaders = [
    'البيان',
    'إجمالي رصيد المصنع',
    'المنتج التام',
    'متبقي توريد اليوم',
    'المطلوب من المقصات',
    'ما تم تقطيعه',
    'أصناف بها عجز',
    'أصناف برصيد صفري',
  ];
  const kpiHdrRow = ws.getRow(r);
  kpiHdrRow.height = s(32);
  ws.mergeCells(r, 1, r, 2);
  kpiHeaders.forEach((lbl, idx) => {
    const col = idx === 0 ? 1 : idx + 2;
    const cell = kpiHdrRow.getCell(col);
    cell.value = lbl;
    cell.fill = solidFill(COLORS.navy);
    cell.font = { name: FONT_NAME, size: hdrSize, bold: true, color: { argb: COLORS.white } };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true, readingOrder: 'rtl' };
    cell.border = HEADER_CELL_BORDER;
    if (idx === 0) {
      kpiHdrRow.getCell(2).fill = solidFill(COLORS.navy);
      kpiHdrRow.getCell(2).border = HEADER_CELL_BORDER;
    }
  });
  r += 1;

  const kpiValRow = ws.getRow(r);
  kpiValRow.height = s(30);
  ws.mergeCells(r, 1, r, 2);
  const kpiValues: { val: ExcelJS.CellValue; bg?: string; fmt?: string }[] = [
    { val: `الإجمالي العام (${params.summary.itemCount} صنف)` },
    { val: params.summary.totalStock, bg: COLORS.greenBg, fmt: NUMBER_FMT },
    { val: params.summary.stageTotals.finished, fmt: NUMBER_FMT },
    { val: params.summary.totalDailySupply, bg: COLORS.amberBg, fmt: NUMBER_FMT },
    { val: params.summary.totalRequiredShears, bg: COLORS.slateSoft, fmt: NUMBER_FMT },
    { val: params.summary.totalCutDone, fmt: NUMBER_FMT },
    { val: params.summary.deficitItemCount, fmt: NUMBER_FMT },
    { val: params.summary.zeroStockCount, fmt: NUMBER_FMT },
  ];
  kpiValues.forEach((item, idx) => {
    const col = idx === 0 ? 1 : idx + 2;
    const cell = kpiValRow.getCell(col);
    cell.value = item.val;
    cell.fill = solidFill(item.bg ?? COLORS.white);
    cell.font = { name: FONT_NAME, size: bodySize, bold: true, color: { argb: COLORS.black } };
    cell.alignment = {
      horizontal: 'center',
      vertical: 'middle',
      readingOrder: idx === 0 ? 'rtl' : 'ltr',
    };
    cell.border = THIN_CELL_BORDER;
    if (item.fmt) cell.numFmt = item.fmt;
    if (idx === 0) {
      kpiValRow.getCell(2).fill = solidFill(item.bg ?? COLORS.white);
      kpiValRow.getCell(2).border = THIN_CELL_BORDER;
    }
  });
  r += 2;

  // Section 2: Stage distribution (9 columns exact fit)
  ws.mergeCells(r, 1, r, 9);
  const sec2Title = ws.getCell(r, 1);
  sec2Title.value = 'توزيع الرصيد حسب المراحل الإنتاجية';
  sec2Title.font = { name: FONT_NAME, size: sectionSize, bold: true, color: { argb: COLORS.darkNavy } };
  sec2Title.alignment = { horizontal: 'right', vertical: 'middle', readingOrder: 'rtl' };
  ws.getRow(r).height = s(22);
  r += 1;

  const stageHdrRow = ws.getRow(r);
  stageHdrRow.height = s(32);
  const stageValRow = ws.getRow(r + 1);
  stageValRow.height = s(28);
  STAGE_DEFINITIONS.forEach((st, idx) => {
    const hc = stageHdrRow.getCell(idx + 1);
    hc.value = st.label;
    hc.fill = solidFill(COLORS.navy);
    hc.font = { name: FONT_NAME, size: hdrSize, bold: true, color: { argb: COLORS.white } };
    hc.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true, readingOrder: 'rtl' };
    hc.border = HEADER_CELL_BORDER;

    const vc = stageValRow.getCell(idx + 1);
    vc.value = params.summary.stageTotals[st.key];
    vc.fill = solidFill(COLORS.white);
    vc.font = { name: FONT_NAME, size: bodySize, bold: true, color: { argb: COLORS.black } };
    vc.alignment = { horizontal: 'center', vertical: 'middle', readingOrder: 'ltr' };
    vc.border = THIN_CELL_BORDER;
    vc.numFmt = NUMBER_FMT;
  });
  r += 3;

  // Section 3: Model breakdown
  ws.mergeCells(r, 1, r, 9);
  const sec3Title = ws.getCell(r, 1);
  sec3Title.value = 'ملخص حسب الموديل';
  sec3Title.font = { name: FONT_NAME, size: sectionSize, bold: true, color: { argb: COLORS.darkNavy } };
  sec3Title.alignment = { horizontal: 'right', vertical: 'middle', readingOrder: 'rtl' };
  ws.getRow(r).height = s(22);
  r += 1;

  const modelHeaders = [
    'الموديل',
    'عدد الأصناف',
    'المكابس',
    'اللحام',
    'المنتج التام',
    'إجمالي الرصيد',
    'أصناف بها عجز',
  ];
  const modelHdrRow = ws.getRow(r);
  modelHdrRow.height = s(28);
  ws.mergeCells(r, 1, r, 2);
  ws.mergeCells(r, 8, r, 9);
  const modelCols = [1, 3, 4, 5, 6, 7, 8];
  modelHeaders.forEach((lbl, idx) => {
    const col = modelCols[idx];
    const cell = modelHdrRow.getCell(col);
    cell.value = lbl;
    cell.fill = solidFill(COLORS.navy);
    cell.font = { name: FONT_NAME, size: hdrSize, bold: true, color: { argb: COLORS.white } };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true, readingOrder: 'rtl' };
    cell.border = HEADER_CELL_BORDER;
    if (idx === 0) {
      modelHdrRow.getCell(2).fill = solidFill(COLORS.navy);
      modelHdrRow.getCell(2).border = HEADER_CELL_BORDER;
    }
    if (idx === modelHeaders.length - 1) {
      modelHdrRow.getCell(9).fill = solidFill(COLORS.navy);
      modelHdrRow.getCell(9).border = HEADER_CELL_BORDER;
    }
  });
  r += 1;

  params.summary.modelStats.forEach((m, idx) => {
    const row = ws.getRow(r);
    row.height = s(26);
    ws.mergeCells(r, 1, r, 2);
    ws.mergeCells(r, 8, r, 9);
    const bg = idx % 2 === 1 ? COLORS.zebraBg : COLORS.white;
    const vals: { val: ExcelJS.CellValue; bg?: string; fmt?: string }[] = [
      { val: m.model },
      { val: m.itemCount, fmt: NUMBER_FMT },
      { val: m.presses, fmt: NUMBER_FMT },
      { val: m.welding, fmt: NUMBER_FMT },
      { val: m.finished, fmt: NUMBER_FMT },
      { val: m.totalStock, bg: COLORS.greenBg, fmt: NUMBER_FMT },
      { val: m.deficitCount, fmt: NUMBER_FMT },
    ];
    vals.forEach((item, vIdx) => {
      const col = modelCols[vIdx];
      const cell = row.getCell(col);
      cell.value = item.val;
      cell.fill = solidFill(item.bg ?? bg);
      cell.font = { name: FONT_NAME, size: bodySize, bold: true, color: { argb: COLORS.black } };
      cell.alignment = { horizontal: 'center', vertical: 'middle', readingOrder: 'ltr' };
      cell.border = THIN_CELL_BORDER;
      if (item.fmt) cell.numFmt = item.fmt;
      if (vIdx === 0) {
        row.getCell(2).fill = solidFill(item.bg ?? bg);
        row.getCell(2).border = THIN_CELL_BORDER;
      }
      if (vIdx === vals.length - 1) {
        row.getCell(9).fill = solidFill(item.bg ?? bg);
        row.getCell(9).border = THIN_CELL_BORDER;
      }
    });
    r += 1;
  });

  if (params.includeSignatures) {
    addSignaturesBlock(ws, r, colWidths.length, params.orientation, fitScale);
  }

  const footerLabel = params.meta.companyName?.trim() || params.meta.department || 'رصيد المصنع';
  configurePrintSetup(ws, {
    orientation: params.orientation,
    printTitlesEndRow: Math.max(1, nextRow - 1),
    footerLabel,
    dateLabel: params.dateLabel,
    fitToHeight: 1,
  });

  return ws;
}

/**
 * Pure workbook builder so print setup, formulas, colors, borders, headers,
 * pagination breaks, and signatures can be verified directly in unit tests.
 */
export async function buildStyledExcelWorkbook(
  params: StyledExcelExportParams,
): Promise<ExcelJS.Workbook> {
  const orientation: PageOrientation = params.orientation ?? 'portrait';
  const mode: PrintSheetMode = params.mode ?? 'balance';
  const includeHeader = params.includeHeader ?? true;
  const includeSignatures = params.includeSignatures ?? true;
  const blankCountSheet = params.blankCountSheet ?? false;
  const dateLabel = params.dateLabel ?? new Date().toLocaleDateString('ar-EG');
  const summary = computeSummary(params.rows);

  const wb = new ExcelJS.Workbook();
  const effectiveTitle = buildReportHeading(params.meta, mode, params.customTitle);
  wb.title = effectiveTitle;
  wb.company = params.meta.companyName?.trim() || '';
  wb.creator = params.meta.companyName?.trim() || params.meta.department?.trim() || '';
  wb.created = new Date();

  const parsedLogo = parseExcelImageDataUrl(params.companyLogo);
  let logoId: number | null = null;
  if (parsedLogo) {
    try {
      logoId = wb.addImage({
        base64: parsedLogo.base64,
        extension: parsedLogo.extension,
      });
    } catch {
      logoId = null;
    }
  }

  const builders: Record<'balance' | 'cutting' | 'count' | 'summary', () => ExcelJS.Worksheet> = {
    balance: () =>
      buildBalanceWorksheet(wb, 'رصيد المصنع', {
        meta: params.meta,
        logoId,
        rows: params.rows,
        summary,
        heading:
          mode === 'balance' || mode === 'balance_with_cutting'
            ? effectiveTitle
            : buildReportHeading(params.meta, 'balance'),
        sortLabel: params.sortLabel,
        withCutting: mode === 'balance_with_cutting',
        orientation,
        includeHeader,
        includeSignatures,
        dateLabel,
      }),
    cutting: () =>
      buildCuttingWorksheet(wb, 'متابعة التقطيع', {
        meta: params.meta,
        logoId,
        rows: params.rows,
        summary,
        heading:
          mode === 'cutting'
            ? effectiveTitle
            : buildReportHeading(params.meta, 'cutting'),
        sortLabel: params.sortLabel,
        orientation,
        includeHeader,
        includeSignatures,
        dateLabel,
      }),
    count: () =>
      buildCountWorksheet(wb, 'نموذج الجرد', {
        meta: params.meta,
        logoId,
        rows: params.rows,
        heading:
          mode === 'count'
            ? effectiveTitle
            : buildReportHeading(params.meta, 'count'),
        sortLabel: params.sortLabel,
        blankCountSheet,
        orientation,
        includeHeader,
        includeSignatures,
        dateLabel,
      }),
    summary: () =>
      buildSummaryWorksheet(wb, 'الملخص', {
        meta: params.meta,
        logoId,
        summary,
        heading:
          mode === 'summary'
            ? effectiveTitle
            : buildReportHeading(params.meta, 'summary'),
        totalCount: params.rows.length,
        orientation,
        includeHeader,
        includeSignatures,
        dateLabel,
      }),
  };

  // Place the requested report tab FIRST so opening/printing immediately matches the selected report
  const order: ('balance' | 'cutting' | 'count' | 'summary')[] =
    mode === 'cutting'
      ? ['cutting', 'balance', 'count', 'summary']
      : mode === 'count'
        ? ['count', 'balance', 'cutting', 'summary']
        : mode === 'summary'
          ? ['summary', 'balance', 'cutting', 'count']
          : ['balance', 'cutting', 'count', 'summary'];

  order.forEach((key) => builders[key]());

  return wb;
}

/**
 * Exports a fully print-styled RTL Excel workbook (.xlsx) matching the PDF layout
 * across A4 portrait or landscape, with company branding, colors, borders, live formulas,
 * totals, signatures, page breaks, and page-number footers.
 */
export async function exportWorkbookToExcel(
  params: StyledExcelExportParams,
): Promise<void> {
  const compatibleLogo = await ensureExcelCompatibleLogo(params.companyLogo);
  const wb = await buildStyledExcelWorkbook({
    ...params,
    companyLogo: compatibleLogo,
  });

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const effectiveTitle = buildReportHeading(
    params.meta,
    params.mode ?? 'balance',
    params.customTitle,
  );
  const filename = buildSafeExportFilename(effectiveTitle, 'xlsx');

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
