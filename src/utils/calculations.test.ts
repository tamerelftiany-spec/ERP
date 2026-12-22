import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeAllRows,
  computeRow,
  computeSummary,
  filterRows,
  sanitizeQuantity,
  validateItemInput,
} from './calculations';
import { createSeedItems } from '../data/seedItems';
import {
  isSafeLogoDataUrl,
  sanitizeCompanyName,
  validateLogoFileMeta,
} from './branding';
import {
  REPORT_PRESETS,
  sortRows,
  toggleSortConfig,
} from './sorting';
import {
  clearSyncedIds,
  formatSavedTime,
  getAutoSaveMessage,
  hasItemChanged,
  hasMetaChanged,
  queuePendingId,
} from './autosave';
import {
  buildReportHeading,
  buildSafeExportFilename,
  buildStandalonePrintableHtml,
  escapeHtml,
  paginateReportRows,
} from './reportExportHelpers';
import { buildStyledExcelWorkbook } from './exportExcel';

test('seed dataset contains all 78 exact rows from PDF', () => {
  const items = createSeedItems();
  assert.equal(items.length, 78);
  assert.equal(items[0].code, 'NH1');
  assert.equal(items[items.length - 1].code, 'NH84');
});

test('formulas match PDF values verbatim across key rows', () => {
  const rows = computeAllRows(createSeedItems());
  const byCode = new Map(rows.map((r) => [r.code, r]));

  // Row 1: NH1
  const nh1 = byCode.get('NH1')!;
  assert.equal(nh1.factoryTotal, 810);
  assert.equal(nh1.requiredFromShears, -810);
  assert.equal(nh1.requiredFromPresses, -810);
  assert.equal(nh1.requiredFromWelding, -810);
  assert.equal(nh1.cutRemaining, -810);

  // Row 6: NH6 (has pressRear1 = 500, finished = 200)
  const nh6 = byCode.get('NH6')!;
  assert.equal(nh6.factoryTotal, 700);
  assert.equal(nh6.requiredFromShears, -700);
  assert.equal(nh6.requiredFromPresses, -700);
  assert.equal(nh6.requiredFromWelding, -200);

  // Row 14: NH14
  const nh14 = byCode.get('NH14')!;
  assert.equal(nh14.factoryTotal, 11165);
  assert.equal(nh14.requiredFromShears, -11165);
  assert.equal(nh14.requiredFromWelding, -1190);

  // Row 40: NH40 (pressRear1 = 884 only -> reqWelding = 0)
  const nh40 = byCode.get('NH40')!;
  assert.equal(nh40.factoryTotal, 884);
  assert.equal(nh40.requiredFromWelding, 0);

  // Row 44: NH44
  const nh44 = byCode.get('NH44')!;
  assert.equal(nh44.factoryTotal, 3750);
  assert.equal(nh44.requiredFromWelding, -2250);

  // Row 52: NH57 (has both pressRear1=1505 and pressMain=324)
  const nh57 = byCode.get('NH57')!;
  assert.equal(nh57.factoryTotal, 2283);
  assert.equal(nh57.requiredFromShears, -2283);
  assert.equal(nh57.requiredFromPresses, -2283);
  assert.equal(nh57.requiredFromWelding, -454);

  // Row 78: NH83
  const nh83 = byCode.get('NH83')!;
  assert.equal(nh83.factoryTotal, 5071);
  assert.equal(nh83.requiredFromWelding, -2950);

  // Row 79: NH84
  const nh84 = byCode.get('NH84')!;
  assert.equal(nh84.factoryTotal, 450);
  assert.equal(nh84.requiredFromShears, -450);
  assert.equal(nh84.cutRemaining, -450);
});

test('editing dailySupply, shears, and cutDone updates all derived columns accurately', () => {
  const base = createSeedItems()[0];
  const updated = computeRow({
    ...base,
    shears: 100,
    dailySupply: 1200,
    cutDone: 150,
  });
  // total = 100 + 750 + 60 = 910
  assert.equal(updated.factoryTotal, 910);
  // reqShears = 1200 - 910 = 290
  assert.equal(updated.requiredFromShears, 290);
  // reqPresses = 290 + 100 = 390
  assert.equal(updated.requiredFromPresses, 390);
  // reqWelding = 390 + 0 = 390
  assert.equal(updated.requiredFromWelding, 390);
  // cutRemaining = 290 - 150 = 140
  assert.equal(updated.cutRemaining, 140);
});

