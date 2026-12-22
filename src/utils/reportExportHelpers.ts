import {
  STAGE_DEFINITIONS,
  type ComputedInventoryItem,
  type FactorySheetMeta,
  type PageOrientation,
  type PrintSheetMode,
  type SheetSummary,
} from '../types/inventory';
import { formatNumber } from './calculations';
import { isSafeLogoDataUrl } from './branding';

export const A4_PORTRAIT_WIDTH_PX = 794;
export const A4_PORTRAIT_HEIGHT_PX = 1122;
export const A4_LANDSCAPE_WIDTH_PX = 1122;
export const A4_LANDSCAPE_HEIGHT_PX = 794;

export function getPageDimensionsPx(orientation: PageOrientation): {
  width: number;
  height: number;
} {
  return orientation === 'landscape'
    ? { width: A4_LANDSCAPE_WIDTH_PX, height: A4_LANDSCAPE_HEIGHT_PX }
    : { width: A4_PORTRAIT_WIDTH_PX, height: A4_PORTRAIT_HEIGHT_PX };
}

const MODE_TITLES: Record<PrintSheetMode, string> = {
  balance: 'شيت رصيد المصنع',
  balance_with_cutting: 'شيت رصيد المصنع ومتابعة التقطيع',
  cutting: 'شيت متابعة التقطيع (المقصات)',
  count: 'نموذج جرد المصنع الميداني',
  summary: 'تقرير ملخص رصيد المصنع والموديلات',
};

export interface ReportExportParams {
  meta: FactorySheetMeta;
  companyLogo?: string | null;
  customTitle?: string;
  sortLabel?: string;
  rows: ComputedInventoryItem[];
  summary: SheetSummary;
  mode: PrintSheetMode;
  orientation?: PageOrientation;
  includeHeader: boolean;
  includeSignatures: boolean;
  blankCountSheet: boolean;
  dateLabel: string;
}

