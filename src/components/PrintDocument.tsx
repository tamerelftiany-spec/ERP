import {
  STAGE_DEFINITIONS,
  type ComputedInventoryItem,
  type FactorySheetMeta,
  type PrintSheetMode,
  type SheetSummary,
} from '../types/inventory';
import { formatNumber } from '../utils/calculations';
import { isSafeLogoDataUrl } from '../utils/branding';

interface PrintDocumentProps {
  meta: FactorySheetMeta;
  companyLogo?: string | null;
  customTitle?: string;
  sortLabel?: string;
  rows: ComputedInventoryItem[];
  summary: SheetSummary;
  mode: PrintSheetMode;
  includeSignatures: boolean;
  includeHeader: boolean;
  blankCountSheet: boolean;
  dateLabel: string;
}

const MODE_TITLES: Record<PrintSheetMode, string> = {
  balance: 'شيت رصيد المصنع',
  balance_with_cutting: 'شيت رصيد المصنع ومتابعة التقطيع',
  cutting: 'شيت متابعة التقطيع (المقصات)',
  count: 'نموذج جرد المصنع الميداني',
  summary: 'تقرير ملخص رصيد المصنع والموديلات',
};

export function PrintDocument({
  meta,
  companyLogo,
  customTitle,
  sortLabel,
  rows,
  summary,
  mode,
  includeSignatures,
  includeHeader,
  blankCountSheet,
  dateLabel,
}: PrintDocumentProps) {
  const modeTitle = MODE_TITLES[mode];
  const headingText = customTitle?.trim()
    ? customTitle.trim()
    : meta.title.trim() === modeTitle ||
        (mode === 'balance' && meta.title.includes('رصيد المصنع'))
      ? meta.title
      : mode === 'balance_with_cutting' && meta.title.includes('رصيد المصنع')
        ? `${meta.title} ومتابعة التقطيع`
        : `${meta.title} — ${modeTitle}`;
  const companyName = meta.companyName?.trim() ?? '';
  const safeLogo = companyLogo && isSafeLogoDataUrl(companyLogo) ? companyLogo : null;

  return (
    <div dir="rtl" className="bg-white text-[#000000] w-full">
      {includeHeader && (
        <div className="mb-3 pb-2 border-b-2 border-[#0F172A] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            {safeLogo && (
              <img
                src={safeLogo}
                alt={companyName || 'شعار الشركة'}
                className="max-h-14 max-w-[140px] w-auto h-auto object-contain shrink-0"
              />
            )}
            <div className="min-w-0">
              {companyName && (
                <div className="text-sm font-bold text-[#172B4D] leading-snug mb-0.5">
                  {companyName}
                </div>
              )}
              <h1 className="text-lg font-bold text-[#0F172A] leading-tight">
                {headingText}
              </h1>
              <p className="text-xs text-[#334155] mt-0.5">
                {meta.department}
                {meta.subtitle ? ` · ${meta.subtitle}` : ''}
                {sortLabel && mode !== 'summary' ? ` · الترتيب: ${sortLabel}` : ''}
              </p>
              {meta.notes && (
                <p className="text-[11px] text-[#475569] mt-1">ملاحظات: {meta.notes}</p>
              )}
            </div>
          </div>
          <div className="text-left text-xs text-[#334155] shrink-0">
            <div>
              التاريخ: <strong className="tabular-nums">{dateLabel}</strong>
            </div>
            <div>
              عدد الأصناف: <strong className="tabular-nums">{rows.length}</strong>
            </div>
          </div>
        </div>
      )}

      {(mode === 'balance' || mode === 'balance_with_cutting') && (
        <table className="print-sheet-table w-full text-center">
          <thead>
            <tr>
              <th>م</th>
              <th>كود الصنف</th>
              <th>اسم الصنف</th>
              <th>الموديل</th>
              {STAGE_DEFINITIONS.map((stage) => (
                <th key={stage.key}>{stage.label}</th>
              ))}
              <th>إجمالي المصنع</th>
              <th>متبقي توريد لليوم</th>
              <th>المطلوب تصنيعه من المقصات</th>
              <th>المطلوب من المكابس</th>
              <th>المطلوب من اللحام</th>
              {mode === 'balance_with_cutting' && (
                <>
                  <th className="print-cut-header">ماتم تقطيعه</th>
                  <th className="print-cut-header">المتبقي</th>
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td className="tabular-nums">{row.order}</td>
                <td className="font-mono font-semibold" dir="ltr">
                  {row.code}
                </td>
                <td className="print-name-cell font-medium">{row.name}</td>
                <td className="font-mono">{row.model}</td>
                {STAGE_DEFINITIONS.map((stage) => (
                  <td key={stage.key} className="tabular-nums">
                    {formatNumber(row[stage.key])}
                  </td>
                ))}
                <td dir="ltr" className="print-total-cell tabular-nums">
                  {formatNumber(row.factoryTotal)}
                </td>
                <td dir="ltr" className="print-supply-cell tabular-nums">
                  {formatNumber(row.dailySupply)}
                </td>
                <td
                  dir="ltr"
                  className={`tabular-nums ${
                    row.requiredFromShears > 0 ? 'print-deficit-cell' : 'print-req-cell'
                  }`}
                >
                  {formatNumber(row.requiredFromShears)}
                </td>
                <td
                  dir="ltr"
                  className={`tabular-nums ${
                    row.requiredFromPresses > 0 ? 'print-deficit-cell' : ''
                  }`}
                >
                  {formatNumber(row.requiredFromPresses)}
                </td>
                <td
                  dir="ltr"
                  className={`tabular-nums ${
                    row.requiredFromWelding > 0 ? 'print-deficit-cell' : ''
                  }`}
                >
                  {formatNumber(row.requiredFromWelding)}
                </td>
                {mode === 'balance_with_cutting' && (
                  <>
                    <td dir="ltr" className="tabular-nums">
                      {row.cutDone === 0 ? '' : formatNumber(row.cutDone)}
                    </td>
                    <td
                      dir="ltr"
                      className={`tabular-nums ${
                        row.cutRemaining > 0 ? 'print-deficit-cell' : ''
                      }`}
                    >
                      {formatNumber(row.cutRemaining)}
                    </td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="print-totals-row">
              <td colSpan={4} className="text-right px-2">
                الإجمالي ({rows.length} صنف)
              </td>
              {STAGE_DEFINITIONS.map((stage) => (
                <td key={stage.key} dir="ltr" className="tabular-nums">
                  {formatNumber(summary.stageTotals[stage.key])}
                </td>
              ))}
              <td dir="ltr" className="tabular-nums">{formatNumber(summary.totalStock)}</td>
              <td dir="ltr" className="tabular-nums">{formatNumber(summary.totalDailySupply)}</td>
              <td dir="ltr" className="tabular-nums">
                {formatNumber(summary.totalRequiredShears)}
              </td>
              <td dir="ltr" className="tabular-nums">
                {formatNumber(summary.totalRequiredPresses)}
              </td>
              <td dir="ltr" className="tabular-nums">
                {formatNumber(summary.totalRequiredWelding)}
              </td>
              {mode === 'balance_with_cutting' && (
                <>
                  <td dir="ltr" className="tabular-nums">{formatNumber(summary.totalCutDone)}</td>
                  <td dir="ltr" className="tabular-nums">
                    {formatNumber(summary.totalCutRemaining)}
                  </td>
                </>
              )}
            </tr>
          </tfoot>
        </table>
      )}

      {mode === 'cutting' && (
        <table className="print-sheet-table w-full text-center">
          <thead>
            <tr>
              <th>م</th>
              <th>كود الصنف</th>
              <th>اسم الصنف</th>
              <th>الموديل</th>
              <th>إجمالي المصنع</th>
              <th>متبقي توريد لليوم</th>
              <th>المطلوب من المقصات</th>
              <th className="print-cut-header">ماتم تقطيعه</th>
              <th className="print-cut-header">المتبقي</th>
              <th>ملاحظات</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td className="tabular-nums">{row.order}</td>
                <td className="font-mono font-semibold" dir="ltr">
                  {row.code}
                </td>
                <td className="print-name-cell font-medium">{row.name}</td>
                <td className="font-mono">{row.model}</td>
                <td dir="ltr" className="print-total-cell tabular-nums">
                  {formatNumber(row.factoryTotal)}
                </td>
                <td dir="ltr" className="print-supply-cell tabular-nums">
                  {formatNumber(row.dailySupply)}
                </td>
                <td
                  dir="ltr"
                  className={`tabular-nums ${
                    row.requiredFromShears > 0 ? 'print-deficit-cell' : 'print-req-cell'
                  }`}
                >
                  {formatNumber(row.requiredFromShears)}
                </td>
                <td dir="ltr" className="tabular-nums min-w-[60pt]">
                  {row.cutDone === 0 ? '' : formatNumber(row.cutDone)}
                </td>
                <td dir="ltr" className="tabular-nums">{formatNumber(row.cutRemaining)}</td>
                <td className="print-name-cell">{row.notes}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="print-totals-row">
              <td colSpan={4} className="text-right px-2">
                الإجمالي ({rows.length} صنف)
              </td>
              <td dir="ltr" className="tabular-nums">{formatNumber(summary.totalStock)}</td>
              <td dir="ltr" className="tabular-nums">{formatNumber(summary.totalDailySupply)}</td>
              <td dir="ltr" className="tabular-nums">
                {formatNumber(summary.totalRequiredShears)}
              </td>
              <td dir="ltr" className="tabular-nums">{formatNumber(summary.totalCutDone)}</td>
              <td dir="ltr" className="tabular-nums">
                {formatNumber(summary.totalCutRemaining)}
              </td>
              <td />
            </tr>
          </tfoot>
        </table>
      )}

      {mode === 'count' && (
        <table className="print-sheet-table w-full text-center">
          <thead>
            <tr>
              <th>م</th>
              <th>كود الصنف</th>
              <th>اسم الصنف</th>
              <th>الموديل</th>
              {STAGE_DEFINITIONS.map((stage) => (
                <th key={stage.countKey}>{stage.label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} style={{ height: '24pt' }}>
                <td className="tabular-nums">{row.order}</td>
                <td className="font-mono font-semibold" dir="ltr">
                  {row.code}
                </td>
                <td className="print-name-cell font-medium">{row.name}</td>
                <td className="font-mono">{row.model}</td>
                {STAGE_DEFINITIONS.map((stage) => (
                  <td key={stage.countKey} className="tabular-nums">
                    {blankCountSheet ||
                    row[stage.countKey] === null ||
                    row[stage.countKey] === undefined
                      ? ''
                      : formatNumber(row[stage.countKey] as number)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {mode === 'summary' && (
        <div className="space-y-4">
          <table className="print-sheet-table w-full text-center">
            <thead>
              <tr>
                <th>البيان</th>
                <th>إجمالي رصيد المصنع</th>
                <th>المنتج التام</th>
                <th>متبقي توريد اليوم</th>
                <th>المطلوب من المقصات</th>
                <th>ما تم تقطيعه</th>
                <th>أصناف بها عجز</th>
                <th>أصناف برصيد صفري</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="font-semibold">الإجمالي العام ({summary.itemCount} صنف)</td>
                <td className="print-total-cell tabular-nums">
                  {formatNumber(summary.totalStock)}
                </td>
                <td className="tabular-nums">
                  {formatNumber(summary.stageTotals.finished)}
                </td>
                <td className="print-supply-cell tabular-nums">
                  {formatNumber(summary.totalDailySupply)}
                </td>
                <td className="print-req-cell tabular-nums">
                  {formatNumber(summary.totalRequiredShears)}
                </td>
                <td className="tabular-nums">{formatNumber(summary.totalCutDone)}</td>
                <td className="tabular-nums">{summary.deficitItemCount}</td>
                <td className="tabular-nums">{summary.zeroStockCount}</td>
              </tr>
            </tbody>
          </table>

          <h2 className="text-sm font-bold text-[#0F172A] pt-2">
            توزيع الرصيد حسب المراحل الإنتاجية
          </h2>
          <table className="print-sheet-table w-full text-center">
            <thead>
              <tr>
                {STAGE_DEFINITIONS.map((s) => (
                  <th key={s.key}>{s.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                {STAGE_DEFINITIONS.map((s) => (
                  <td key={s.key} className="tabular-nums font-semibold">
                    {formatNumber(summary.stageTotals[s.key])}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>

          <h2 className="text-sm font-bold text-[#0F172A] pt-2">
            ملخص حسب الموديل
          </h2>
          <table className="print-sheet-table w-full text-center">
            <thead>
              <tr>
                <th>الموديل</th>
                <th>عدد الأصناف</th>
                <th>المكابس</th>
                <th>اللحام</th>
                <th>المنتج التام</th>
                <th>إجمالي الرصيد</th>
                <th>أصناف بها عجز</th>
              </tr>
            </thead>
            <tbody>
              {summary.modelStats.map((m) => (
                <tr key={m.model}>
                  <td className="font-mono font-bold">{m.model}</td>
                  <td className="tabular-nums">{m.itemCount}</td>
                  <td className="tabular-nums">{formatNumber(m.presses)}</td>
                  <td className="tabular-nums">{formatNumber(m.welding)}</td>
                  <td className="tabular-nums">{formatNumber(m.finished)}</td>
                  <td className="print-total-cell tabular-nums">
                    {formatNumber(m.totalStock)}
                  </td>
                  <td className="tabular-nums">{m.deficitCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {includeSignatures && (
        <div className="print-signatures mt-6 pt-4 grid grid-cols-3 gap-8 text-center text-xs text-[#0F172A]">
          <div>
            <p className="font-semibold mb-8">مسؤول الجرد / أمين المخزن</p>
            <div className="border-t border-[#475569] pt-1">التوقيع</div>
          </div>
          <div>
            <p className="font-semibold mb-8">مدير الإنتاج والتخطيط</p>
            <div className="border-t border-[#475569] pt-1">التوقيع</div>
          </div>
          <div>
            <p className="font-semibold mb-8">يعتمد / المدير العام</p>
            <div className="border-t border-[#475569] pt-1">التوقيع</div>
          </div>
        </div>
      )}
    </div>
  );
}