test('sanitizeQuantity handles Arabic-Indic digits, commas, and invalid inputs', () => {
  assert.equal(sanitizeQuantity('١٬٢٥٠'), 1250);
  assert.equal(sanitizeQuantity('١٢٥٠'), 1250);
  assert.equal(sanitizeQuantity('1,500'), 1500);
  assert.equal(sanitizeQuantity(''), 0);
  assert.equal(sanitizeQuantity('abc'), 0);
  assert.equal(sanitizeQuantity('-40'), -40);
});

test('filterRows and computeSummary behave consistently', () => {
  const rows = computeAllRows(createSeedItems());
  const vl01 = filterRows(rows, { search: '', model: 'VL01', status: 'all' });
  assert.equal(vl01.length, 25);

  const brakeItems = filterRows(rows, { search: 'فرامل', model: 'all', status: 'all' });
  assert.equal(brakeItems.length, 8);

  const zeroItems = filterRows(rows, { search: '', model: 'all', status: 'zero' });
  assert.equal(zeroItems.length, 1);
  assert.equal(zeroItems[0].code, 'NH39');

  const summary = computeSummary(rows);
  assert.equal(summary.itemCount, 78);
  assert.equal(summary.zeroStockCount, 1);
  assert.equal(summary.modelStats.length, 2);
});

test('validateItemInput blocks missing or oversized values', () => {
  assert.equal(validateItemInput({ code: '', name: 'Test', model: 'RT95' }).ok, false);
  assert.equal(validateItemInput({ code: 'NH99', name: '', model: 'RT95' }).ok, false);
  assert.equal(validateItemInput({ code: 'NH99', name: 'حامل جديد', model: 'RT95' }).ok, true);
  assert.equal(validateItemInput({ code: 'A'.repeat(33), name: 'Test', model: 'RT95' }).ok, false);
});

test('company branding helpers validate logos and sanitize company names', () => {
  assert.equal(validateLogoFileMeta({ type: 'image/png', size: 1024 }).ok, true);
  assert.equal(validateLogoFileMeta({ type: 'image/svg+xml', size: 2048 }).ok, true);
  assert.equal(validateLogoFileMeta({ type: 'image/svg+xml', size: 70 * 1024 }).ok, false);
  assert.equal(validateLogoFileMeta({ type: 'application/pdf', size: 1024 }).ok, false);
  assert.equal(validateLogoFileMeta({ type: 'image/png', size: 0 }).ok, false);
  assert.equal(validateLogoFileMeta({ type: 'image/png', size: 6 * 1024 * 1024 }).ok, false);

  assert.equal(
    sanitizeCompanyName('   مصنع   النصر للصناعات  '),
    'مصنع النصر للصناعات',
  );
  assert.equal(sanitizeCompanyName('ش'.repeat(150)).length, 100);
  assert.equal(sanitizeCompanyName(null), '');

  assert.equal(
    isSafeLogoDataUrl('data:image/png;base64,iVBORw0KGgo='),
    true,
  );
  assert.equal(isSafeLogoDataUrl('javascript:alert(1)'), false);
  assert.equal(isSafeLogoDataUrl('https://evil.example/logo.png'), false);
});

