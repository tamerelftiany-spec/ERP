import type {
  ComputedInventoryItem,
  EditableNumericField,
  SheetSummary,
  SortConfig,
  SortKey,
} from '../types/inventory';
import { formatNumber } from '../utils/calculations';
import { EditableNumberCell } from './EditableNumberCell';
import { SortableHeaderButton } from './SortableHeaderButton';

interface CuttingSheetGridProps {
  rows: ComputedInventoryItem[];
  summary: SheetSummary;
  sort: SortConfig;
  onSort: (key: SortKey) => void;
  onUpdateField: (itemId: string, field: EditableNumericField, value: number | null) => void;
  onUpdateNote: (itemId: string, note: string) => void;
  onResetAllCutting: () => void;
  onClearFilters: () => void;
  hasActiveFilters: boolean;
}

const CUT_NAV_COLS: readonly EditableNumericField[] = ['dailySupply', 'cutDone'];

export function CuttingSheetGrid({
  rows,
  summary,
  sort,
  onSort,
  onUpdateField,
  onUpdateNote,
  onResetAllCutting,
  onClearFilters,
  hasActiveFilters,
}: CuttingSheetGridProps) {
  const ariaSort = (key: SortKey) =>
    sort.key === key ? (sort.direction === 'asc' ? 'ascending' : 'descending') : 'none';
  const focusCell = (rowIndex: number, colIndex: number) => {
    const clampedRow = Math.max(0, Math.min(rows.length - 1, rowIndex));
    const clampedCol = Math.max(0, Math.min(CUT_NAV_COLS.length - 1, colIndex));
    const colKey = CUT_NAV_COLS[clampedCol];
    requestAnimationFrame(() => {
      const btn = document.querySelector<HTMLButtonElement>(
        `button[data-row="${clampedRow}"][data-col="${colKey}"]`,
      );
      btn?.focus();
    });
  };

  if (rows.length === 0) {
    return (
      <div className="bg-white border border-[#DDE3EC] rounded-lg p-12 text-center">
        <p className="text-base font-semibold text-[#0F172A] mb-1">
          لا توجد أصناف مطابقة للبحث أو التصفية
        </p>
        <p className="text-sm text-[#64748B] mb-5">
          جرّب تعديل معايير البحث لعرض شيت متابعة التقطيع.
        </p>
        {hasActiveFilters && (
          <button
            type="button"
            onClick={onClearFilters}
            className="px-4 py-2 text-sm font-medium bg-[#172B4D] text-white rounded-md hover:bg-[#1E3A66] transition-colors"
          >
            عرض جميع الأصناف
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-[#DDE3EC] rounded-lg px-4 py-2.5 text-sm">
        <div className="flex flex-wrap items-center gap-4 text-[#475569]">
          <span>
            أصناف جاري تقطيعها:{' '}
            <strong className="tabular-nums text-[#0F172A]">
              {rows.filter((r) => r.cutDone > 0).length}
            </strong>
          </span>
          <span aria-hidden="true" className="text-[#CBD5E1]">
            ·
          </span>
          <span>
            إجمالي ما تم تقطيعه:{' '}
            <strong dir="ltr" className="inline-block tabular-nums text-[#0C4A6E]">
              {formatNumber(summary.totalCutDone)}
            </strong>
          </span>
          <span aria-hidden="true" className="text-[#CBD5E1]">
            ·
          </span>
          <span>
            إجمالي المتبقي:{' '}
            <strong dir="ltr" className="inline-block tabular-nums text-[#0F172A]">
              {formatNumber(summary.totalCutRemaining)}
            </strong>
          </span>
        </div>

        <button
          type="button"
          onClick={onResetAllCutting}
          className="px-3 py-1.5 text-xs font-medium text-[#475569] border border-[#CBD5E1] rounded-md hover:bg-[#F8FAFC] hover:text-[#0F172A] transition-colors whitespace-nowrap shrink-0"
        >
          تصفير عمود «ما تم تقطيعه»
        </button>
      </div>

      <div className="bg-white border border-[#DDE3EC] rounded-lg overflow-hidden">
        <div className="overflow-x-auto max-h-[calc(100vh-304px)]">
          <table className="sheet-table min-w-[920px] text-right">
            <thead className="sticky top-0 z-20">
              <tr className="bg-[#172B4D] text-white text-[12px] font-semibold">
                <th aria-sort={ariaSort('order')} className="py-2.5 px-1 text-center w-12">
                  <SortableHeaderButton label="م" sortKey="order" sort={sort} onSort={onSort} />
                </th>
                <th aria-sort={ariaSort('code')} className="py-2.5 px-1.5 text-center w-20">
                  <SortableHeaderButton label="كود الصنف" sortKey="code" sort={sort} onSort={onSort} />
                </th>
                <th aria-sort={ariaSort('name')} className="py-2.5 px-3 text-right min-w-[200px]">
                  <SortableHeaderButton label="اسم الصنف" sortKey="name" sort={sort} onSort={onSort} align="right" />
                </th>
                <th aria-sort={ariaSort('model')} className="py-2.5 px-1.5 text-center w-20">
                  <SortableHeaderButton label="الموديل" sortKey="model" sort={sort} onSort={onSort} />
                </th>
                <th aria-sort={ariaSort('factoryTotal')} className="py-2.5 px-1.5 text-center w-28 bg-[#14532D]">
                  <SortableHeaderButton label="إجمالي المصنع" sortKey="factoryTotal" sort={sort} onSort={onSort} />
                </th>
                <th aria-sort={ariaSort('dailySupply')} className="py-2.5 px-1.5 text-center w-28 bg-[#92400E]">
                  <SortableHeaderButton label="متبقي توريد لليوم" sortKey="dailySupply" sort={sort} onSort={onSort} />
                </th>
                <th aria-sort={ariaSort('requiredFromShears')} className="py-2.5 px-1.5 text-center w-36 bg-[#0F172A]">
                  <SortableHeaderButton label="المطلوب من المقصات" sortKey="requiredFromShears" sort={sort} onSort={onSort} />
                </th>
                <th aria-sort={ariaSort('cutDone')} className="py-2.5 px-1.5 text-center w-32 bg-[#2E75B6]">
                  <SortableHeaderButton label="ما تم تقطيعه" sortKey="cutDone" sort={sort} onSort={onSort} />
                </th>
                <th aria-sort={ariaSort('cutRemaining')} className="py-2.5 px-1.5 text-center w-32 bg-[#2E75B6]">
                  <SortableHeaderButton label="المتبقي" sortKey="cutRemaining" sort={sort} onSort={onSort} />
                </th>
                <th className="py-2.5 px-3 text-right min-w-[180px]">ملاحظات</th>
              </tr>
            </thead>
            <tbody className="text-[13px] bg-white">
              {rows.map((row, rowIndex) => {
                const isRemainingDeficit = row.cutRemaining > 0;
                return (
                  <tr key={row.id} className="group transition-colors">
                    <td className="py-0 px-2 text-center tabular-nums text-[12px] text-[#64748B]">
                      {row.order}
                    </td>
                    <td className="py-0 px-2.5 text-center font-mono text-[12px] font-semibold text-[#172B4D]" dir="ltr">
                      {row.code}
                    </td>
                    <td className="py-1.5 px-3 font-medium text-[#0F172A] whitespace-nowrap">
                      {row.name}
                    </td>
                    <td className="py-0 px-2 text-center font-mono text-[12px] text-[#334155]">
                      {row.model}
                    </td>
                    <td dir="ltr" className="cell-total py-0 px-2 text-center tabular-nums font-semibold text-[#14532D] bg-[#EEF7EF]">
                      {formatNumber(row.factoryTotal)}
                    </td>
                    <EditableNumberCell
                      value={row.dailySupply}
                      rowIndex={rowIndex}
                      colKey="dailySupply"
                      ariaLabel={`${row.code} ${row.name} - متبقي توريد لليوم`}
                      highlightClass="cell-supply bg-[#FFFBEB]"
                      mutedZero={false}
                      bold
                      onCommit={(val) => onUpdateField(row.id, 'dailySupply', val ?? 0)}
                      onNavigate={(dr, dc) => focusCell(rowIndex + dr, 0 + dc)}
                    />
                    <td
                      dir="ltr"
                      className={`cell-req py-0 px-2 text-center tabular-nums font-semibold ${
                        row.requiredFromShears > 0
                          ? 'bg-[#FEE2E2] text-[#991B1B]'
                          : 'bg-[#F1F5F9] text-[#0F172A]'
                      }`}
                    >
                      {formatNumber(row.requiredFromShears)}
                    </td>
                    <EditableNumberCell
                      value={row.cutDone}
                      rowIndex={rowIndex}
                      colKey="cutDone"
                      ariaLabel={`${row.code} ${row.name} - ماتم تقطيعه`}
                      highlightClass="cell-cut bg-[#F0F9FF]"
                      mutedZero={false}
                      bold
                      onCommit={(val) => onUpdateField(row.id, 'cutDone', val ?? 0)}
                      onNavigate={(dr, dc) => focusCell(rowIndex + dr, 1 + dc)}
                    />
                    <td
                      dir="ltr"
                      className={`cell-cut py-0 px-2 text-center tabular-nums font-semibold ${
                        isRemainingDeficit
                          ? 'bg-[#FEE2E2] text-[#991B1B]'
                          : 'bg-[#E0F2FE] text-[#0C4A6E]'
                      }`}
                    >
                      {formatNumber(row.cutRemaining)}
                    </td>
                    <td className="p-0">
                      <input
                        type="text"
                        aria-label={`ملاحظات ${row.code}`}
                        value={row.notes}
                        maxLength={300}
                        placeholder="—"
                        onChange={(e) => onUpdateNote(row.id, e.target.value)}
                        className="w-full h-[34px] px-3 text-[12px] text-[#334155] bg-transparent placeholder:text-[#CBD5E1] focus:bg-[#EFF6FF] focus:outline-none focus:ring-2 focus:ring-inset focus:ring-[#1D4ED8]"
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot className="sticky bottom-0 z-20">
              <tr className="bg-[#E2E8F0] text-[#0F172A] font-bold text-[12px]">
                <td colSpan={4} className="py-2.5 px-3 text-right">
                  الإجمالي ({rows.length} صنف)
                </td>
                <td dir="ltr" className="py-2.5 px-2 text-center tabular-nums bg-[#C8E6C9] text-[#14532D]">
                  {formatNumber(summary.totalStock)}
                </td>
                <td dir="ltr" className="py-2.5 px-2 text-center tabular-nums bg-[#FDE68A] text-[#78350F]">
                  {formatNumber(summary.totalDailySupply)}
                </td>
                <td dir="ltr" className="py-2.5 px-2 text-center tabular-nums bg-[#CBD5E1]">
                  {formatNumber(summary.totalRequiredShears)}
                </td>
                <td dir="ltr" className="py-2.5 px-2 text-center tabular-nums bg-[#BAE6FD] text-[#0C4A6E]">
                  {formatNumber(summary.totalCutDone)}
                </td>
                <td dir="ltr" className="py-2.5 px-2 text-center tabular-nums bg-[#BAE6FD] text-[#0C4A6E]">
                  {formatNumber(summary.totalCutRemaining)}
                </td>
                <td className="py-2.5 px-3" />
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
}