export function escapeHtml(value: string | number | null | undefined): string {
  const str = String(value ?? '');
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildSafeExportFilename(
  title: string,
  extension: 'pdf' | 'html' | 'xlsx',
  dateIso: string = new Date().toISOString().slice(0, 10),
): string {
  const cleaned = title
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
  const base = cleaned || 'factory-report';
  return `${base}-${dateIso}.${extension}`;
}

export function buildReportHeading(
  meta: FactorySheetMeta,
  mode: PrintSheetMode,
  customTitle?: string,
): string {
  const modeTitle = MODE_TITLES[mode];
  if (customTitle?.trim()) return customTitle.trim();
  if (
    meta.title.trim() === modeTitle ||
    (mode === 'balance' && meta.title.includes('رصيد المصنع'))
  ) {
    return meta.title;
  }
  if (mode === 'balance_with_cutting' && meta.title.includes('رصيد المصنع')) {
    return `${meta.title} ومتابعة التقطيع`;
  }
  return `${meta.title} — ${modeTitle}`;
}

export interface PaginatedSlice {
  rows: ComputedInventoryItem[];
  showTotals: boolean;
  showSignatures: boolean;
}

/**
 * Deterministically splits rows into balanced full A4 portrait or landscape pages
 * so table headers repeat, text stays large and legible, and every page fills A4 height cleanly.
 */
export function paginateReportRows(
  rows: ComputedInventoryItem[],
  mode: PrintSheetMode,
  includeHeader: boolean,
  includeSignatures: boolean,
  orientation: PageOrientation = 'portrait',
): PaginatedSlice[] {
  if (mode === 'summary') {
    return [{ rows, showTotals: false, showSignatures: includeSignatures }];
  }

  if (rows.length === 0) {
    return [{ rows: [], showTotals: mode !== 'count', showSignatures: includeSignatures }];
  }

  const isLandscape = orientation === 'landscape';

  const baseCapacity = isLandscape
    ? includeHeader
      ? 21
      : 24
    : includeHeader
      ? 28
      : 31;

  const finalPageReserve = isLandscape
    ? (mode !== 'count' ? 1 : 0) + (includeSignatures ? 4 : 0)
    : (mode !== 'count' ? 2 : 0) + (includeSignatures ? 4 : 0);
  const finalCapacity = Math.max(isLandscape ? 8 : 10, baseCapacity - finalPageReserve);

  const slices: PaginatedSlice[] = [];
  let cursor = 0;

  while (cursor < rows.length) {
    const remaining = rows.length - cursor;
    if (remaining <= baseCapacity) {
      if (remaining <= finalCapacity) {
        slices.push({
          rows: rows.slice(cursor),
          showTotals: mode !== 'count',
          showSignatures: includeSignatures,
        });
        cursor = rows.length;
      } else {
        const take = Math.max(1, remaining - Math.min(4, Math.max(1, finalPageReserve)));
        slices.push({
          rows: rows.slice(cursor, cursor + take),
          showTotals: false,
          showSignatures: false,
        });
        cursor += take;
      }
    } else {
      slices.push({
        rows: rows.slice(cursor, cursor + baseCapacity),
        showTotals: false,
        showSignatures: false,
      });
      cursor += baseCapacity;
    }
  }

  const last = slices[slices.length - 1];
  if (last) {
    last.showTotals = mode !== 'count';
    last.showSignatures = includeSignatures;
  }

  return slices;
}

function computeTargetRowHeightPx(
  params: ReportExportParams,
  slice: PaginatedSlice,
  compactRepeat: boolean,
  isLandscape: boolean,
): number {
  const count = Math.max(1, slice.rows.length);
  const innerHeight = isLandscape ? 772 : 1100;
  const headerReserve = params.includeHeader
    ? compactRepeat
      ? isLandscape
        ? 76
        : 74
      : params.meta.notes
        ? isLandscape
          ? 96
          : 92
        : isLandscape
          ? 80
          : 78
    : 0;
  const footerReserve = 26;
  const signaturesReserve = slice.showSignatures ? (isLandscape ? 98 : 108) : 0;
  const theadReserve =
    params.mode === 'cutting'
      ? isLandscape
        ? 44
        : 46
      : isLandscape
        ? 48
        : 52;
  const totalsReserve = slice.showTotals ? (isLandscape ? 32 : 34) : 0;
  const safetyBuffer = 16;

  const availableBodyPx = Math.max(
    180,
    innerHeight -
      headerReserve -
      footerReserve -
      signaturesReserve -
      theadReserve -
      totalsReserve -
      safetyBuffer,
  );
  const rawRowHeight = Math.floor(availableBodyPx / count);
  const minHeight = isLandscape ? 22 : 24;
  const maxHeight =
    params.mode === 'count'
      ? isLandscape
        ? 34
        : 38
      : isLandscape
        ? count >= 12
          ? 31
          : 28
        : count >= 16
          ? 36
          : 31;

  return Math.max(minHeight, Math.min(maxHeight, rawRowHeight));
}

// Keep single quotes inside FONT_STACK/MONO_STACK so SVG foreignObject serialization stays valid
const FONT_STACK =
  "'IBM Plex Sans Arabic', 'Noto Sans Arabic', 'Segoe UI', Tahoma, Arial, sans-serif";
const MONO_STACK = "'IBM Plex Mono', 'Courier New', ui-monospace, monospace";

const CELL_BASE =
  'border:1px solid #1E293B;padding:3px 2px;vertical-align:middle;line-height:1.25;';
const HEADER_CELL_BASE =
  'border:1px solid #0F172A;background:#172B4D;color:#FFFFFF;font-weight:700;padding:4px 2px;vertical-align:middle;line-height:1.22;text-align:center;';

function renderHeaderHtml(
  params: ReportExportParams,
  totalCount: number,
  compactRepeat: boolean,
  isLandscape: boolean,
): string {
  if (!params.includeHeader) return '';
  const companyName = params.meta.companyName?.trim() ?? '';
  const safeLogo =
    params.companyLogo && isSafeLogoDataUrl(params.companyLogo)
      ? params.companyLogo
      : null;
  const heading = buildReportHeading(params.meta, params.mode, params.customTitle);
  const subParts = [
    params.meta.department,
    params.meta.subtitle,
    params.sortLabel && params.mode !== 'summary'
      ? `الترتيب: ${params.sortLabel}`
      : '',
  ].filter(Boolean);

  const logoMaxH = isLandscape ? '50px' : '46px';
  const logoMaxW = isLandscape ? '124px' : '112px';
  const companySize = isLandscape ? '13.5px' : '12.5px';
  const titleSize = isLandscape ? '18.5px' : '16.5px';
  const subSize = isLandscape ? '11px' : '9.5px';
  const subNoWrap = isLandscape ? 'white-space:nowrap;' : '';
  const metaSize = isLandscape ? '11px' : '10px';

  return `
    <div style="margin-bottom:${compactRepeat ? '8px' : '10px'};padding-bottom:7px;border-bottom:2.5px solid #0F172A;">
      <table style="width:100%;border-collapse:collapse;border:0;">
        <tr>
          <td style="border:0;padding:0 0 0 8px;vertical-align:middle;text-align:right;width:78%;">
            <table style="width:100%;border-collapse:collapse;border:0;">
              <tr>
                ${
                  safeLogo
                    ? `<td style="border:0;padding:0 0 0 12px;vertical-align:middle;width:1%;white-space:nowrap;"><img src="${escapeHtml(safeLogo)}" alt="${escapeHtml(companyName || 'شعار الشركة')}" style="max-height:${logoMaxH};max-width:${logoMaxW};width:auto;height:auto;display:block;object-fit:contain;" /></td>`
                    : ''
                }
                <td style="border:0;padding:0;vertical-align:middle;text-align:right;">
                  ${
                    companyName
                      ? `<div style="font-size:${companySize};font-weight:700;color:#172B4D;line-height:1.3;margin-bottom:1px;white-space:nowrap;">${escapeHtml(companyName)}</div>`
                      : ''
                  }
                  <div style="font-size:${titleSize};font-weight:700;color:#0F172A;line-height:1.3;white-space:nowrap;">${escapeHtml(heading)}</div>
                  <div style="font-size:${subSize};font-weight:500;color:#334155;line-height:1.4;margin-top:2px;${subNoWrap}">${escapeHtml(subParts.join(' · '))}</div>
                  ${
                    !compactRepeat && params.meta.notes
                      ? `<div style="font-size:9px;color:#475569;line-height:1.35;margin-top:2px;">ملاحظات: ${escapeHtml(params.meta.notes)}</div>`
                      : ''
                  }
                </td>
              </tr>
            </table>
          </td>
          <td style="border:0;padding:0;vertical-align:middle;text-align:left;width:22%;white-space:nowrap;">
            <table style="margin-right:auto;border-collapse:collapse;border:0;font-size:${metaSize};color:#334155;">
              <tr>
                <td style="border:0;padding:2px 0;text-align:left;white-space:nowrap;line-height:1.4;">
                  التاريخ: <strong style="font-family:${MONO_STACK};color:#0F172A;font-size:${metaSize};">${escapeHtml(params.dateLabel)}</strong>
                </td>
              </tr>
              <tr>
                <td style="border:0;padding:2px 0;text-align:left;white-space:nowrap;line-height:1.4;">
                  عدد الأصناف: <strong style="font-family:${MONO_STACK};color:#0F172A;font-size:${metaSize};">${totalCount}</strong>
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    </div>
  `;
}

function renderSignaturesHtml(isLandscape: boolean): string {
  const sigMarginTop = isLandscape ? '18px' : '22px';
  const spaceBottom = isLandscape ? '30px' : '34px';
  return `
    <table style="width:100%;border-collapse:collapse;border:0;margin-top:${sigMarginTop};font-size:${isLandscape ? '12px' : '11.5px'};color:#0F172A;text-align:center;break-inside:avoid;page-break-inside:avoid;">
      <tr>
        <td style="border:0;padding:0 18px;width:33.33%;vertical-align:top;">
          <div style="font-weight:700;margin-bottom:${spaceBottom};line-height:1.4;">مسؤول الجرد / أمين المخزن</div>
          <div style="border-top:1.5px solid #334155;padding-top:6px;font-weight:600;">التوقيع</div>
        </td>
        <td style="border:0;padding:0 18px;width:33.33%;vertical-align:top;">
          <div style="font-weight:700;margin-bottom:${spaceBottom};line-height:1.4;">مدير الإنتاج والتخطيط</div>
          <div style="border-top:1.5px solid #334155;padding-top:6px;font-weight:600;">التوقيع</div>
        </td>
        <td style="border:0;padding:0 18px;width:33.33%;vertical-align:top;">
          <div style="font-weight:700;margin-bottom:${spaceBottom};line-height:1.4;">يعتمد / المدير العام</div>
          <div style="border-top:1.5px solid #334155;padding-top:6px;font-weight:600;">التوقيع</div>
        </td>
      </tr>
    </table>
  `;
}

function renderBalanceTableHtml(
  rows: ComputedInventoryItem[],
  summary: SheetSummary,
  withCutting: boolean,
  showTotals: boolean,
  isLandscape: boolean,
  rowHeightPx?: number,
): string {
  const fontSize = isLandscape
    ? withCutting
      ? '10px'
      : '10.8px'
    : withCutting
      ? '7.6px'
      : '8.2px';
  const nameSize = isLandscape
    ? withCutting
      ? '10.2px'
      : '11px'
    : withCutting
      ? '7.8px'
      : '8.4px';
  const hdrSize = isLandscape
    ? withCutting
      ? '9px'
      : '9.6px'
    : withCutting
      ? '6.9px'
      : '7.4px';

  // Exact column widths summing to 774px (portrait) and 1094px (landscape)
  const orderWidth = isLandscape ? (withCutting ? '24px' : '26px') : withCutting ? '19px' : '20px';
  const codeWidth = isLandscape
    ? withCutting
      ? '44px'
      : '48px'
    : withCutting
      ? '34px'
      : '36px';
  const nameWidth = isLandscape
    ? withCutting
      ? '152px'
      : '176px'
    : withCutting
      ? '102px'
      : '114px';
  const modelWidth = isLandscape
    ? withCutting
      ? '40px'
      : '44px'
    : withCutting
      ? '30px'
      : '32px';
  const stageWidth = isLandscape
    ? withCutting
      ? '48px'
      : '54px'
    : withCutting
      ? '32px'
      : '37px';
  const calcWidth = isLandscape
    ? withCutting
      ? '58px'
      : '64px'
    : withCutting
      ? '43px'
      : '47px';
  const supplyWidth = isLandscape
    ? withCutting
      ? '56px'
      : '60px'
    : withCutting
      ? '42px'
      : '46px';
  const reqShearsWidth = isLandscape ? (withCutting ? '58px' : '64px') : withCutting ? '44px' : '49px';
  const reqPressWidth = isLandscape ? (withCutting ? '58px' : '64px') : withCutting ? '44px' : '49px';
  const weldWidth = isLandscape
    ? withCutting
      ? '56px'
      : '62px'
    : withCutting
      ? '42px'
      : '48px';
  const cutWidth = isLandscape ? '58px' : '43px';

  const hdrPad = isLandscape ? '6px 2px' : '5px 1.5px';
  const cellPad = isLandscape ? '4px 2.5px' : '3px 1.5px';
  const hdrStyle = `${HEADER_CELL_BASE}font-size:${hdrSize};padding:${hdrPad};word-wrap:break-word;`;
  const cellStyle = `${CELL_BASE}padding:${cellPad};`;

  const stageHeaders = STAGE_DEFINITIONS.map(
    (s) => `<th style="${hdrStyle}width:${stageWidth};">${escapeHtml(s.label)}</th>`,
  ).join('');

  const cutHeaders = withCutting
    ? `<th style="${hdrStyle}background:#2E75B6;width:${cutWidth};">ماتم تقطيعه</th><th style="${hdrStyle}background:#2E75B6;width:${cutWidth};">المتبقي</th>`
    : '';

  const bodyRows = rows
    .map((row, idx) => {
      const zebra = idx % 2 === 1 ? 'background:#F8FAFC;' : 'background:#FFFFFF;';
      const heightCss = rowHeightPx ? `height:${rowHeightPx}px;` : '';
      const stageCells = STAGE_DEFINITIONS.map(
        (s) =>
          `<td style="${cellStyle}font-family:${MONO_STACK};font-weight:600;text-align:center;direction:ltr;">${escapeHtml(formatNumber(row[s.key]))}</td>`,
      ).join('');
      const cutCells = withCutting
        ? `<td style="${cellStyle}font-family:${MONO_STACK};font-weight:600;text-align:center;direction:ltr;">${row.cutDone === 0 ? '' : escapeHtml(formatNumber(row.cutDone))}</td>` +
          `<td style="${cellStyle}font-family:${MONO_STACK};font-weight:700;text-align:center;direction:ltr;${row.cutRemaining > 0 ? 'background:#FEE2E2;color:#991B1B;' : ''}">${escapeHtml(formatNumber(row.cutRemaining))}</td>`
        : '';

      return `
        <tr style="${zebra}${heightCss}">
          <td style="${cellStyle}font-family:${MONO_STACK};font-weight:600;text-align:center;">${row.order}</td>
          <td style="${cellStyle}font-family:${MONO_STACK};font-weight:700;text-align:center;direction:ltr;">${escapeHtml(row.code)}</td>
          <td style="${cellStyle}font-size:${nameSize};text-align:right;font-weight:600;padding-right:4px;white-space:normal;word-wrap:break-word;line-height:1.25;">${escapeHtml(row.name)}</td>
          <td style="${cellStyle}font-family:${MONO_STACK};font-weight:600;text-align:center;">${escapeHtml(row.model)}</td>
          ${stageCells}
          <td style="${cellStyle}font-family:${MONO_STACK};background:#E8F5E9;font-weight:700;text-align:center;direction:ltr;">${escapeHtml(formatNumber(row.factoryTotal))}</td>
          <td style="${cellStyle}font-family:${MONO_STACK};background:#FEF3C7;font-weight:600;text-align:center;direction:ltr;">${escapeHtml(formatNumber(row.dailySupply))}</td>
          <td style="${cellStyle}font-family:${MONO_STACK};font-weight:700;text-align:center;direction:ltr;${row.requiredFromShears > 0 ? 'background:#FEE2E2;color:#991B1B;' : 'background:#EEF2F6;'}">${escapeHtml(formatNumber(row.requiredFromShears))}</td>
          <td style="${cellStyle}font-family:${MONO_STACK};font-weight:600;text-align:center;direction:ltr;${row.requiredFromPresses > 0 ? 'background:#FEE2E2;color:#991B1B;font-weight:700;' : ''}">${escapeHtml(formatNumber(row.requiredFromPresses))}</td>
          <td style="${cellStyle}font-family:${MONO_STACK};font-weight:600;text-align:center;direction:ltr;${row.requiredFromWelding > 0 ? 'background:#FEE2E2;color:#991B1B;font-weight:700;' : ''}">${escapeHtml(formatNumber(row.requiredFromWelding))}</td>
          ${cutCells}
        </tr>
      `;
    })
    .join('');

  const totalsRow = showTotals
    ? `
      <tfoot>
        <tr style="background:#E2E8F0;font-weight:700;height:${isLandscape ? '32px' : '34px'};">
          <td colspan="4" style="${cellStyle}border-top:2px solid #0F172A;text-align:right;padding-right:6px;font-size:${nameSize};">الإجمالي (${summary.itemCount} صنف)</td>
          ${STAGE_DEFINITIONS.map(
            (s) =>
              `<td style="${cellStyle}border-top:2px solid #0F172A;font-family:${MONO_STACK};text-align:center;direction:ltr;">${escapeHtml(formatNumber(summary.stageTotals[s.key]))}</td>`,
          ).join('')}
          <td style="${cellStyle}border-top:2px solid #0F172A;font-family:${MONO_STACK};text-align:center;direction:ltr;">${escapeHtml(formatNumber(summary.totalStock))}</td>
          <td style="${cellStyle}border-top:2px solid #0F172A;font-family:${MONO_STACK};text-align:center;direction:ltr;">${escapeHtml(formatNumber(summary.totalDailySupply))}</td>
          <td style="${cellStyle}border-top:2px solid #0F172A;font-family:${MONO_STACK};text-align:center;direction:ltr;">${escapeHtml(formatNumber(summary.totalRequiredShears))}</td>
          <td style="${cellStyle}border-top:2px solid #0F172A;font-family:${MONO_STACK};text-align:center;direction:ltr;">${escapeHtml(formatNumber(summary.totalRequiredPresses))}</td>
          <td style="${cellStyle}border-top:2px solid #0F172A;font-family:${MONO_STACK};text-align:center;direction:ltr;">${escapeHtml(formatNumber(summary.totalRequiredWelding))}</td>
          ${
            withCutting
              ? `<td style="${cellStyle}border-top:2px solid #0F172A;font-family:${MONO_STACK};text-align:center;direction:ltr;">${escapeHtml(formatNumber(summary.totalCutDone))}</td><td style="${cellStyle}border-top:2px solid #0F172A;font-family:${MONO_STACK};text-align:center;direction:ltr;">${escapeHtml(formatNumber(summary.totalCutRemaining))}</td>`
              : ''
          }
        </tr>
      </tfoot>
    `
    : '';

  return `
    <table style="width:100%;border-collapse:collapse;table-layout:fixed;font-size:${fontSize};color:#000000;text-align:center;">
      <thead>
        <tr style="height:${isLandscape ? '44px' : '48px'};">
          <th style="${hdrStyle}width:${orderWidth};">م</th>
          <th style="${hdrStyle}width:${codeWidth};">الكود</th>
          <th style="${hdrStyle}width:${nameWidth};">اسم الصنف</th>
          <th style="${hdrStyle}width:${modelWidth};">الموديل</th>
          ${stageHeaders}
          <th style="${hdrStyle}background:#14532D;width:${calcWidth};">إجمالي المصنع</th>
          <th style="${hdrStyle}background:#92400E;width:${supplyWidth};">متبقي توريد</th>
          <th style="${hdrStyle}background:#0F172A;width:${reqShearsWidth};">مطلوب مقصات</th>
          <th style="${hdrStyle}width:${reqPressWidth};">مطلوب مكابس</th>
          <th style="${hdrStyle}width:${weldWidth};">مطلوب لحام</th>
          ${cutHeaders}
        </tr>
      </thead>
      <tbody>${bodyRows}</tbody>
      ${totalsRow}
    </table>
  `;
}

function renderCuttingTableHtml(
  rows: ComputedInventoryItem[],
  summary: SheetSummary,
  showTotals: boolean,
  isLandscape: boolean,
  rowHeightPx?: number,
): string {
  const fontSize = isLandscape ? '12px' : '10.5px';
  const hdrSize = isLandscape ? '10.8px' : '9.5px';
  const cellPad = isLandscape ? '5px 4px' : '4px 3px';
  const cStyle = `${CELL_BASE}padding:${cellPad};`;
  const hStyle = `${HEADER_CELL_BASE}font-size:${hdrSize};padding:${isLandscape ? '6px 3px' : '5.5px 2.5px'};`;

  const bodyRows = rows
    .map((row, idx) => {
      const zebra = idx % 2 === 1 ? 'background:#F8FAFC;' : 'background:#FFFFFF;';
      return `
        <tr style="${zebra}${rowHeightPx ? `height:${rowHeightPx}px;` : ''}">
          <td style="${cStyle}font-family:${MONO_STACK};font-weight:600;text-align:center;">${row.order}</td>
          <td style="${cStyle}font-family:${MONO_STACK};font-weight:700;text-align:center;direction:ltr;">${escapeHtml(row.code)}</td>
          <td style="${cStyle}text-align:right;font-weight:600;padding-right:6px;white-space:normal;">${escapeHtml(row.name)}</td>
          <td style="${cStyle}font-family:${MONO_STACK};font-weight:600;text-align:center;">${escapeHtml(row.model)}</td>
          <td style="${cStyle}font-family:${MONO_STACK};background:#E8F5E9;font-weight:700;text-align:center;direction:ltr;">${escapeHtml(formatNumber(row.factoryTotal))}</td>
          <td style="${cStyle}font-family:${MONO_STACK};background:#FEF3C7;font-weight:600;text-align:center;direction:ltr;">${escapeHtml(formatNumber(row.dailySupply))}</td>
          <td style="${cStyle}font-family:${MONO_STACK};font-weight:700;text-align:center;direction:ltr;${row.requiredFromShears > 0 ? 'background:#FEE2E2;color:#991B1B;' : 'background:#EEF2F6;'}">${escapeHtml(formatNumber(row.requiredFromShears))}</td>
          <td style="${cStyle}font-family:${MONO_STACK};font-weight:600;text-align:center;direction:ltr;">${row.cutDone === 0 ? '' : escapeHtml(formatNumber(row.cutDone))}</td>
          <td style="${cStyle}font-family:${MONO_STACK};font-weight:700;text-align:center;direction:ltr;${row.cutRemaining > 0 ? 'background:#FEE2E2;color:#991B1B;' : ''}">${escapeHtml(formatNumber(row.cutRemaining))}</td>
          <td style="${cStyle}text-align:right;padding-right:6px;white-space:normal;">${escapeHtml(row.notes)}</td>
        </tr>
      `;
    })
    .join('');

  const totalsRow = showTotals
    ? `
      <tfoot>
        <tr style="background:#E2E8F0;font-weight:700;height:${isLandscape ? '32px' : '34px'};">
          <td colspan="4" style="${cStyle}border-top:2px solid #0F172A;text-align:right;padding-right:6px;">الإجمالي (${summary.itemCount} صنف)</td>
          <td style="${cStyle}border-top:2px solid #0F172A;font-family:${MONO_STACK};text-align:center;direction:ltr;">${escapeHtml(formatNumber(summary.totalStock))}</td>
          <td style="${cStyle}border-top:2px solid #0F172A;font-family:${MONO_STACK};text-align:center;direction:ltr;">${escapeHtml(formatNumber(summary.totalDailySupply))}</td>
          <td style="${cStyle}border-top:2px solid #0F172A;font-family:${MONO_STACK};text-align:center;direction:ltr;">${escapeHtml(formatNumber(summary.totalRequiredShears))}</td>
          <td style="${cStyle}border-top:2px solid #0F172A;font-family:${MONO_STACK};text-align:center;direction:ltr;">${escapeHtml(formatNumber(summary.totalCutDone))}</td>
          <td style="${cStyle}border-top:2px solid #0F172A;font-family:${MONO_STACK};text-align:center;direction:ltr;">${escapeHtml(formatNumber(summary.totalCutRemaining))}</td>
          <td style="${cStyle}border-top:2px solid #0F172A;"></td>
        </tr>
      </tfoot>
    `
    : '';

  return `
    <table style="width:100%;border-collapse:collapse;table-layout:fixed;font-size:${fontSize};color:#000000;text-align:center;">
      <thead>
        <tr style="height:${isLandscape ? '42px' : '44px'};">
          <th style="${hStyle}width:${isLandscape ? '32px' : '28px'};">م</th>
          <th style="${hStyle}width:${isLandscape ? '62px' : '52px'};">كود الصنف</th>
          <th style="${hStyle}width:${isLandscape ? '220px' : '166px'};">اسم الصنف</th>
          <th style="${hStyle}width:${isLandscape ? '56px' : '48px'};">الموديل</th>
          <th style="${hStyle}background:#14532D;width:${isLandscape ? '96px' : '74px'};">إجمالي المصنع</th>
          <th style="${hStyle}background:#92400E;width:${isLandscape ? '90px' : '68px'};">متبقي توريد</th>
          <th style="${hStyle}background:#0F172A;width:${isLandscape ? '100px' : '78px'};">المطلوب من المقصات</th>
          <th style="${hStyle}background:#2E75B6;width:${isLandscape ? '96px' : '74px'};">ماتم تقطيعه</th>
          <th style="${hStyle}background:#2E75B6;width:${isLandscape ? '90px' : '70px'};">المتبقي</th>
          <th style="${hStyle}">ملاحظات</th>
        </tr>
      </thead>
      <tbody>${bodyRows}</tbody>
      ${totalsRow}
    </table>
  `;
}

function renderCountTableHtml(
  rows: ComputedInventoryItem[],
  blankCountSheet: boolean,
  isLandscape: boolean,
  rowHeightPx?: number,
): string {
  // Exact widths: 774px (portrait) and 1094px (landscape)
  const stageW = isLandscape ? '84px' : '58px';
  const hdrSize = isLandscape ? '10px' : '8.4px';
  const bodySize = isLandscape ? '11.5px' : '9.8px';
  const rowHeight = rowHeightPx ?? (isLandscape ? 30 : 32);
  const stageHeaders = STAGE_DEFINITIONS.map(
    (s) =>
      `<th style="${HEADER_CELL_BASE}font-size:${isLandscape ? '9.5px' : '8px'};width:${stageW};padding:${isLandscape ? '6px 2px' : '5px 1.5px'};">${escapeHtml(s.label)}</th>`,
  ).join('');

  const bodyRows = rows
    .map((row, idx) => {
      const zebra = idx % 2 === 1 ? 'background:#F8FAFC;' : 'background:#FFFFFF;';
      return `
        <tr style="${zebra}height:${rowHeight}px;">
          <td style="${CELL_BASE}font-family:${MONO_STACK};font-weight:600;text-align:center;">${row.order}</td>
          <td style="${CELL_BASE}font-family:${MONO_STACK};font-weight:700;text-align:center;direction:ltr;">${escapeHtml(row.code)}</td>
          <td style="${CELL_BASE}text-align:right;font-weight:600;padding-right:5px;white-space:normal;word-wrap:break-word;line-height:1.25;">${escapeHtml(row.name)}</td>
          <td style="${CELL_BASE}font-family:${MONO_STACK};font-weight:600;text-align:center;">${escapeHtml(row.model)}</td>
          ${STAGE_DEFINITIONS.map((s) => {
            const val = row[s.countKey];
            const txt =
              blankCountSheet || val === null || val === undefined
                ? ''
                : formatNumber(val);
            return `<td style="${CELL_BASE}font-family:${MONO_STACK};font-weight:600;text-align:center;">${escapeHtml(txt)}</td>`;
          }).join('')}
        </tr>
      `;
    })
    .join('');

  return `
    <table style="width:100%;border-collapse:collapse;table-layout:fixed;font-size:${bodySize};color:#000000;text-align:center;">
      <thead>
        <tr style="height:${isLandscape ? '44px' : '46px'};">
          <th style="${HEADER_CELL_BASE}font-size:${hdrSize};width:${isLandscape ? '30px' : '24px'};">م</th>
          <th style="${HEADER_CELL_BASE}font-size:${hdrSize};width:${isLandscape ? '58px' : '44px'};">الكود</th>
          <th style="${HEADER_CELL_BASE}font-size:${hdrSize};width:${isLandscape ? '198px' : '142px'};">اسم الصنف</th>
          <th style="${HEADER_CELL_BASE}font-size:${hdrSize};width:${isLandscape ? '52px' : '42px'};">الموديل</th>
          ${stageHeaders}
        </tr>
      </thead>
      <tbody>${bodyRows}</tbody>
    </table>
  `;
}

function renderSummaryTablesHtml(summary: SheetSummary, isLandscape: boolean): string {
  const bodySize = isLandscape ? '13.5px' : '12.5px';
  const hdrSize = isLandscape ? '12px' : '10.8px';
  const cellPad = isLandscape ? '14px 8px' : '12px 6px';
  const sectionSize = isLandscape ? '16px' : '15px';
  const sectionGap = isLandscape ? '22px' : '28px';

  return `
    <div style="display:block;">
      <table style="width:100%;border-collapse:collapse;font-size:${bodySize};color:#000000;text-align:center;margin-bottom:${sectionGap};">
        <thead>
          <tr>
            <th style="${HEADER_CELL_BASE}font-size:${hdrSize};padding:10px 6px;">البيان</th>
            <th style="${HEADER_CELL_BASE}font-size:${hdrSize};padding:10px 6px;">إجمالي رصيد المصنع</th>
            <th style="${HEADER_CELL_BASE}font-size:${hdrSize};padding:10px 6px;">المنتج التام</th>
            <th style="${HEADER_CELL_BASE}font-size:${hdrSize};padding:10px 6px;">متبقي توريد اليوم</th>
            <th style="${HEADER_CELL_BASE}font-size:${hdrSize};padding:10px 6px;">المطلوب من المقصات</th>
            <th style="${HEADER_CELL_BASE}font-size:${hdrSize};padding:10px 6px;">ما تم تقطيعه</th>
            <th style="${HEADER_CELL_BASE}font-size:${hdrSize};padding:10px 6px;">أصناف بها عجز</th>
            <th style="${HEADER_CELL_BASE}font-size:${hdrSize};padding:10px 6px;">أصناف برصيد صفري</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td style="${CELL_BASE}font-weight:700;padding:${cellPad};">الإجمالي العام (${summary.itemCount} صنف)</td>
            <td style="${CELL_BASE}font-family:${MONO_STACK};background:#E8F5E9;font-weight:700;padding:${cellPad};direction:ltr;">${escapeHtml(formatNumber(summary.totalStock))}</td>
            <td style="${CELL_BASE}font-family:${MONO_STACK};font-weight:600;padding:${cellPad};direction:ltr;">${escapeHtml(formatNumber(summary.stageTotals.finished))}</td>
            <td style="${CELL_BASE}font-family:${MONO_STACK};background:#FEF3C7;font-weight:600;padding:${cellPad};direction:ltr;">${escapeHtml(formatNumber(summary.totalDailySupply))}</td>
            <td style="${CELL_BASE}font-family:${MONO_STACK};background:#EEF2F6;font-weight:700;padding:${cellPad};direction:ltr;">${escapeHtml(formatNumber(summary.totalRequiredShears))}</td>
            <td style="${CELL_BASE}font-family:${MONO_STACK};font-weight:600;padding:${cellPad};direction:ltr;">${escapeHtml(formatNumber(summary.totalCutDone))}</td>
            <td style="${CELL_BASE}font-family:${MONO_STACK};font-weight:700;padding:${cellPad};">${summary.deficitItemCount}</td>
            <td style="${CELL_BASE}font-family:${MONO_STACK};font-weight:700;padding:${cellPad};">${summary.zeroStockCount}</td>
          </tr>
        </tbody>
      </table>

      <div style="margin-bottom:${sectionGap};">
        <div style="font-size:${sectionSize};font-weight:700;color:#0F172A;margin-bottom:8px;">توزيع الرصيد حسب المراحل الإنتاجية</div>
        <table style="width:100%;border-collapse:collapse;font-size:${bodySize};color:#000000;text-align:center;">
          <thead>
            <tr>
              ${STAGE_DEFINITIONS.map(
                (s) =>
                  `<th style="${HEADER_CELL_BASE}font-size:${hdrSize};padding:10px 4px;">${escapeHtml(s.label)}</th>`,
              ).join('')}
            </tr>
          </thead>
          <tbody>
            <tr>
              ${STAGE_DEFINITIONS.map(
                (s) =>
                  `<td style="${CELL_BASE}font-family:${MONO_STACK};font-weight:700;padding:${cellPad};direction:ltr;">${escapeHtml(formatNumber(summary.stageTotals[s.key]))}</td>`,
              ).join('')}
            </tr>
          </tbody>
        </table>
      </div>

      <div>
        <div style="font-size:${sectionSize};font-weight:700;color:#0F172A;margin-bottom:8px;">ملخص حسب الموديل</div>
        <table style="width:100%;border-collapse:collapse;font-size:${bodySize};color:#000000;text-align:center;">
          <thead>
            <tr>
              <th style="${HEADER_CELL_BASE}font-size:${hdrSize};padding:10px 6px;">الموديل</th>
              <th style="${HEADER_CELL_BASE}font-size:${hdrSize};padding:10px 6px;">عدد الأصناف</th>
              <th style="${HEADER_CELL_BASE}font-size:${hdrSize};padding:10px 6px;">المكابس</th>
              <th style="${HEADER_CELL_BASE}font-size:${hdrSize};padding:10px 6px;">اللحام</th>
              <th style="${HEADER_CELL_BASE}font-size:${hdrSize};padding:10px 6px;">المنتج التام</th>
              <th style="${HEADER_CELL_BASE}font-size:${hdrSize};padding:10px 6px;">إجمالي الرصيد</th>
              <th style="${HEADER_CELL_BASE}font-size:${hdrSize};padding:10px 6px;">أصناف بها عجز</th>
            </tr>
          </thead>
          <tbody>
            ${summary.modelStats
              .map(
                (m) => `
                <tr>
                  <td style="${CELL_BASE}font-family:${MONO_STACK};font-weight:700;padding:${cellPad};">${escapeHtml(m.model)}</td>
                  <td style="${CELL_BASE}font-family:${MONO_STACK};font-weight:600;padding:${cellPad};">${m.itemCount}</td>
                  <td style="${CELL_BASE}font-family:${MONO_STACK};font-weight:600;padding:${cellPad};direction:ltr;">${escapeHtml(formatNumber(m.presses))}</td>
                  <td style="${CELL_BASE}font-family:${MONO_STACK};font-weight:600;padding:${cellPad};direction:ltr;">${escapeHtml(formatNumber(m.welding))}</td>
                  <td style="${CELL_BASE}font-family:${MONO_STACK};font-weight:600;padding:${cellPad};direction:ltr;">${escapeHtml(formatNumber(m.finished))}</td>
                  <td style="${CELL_BASE}font-family:${MONO_STACK};background:#E8F5E9;font-weight:700;padding:${cellPad};direction:ltr;">${escapeHtml(formatNumber(m.totalStock))}</td>
                  <td style="${CELL_BASE}font-family:${MONO_STACK};font-weight:700;padding:${cellPad};">${m.deficitCount}</td>
                </tr>
              `,
              )
              .join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

export function renderReportPageInnerHtml(
  params: ReportExportParams,
  slice: PaginatedSlice,
  pageIndex: number,
  totalPages: number,
): string {
  const orientation: PageOrientation = params.orientation ?? 'portrait';
  const isLandscape = orientation === 'landscape';
  const { width, height } = getPageDimensionsPx(orientation);
  const pagePadding = isLandscape ? '12px 14px 10px 14px' : '12px 10px 10px 10px';
  const rowHeightPx =
    params.mode === 'summary'
      ? undefined
      : computeTargetRowHeightPx(params, slice, pageIndex > 0, isLandscape);

  const tableHtml =
    params.mode === 'summary'
      ? renderSummaryTablesHtml(params.summary, isLandscape)
      : params.mode === 'cutting'
        ? renderCuttingTableHtml(
            slice.rows,
            params.summary,
            slice.showTotals,
            isLandscape,
            rowHeightPx,
          )
        : params.mode === 'count'
          ? renderCountTableHtml(
              slice.rows,
              params.blankCountSheet,
              isLandscape,
              rowHeightPx,
            )
          : renderBalanceTableHtml(
              slice.rows,
              params.summary,
              params.mode === 'balance_with_cutting',
              slice.showTotals,
              isLandscape,
              rowHeightPx,
            );

  const footerLabel = params.meta.companyName?.trim() || params.meta.department || 'رصيد المصنع';

  return `
    <div dir="rtl" style="width:${width}px;height:${height}px;box-sizing:border-box;background:#FFFFFF;color:#0F172A;font-family:${FONT_STACK};padding:${pagePadding};overflow:hidden;">
      <table style="width:100%;height:100%;border-collapse:collapse;border:0;table-layout:fixed;">
        <tr>
          <td style="border:0;padding:0;vertical-align:top;height:100%;">
            ${renderHeaderHtml(params, params.rows.length, pageIndex > 0, isLandscape)}
            ${tableHtml}
            ${slice.showSignatures ? renderSignaturesHtml(isLandscape) : ''}
          </td>
        </tr>
        <tr>
          <td style="border:0;border-top:1px solid #CBD5E1;padding:6px 0 0 0;vertical-align:bottom;height:24px;">
            <table style="width:100%;border-collapse:collapse;border:0;font-size:10px;font-weight:500;color:#334155;">
              <tr>
                <td style="border:0;padding:0;text-align:right;white-space:nowrap;">${escapeHtml(footerLabel)} · ${escapeHtml(params.dateLabel)}</td>
                <td style="border:0;padding:0;text-align:left;white-space:nowrap;font-family:${MONO_STACK};font-weight:700;direction:ltr;">${pageIndex + 1} / ${totalPages}</td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    </div>
  `;
}

/**
 * Generates a self-contained, ready-to-print A4 (portrait or landscape) HTML report file
 * with embedded styles, Arabic RTL direction, company logo, large clear typography, and repeated headers.
 */
export function buildStandalonePrintableHtml(params: ReportExportParams): string {
  const orientation: PageOrientation = params.orientation ?? 'portrait';
  const isLandscape = orientation === 'landscape';
  const { width } = getPageDimensionsPx(orientation);
  const orientationLabel = isLandscape ? 'A4 أفقي' : 'A4 رأسي';
  const pageMargin = isLandscape ? '5mm 4.5mm 6mm 4.5mm' : '4.5mm 3.5mm 5.5mm 3.5mm';
  const paperPadding = isLandscape ? '14px' : '12px';
  const heading = buildReportHeading(params.meta, params.mode, params.customTitle);
  const htmlRowHeight = params.mode === 'summary' ? undefined : isLandscape ? 28 : 30;
  const fullTable =
    params.mode === 'summary'
      ? renderSummaryTablesHtml(params.summary, isLandscape)
      : params.mode === 'cutting'
        ? renderCuttingTableHtml(params.rows, params.summary, true, isLandscape, htmlRowHeight)
        : params.mode === 'count'
          ? renderCountTableHtml(params.rows, params.blankCountSheet, isLandscape, htmlRowHeight)
          : renderBalanceTableHtml(
              params.rows,
              params.summary,
              params.mode === 'balance_with_cutting',
              true,
              isLandscape,
              htmlRowHeight,
            );

  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(heading)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600;700&family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&display=swap" rel="stylesheet" />
  <style>
    @page { size: A4 ${orientation}; margin: ${pageMargin}; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    body { margin: 0; padding: 14px; background: #F1F5F9; color: #0F172A; font-family: ${FONT_STACK}; direction: rtl; }
    .sheet-paper { max-width: ${width}px; margin: 0 auto; background: #FFFFFF; padding: ${paperPadding}; border: 1px solid #CBD5E1; box-shadow: 0 2px 8px rgba(15,23,42,0.06); }
    .toolbar { max-width: ${width}px; margin: 0 auto 12px auto; display: flex; align-items: center; justify-content: space-between; gap: 12px; }
    .print-btn { background: #172B4D; color: #FFFFFF; border: 0; border-radius: 6px; padding: 8px 18px; font-family: ${FONT_STACK}; font-size: 13px; font-weight: 600; cursor: pointer; }
    .print-btn:hover { background: #1E3A66; }
    table thead { display: table-header-group; }
    table tfoot { display: table-row-group; }
    table tr { break-inside: avoid; page-break-inside: avoid; }
    @media print {
      body { padding: 0; background: #FFFFFF; }
      .toolbar { display: none !important; }
      .sheet-paper { max-width: none; border: 0; box-shadow: none; padding: 0; }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <div style="font-size:13px;color:#334155;">نسخة جاهزة للطباعة (${orientationLabel}) — <strong>${escapeHtml(heading)}</strong></div>
    <button type="button" class="print-btn" onclick="window.print()">طباعة الآن / حفظ PDF</button>
  </div>
  <main class="sheet-paper">
    ${renderHeaderHtml(params, params.rows.length, false, isLandscape)}
    ${fullTable}
    ${params.includeSignatures ? renderSignaturesHtml(isLandscape) : ''}
  </main>
</body>
</html>`;
}