test('sortRows handles numeric, natural code, Arabic name, and stable tie-breaking', () => {
  const rows = computeAllRows(createSeedItems());

  // Highest factoryTotal first (NH14 = 11,165)
  const byStockDesc = sortRows(rows, { key: 'factoryTotal', direction: 'desc' });
  assert.equal(byStockDesc[0].code, 'NH14');
  assert.equal(byStockDesc[0].factoryTotal, 11165);
  assert.equal(byStockDesc[byStockDesc.length - 1].code, 'NH39');
  assert.equal(byStockDesc[byStockDesc.length - 1].factoryTotal, 0);

  // Natural code sort puts NH2 before NH10
  const byCodeAsc = sortRows(rows, { key: 'code', direction: 'asc' });
  const nh2Idx = byCodeAsc.findIndex((r) => r.code === 'NH2');
  const nh10Idx = byCodeAsc.findIndex((r) => r.code === 'NH10');
  assert.ok(nh2Idx < nh10Idx);

  // Highest finished goods first (NH17 = 2,000)
  const byFinishedDesc = sortRows(rows, { key: 'finished', direction: 'desc' });
  assert.equal(byFinishedDesc[0].code, 'NH17');
  assert.equal(byFinishedDesc[0].finished, 2000);

  // toggleSortConfig defaults numeric columns to desc and flips on repeat click
  const first = toggleSortConfig({ key: 'order', direction: 'asc' }, 'factoryTotal');
  assert.deepEqual(first, { key: 'factoryTotal', direction: 'desc' });
  const second = toggleSortConfig(first, 'factoryTotal');
  assert.deepEqual(second, { key: 'factoryTotal', direction: 'asc' });
  const textSort = toggleSortConfig(second, 'code');
  assert.deepEqual(textSort, { key: 'code', direction: 'asc' });

  // REPORT_PRESETS all exist and contain unique IDs
  const ids = new Set(REPORT_PRESETS.map((p) => p.id));
  assert.equal(ids.size, REPORT_PRESETS.length);
  assert.ok(REPORT_PRESETS.length >= 6);
});

test('autosave helpers detect real changes, manage pending queue, and format status', () => {
  const baseItem = createSeedItems()[0];
  assert.equal(hasItemChanged(baseItem, { ...baseItem }), false);
  assert.equal(hasItemChanged(baseItem, { ...baseItem, shears: baseItem.shears + 1 }), true);
  assert.equal(hasItemChanged(baseItem, { ...baseItem, notes: 'تعديل' }), true);
  assert.equal(hasItemChanged(baseItem, { ...baseItem, countFinished: 10 }), true);

  const metaA = {
    id: 'default',
    companyName: 'مصنع الأمل',
    title: 'رصيد المصنع',
    subtitle: 'وردية أ',
    department: 'الإنتاج',
    notes: '',
    updatedAtIso: '2026-01-01T10:00:00.000Z',
  };
  assert.equal(
    hasMetaChanged(metaA, { ...metaA, updatedAtIso: '2026-01-02T10:00:00.000Z' }),
    false,
  );
  assert.equal(
    hasMetaChanged(metaA, { ...metaA, companyName: 'مصنع النور' }),
    true,
  );

  let pending = new Set<string>();
  pending = queuePendingId(pending, 'NH1');
  pending = queuePendingId(pending, 'NH2');
  pending = queuePendingId(pending, 'NH1');
  assert.equal(pending.size, 2);
  pending = clearSyncedIds(pending, ['NH1']);
  assert.equal(pending.has('NH1'), false);
  assert.equal(pending.has('NH2'), true);

  assert.equal(getAutoSaveMessage('saving'), 'جارٍ الحفظ التلقائي...');
  assert.equal(getAutoSaveMessage('saved_cloud'), 'حُفظ تلقائياً');
  assert.equal(getAutoSaveMessage('saved_local'), 'حُفظ تلقائياً على الجهاز');
  assert.equal(getAutoSaveMessage('cloud_error'), 'حُفظ محلياً — تعذرت المزامنة');
  assert.match(formatSavedTime('2026-12-21T14:05:00.000Z'), /^\d{2}:\d{2}$/);
  assert.equal(formatSavedTime(null), '');
});

test('report export helpers paginate all rows safely, escape HTML, and build printable output', () => {
  const rows = computeAllRows(createSeedItems());
  assert.equal(rows.length, 78);

  const balancePortraitPages = paginateReportRows(rows, 'balance', true, true, 'portrait');
  assert.equal(balancePortraitPages.length, 3);
  const flattened = balancePortraitPages.flatMap((p) => p.rows);
  assert.equal(flattened.length, 78);
  assert.equal(flattened[0].code, 'NH1');
  assert.equal(flattened[77].code, 'NH84');
  assert.equal(balancePortraitPages[0].showSignatures, false);
  assert.equal(balancePortraitPages[balancePortraitPages.length - 1].showSignatures, true);
  assert.equal(balancePortraitPages[balancePortraitPages.length - 1].showTotals, true);

  const balanceLandscapePages = paginateReportRows(rows, 'balance', true, true, 'landscape');
  assert.equal(balanceLandscapePages.length, 4);
  assert.equal(balanceLandscapePages.flatMap((p) => p.rows).length, 78);
  assert.equal(balanceLandscapePages[balanceLandscapePages.length - 1].showSignatures, true);

  const countPages = paginateReportRows(rows, 'count', true, true, 'portrait');
  assert.equal(countPages.flatMap((p) => p.rows).length, 78);
  assert.equal(countPages[countPages.length - 1].showTotals, false);

  const summaryPages = paginateReportRows(rows, 'summary', true, true);
  assert.equal(summaryPages.length, 1);

  assert.equal(
    buildSafeExportFilename('تقرير: أرصدة / المصنع', 'pdf', '2026-12-22'),
    'تقرير- أرصدة - المصنع-2026-12-22.pdf',
  );
  assert.equal(
    escapeHtml('<script>alert("x")</script>'),
    '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;',
  );

  const meta = {
    id: 'default',
    companyName: 'شركة <الاختبار>',
    title: 'شيت رصيد المصنع',
    subtitle: 'وردية أ',
    department: 'الإنتاج',
    notes: '',
    updatedAtIso: '2026-12-22T00:00:00.000Z',
  };
  assert.equal(buildReportHeading(meta, 'balance', 'تقرير مخصّص'), 'تقرير مخصّص');

  const portraitHtml = buildStandalonePrintableHtml({
    meta,
    companyLogo: 'data:image/png;base64,iVBORw0KGgo=',
    customTitle: 'تقرير جاهز للطباعة',
    sortLabel: 'المنتج التام (تنازلي)',
    rows: rows.slice(0, 5),
    summary: computeSummary(rows.slice(0, 5)),
    mode: 'balance',
    orientation: 'portrait',
    includeHeader: true,
    includeSignatures: true,
    blankCountSheet: false,
    dateLabel: '22/12/2026',
  });
  assert.ok(portraitHtml.includes('dir="rtl"'));
  assert.ok(portraitHtml.includes('size: A4 portrait'));
  assert.ok(portraitHtml.includes('max-width: 794px'));
  assert.ok(portraitHtml.includes('A4 رأسي'));
  assert.ok(portraitHtml.includes('شركة &lt;الاختبار&gt;'));
  assert.ok(!portraitHtml.includes('شركة <الاختبار>'));
  assert.ok(portraitHtml.includes('تقرير جاهز للطباعة'));
  assert.ok(portraitHtml.includes('data:image/png;base64,iVBORw0KGgo='));
  assert.ok(portraitHtml.includes('مسؤول الجرد / أمين المخزن'));
  assert.ok(!portraitHtml.includes('font-family:"'));

  const landscapeHtml = buildStandalonePrintableHtml({
    meta,
    companyLogo: 'data:image/png;base64,iVBORw0KGgo=',
    customTitle: 'تقرير أفقي للطباعة',
    rows: rows.slice(0, 5),
    summary: computeSummary(rows.slice(0, 5)),
    mode: 'balance',
    orientation: 'landscape',
    includeHeader: true,
    includeSignatures: true,
    blankCountSheet: false,
    dateLabel: '22/12/2026',
  });
  assert.ok(landscapeHtml.includes('size: A4 landscape'));
  assert.ok(landscapeHtml.includes('max-width: 1122px'));
  assert.ok(landscapeHtml.includes('A4 أفقي'));
  assert.ok(!landscapeHtml.includes('font-family:"'));
});

test('styled Excel workbook matches PDF print setup, colors, borders, formulas, and pagination', async () => {
  const rows = computeAllRows(createSeedItems());
  const meta = {
    id: 'default',
    companyName: 'شركة النصر & المتحدة',
    title: 'رصيد المصنع',
    subtitle: 'وردية أ',
    department: 'الإنتاج',
    notes: 'ملاحظة اختبار',
    updatedAtIso: '2026-12-22T00:00:00.000Z',
  };

  // 1) Portrait balance workbook with all 78 rows
  const wbPortrait = await buildStyledExcelWorkbook({
    meta,
    companyLogo:
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=',
    rows,
    mode: 'balance',
    orientation: 'portrait',
    includeHeader: true,
    includeSignatures: true,
    dateLabel: '22/12/2026',
  });
  assert.equal(wbPortrait.worksheets.length, 4);
  assert.equal(wbPortrait.worksheets[0].name, 'رصيد المصنع');

  const wsBalance = wbPortrait.worksheets[0];
  assert.equal(wsBalance.views[0].rightToLeft, true);
  assert.equal(wsBalance.pageSetup.paperSize, 9); // A4
  assert.equal(wsBalance.pageSetup.orientation, 'portrait');
  assert.equal(wsBalance.pageSetup.fitToPage, true);
  assert.equal(wsBalance.pageSetup.fitToWidth, 1);
  assert.equal(wsBalance.pageSetup.fitToHeight, 0);
  assert.equal(wsBalance.pageSetup.showGridLines, false);
  assert.equal(wsBalance.pageSetup.printTitlesRow, '1:6');
  assert.ok(wsBalance.headerFooter.oddFooter?.includes('&P / &N'));
  assert.ok(wsBalance.headerFooter.oddFooter?.includes('شركة النصر && المتحدة'));

  // Header styling matches PDF navy #172B4D + green #14532D + amber #92400E + dark #0F172A
  const hdrRow = wsBalance.getRow(6);
  assert.equal((hdrRow.getCell(1).fill as { fgColor?: { argb?: string } }).fgColor?.argb, 'FF172B4D');
  assert.equal((hdrRow.getCell(14).fill as { fgColor?: { argb?: string } }).fgColor?.argb, 'FF14532D');
  assert.equal((hdrRow.getCell(15).fill as { fgColor?: { argb?: string } }).fgColor?.argb, 'FF92400E');
  assert.equal((hdrRow.getCell(16).fill as { fgColor?: { argb?: string } }).fgColor?.argb, 'FF0F172A');
  assert.equal(hdrRow.getCell(1).font?.color?.argb, 'FFFFFFFF');
  assert.equal(hdrRow.getCell(1).font?.bold, true);

  // First data row (row 7) uses live Excel formulas with exact cached results
  const dataRow1 = wsBalance.getRow(7);
  assert.equal(dataRow1.getCell(14).border?.top?.color?.argb, 'FF1E293B');
  const totalCell = dataRow1.getCell(14).value as { formula?: string; result?: number };
  assert.equal(totalCell.formula, 'SUM(E7:M7)');
  assert.equal(totalCell.result, 810);
  const reqShearsCell = dataRow1.getCell(16).value as { formula?: string; result?: number };
  assert.equal(reqShearsCell.formula, 'O7-N7');
  assert.equal(reqShearsCell.result, -810);

  // Exact PDF pagination: 3 pages => 2 explicit horizontal row breaks
  const pageBreaks = (wsBalance as unknown as { rowBreaks?: unknown[] }).rowBreaks ?? [];
  assert.equal(pageBreaks.length, 2);

  // Totals row + signatures block present
  const totalsRow = wsBalance.getRow(7 + 78);
  assert.match(String(totalsRow.getCell(1).value), /الإجمالي \(78 صنف\)/);
  assert.equal((totalsRow.getCell(14).value as { result?: number }).result, computeSummary(rows).totalStock);
  const sigLabelRow = wsBalance.getRow(7 + 78 + 2);
  assert.equal(sigLabelRow.getCell(1).value, 'مسؤول الجرد / أمين المخزن');

  // Ensure workbook serializes cleanly to a non-empty xlsx binary buffer
  const xlsxBuf = await wbPortrait.xlsx.writeBuffer();
  assert.ok(xlsxBuf.byteLength > 10_000);

  // 2) Landscape cutting workbook puts متابعة التقطيع first with 3 breaks (4 pages)
  const wbLandscape = await buildStyledExcelWorkbook({
    meta,
    rows,
    mode: 'cutting',
    orientation: 'landscape',
    includeHeader: true,
    includeSignatures: true,
    dateLabel: '22/12/2026',
  });
  assert.equal(wbLandscape.worksheets[0].name, 'متابعة التقطيع');
  assert.equal(wbLandscape.worksheets[0].pageSetup.orientation, 'landscape');
  assert.equal(wbLandscape.worksheets[0].pageSetup.paperSize, 9);
  const cutBreaks =
    (wbLandscape.worksheets[0] as unknown as { rowBreaks?: unknown[] }).rowBreaks ?? [];
  assert.equal(cutBreaks.length, 3);
});
