import { Pencil, Trash2 } from 'lucide-react';
import {
  STAGE_DEFINITIONS,
  type ComputedInventoryItem,
  type EditableNumericField,
  type SheetSummary,
  type SortConfig,
  type SortKey,
} from '../types/inventory';
import { formatNumber } from '../utils/calculations';
import { EditableNumberCell } from './EditableNumberCell';
import { SortableHeaderButton } from './SortableHeaderButton';

interface BalanceSheetGridProps {
  rows: ComputedInventoryItem[];
  summary: SheetSummary;
  showCuttingColumns: boolean;
  sort: SortConfig;
  onSort: (key: SortKey) => void;
  onUpdateField: (itemId: string, field: EditableNumericField, value: number | null) => void;
  onEditItem: (item: ComputedInventoryItem) => void;
  onDeleteItem: (item: ComputedInventoryItem) => void;
  onClearFilters: () => void;
  hasActiveFilters: boolean;
}

const EDITABLE_COLS_BASE: readonly EditableNumericField[] = [
  'shears',
  'pressRear1',
  'pressMain',
  'mid1',
  'welding',
  'mid2',
  'surface',
  'finalAssembly',
  'finished',
  'dailySupply',
];

const EDITABLE_COLS_WITH_CUTTING: readonly EditableNumericField[] = [
  ...EDITABLE_COLS_BASE,
  'cutDone',
];

export function BalanceSheetGrid({
  rows,
  summary,
  showCuttingColumns,
  sort,
  onSort,
  onUpdateField,
  onEditItem,
  onDeleteItem,
  onClearFilters,
  hasActiveFilters,
}: BalanceSheetGridProps) {
  const navCols = showCuttingColumns ? EDITABLE_COLS_WITH_CUTTING : EDITABLE_COLS_BASE;
  const ariaSort = (key: SortKey) =>
    sort.key === key ? (sort.direction === 'asc' ? 'ascending' : 'descending') : 'none';

  const focusCell = (rowIndex: number, colIndex: number) => {
    const clampedRow = Math.max(0, Math.min(rows.length - 1, rowIndex));
    const clampedCol = Math.max(0, Math.min(navCols.length - 1, colIndex));
    const colKey = navCols[clampedCol];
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
          جرّب تعديل كلمات البحث أو إعادة عرض جميع موديلات المصنع.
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
    <div className="bg-white border border-[#DDE3EC] rounded-lg overflow-hidden">
      <div className="overflow-x-auto max-h-[calc(100vh-248px)]">
        <table className={`sheet-table table-fixed ${showCuttingColumns ? 'w-[1508px]' : 'w-full min-w-[1340px]'} text-right`}>
          <colgroup>
            <col style={{ width: '36px' }} />
            <col style={{ width: '58px' }} />
            <col style={{ width: '164px' }} />
            <col style={{ width: '56px' }} />
            {STAGE_DEFINITIONS.map((stage) => (
              <col key={stage.key} style={{ width: '67px' }} />
            ))}
            <col style={{ width: '76px' }} />
            <col style={{ width: '76px' }} />
            <col style={{ width: '80px' }} />
            <col style={{ width: '74px' }} />
            <col style={{ width: '74px' }} />
            {showCuttingColumns && (
              <>
                <col style={{ width: '74px' }} />
                <col style={{ width: '74px' }} />
              </>
            )}
            <col style={{ width: '58px' }} />
          </colgroup>
          <thead className="sticky top-0 z-20">
            <tr className="bg-[#172B4D] text-white text-[11px] font-semibold">
              <th aria-sort={ariaSort('order')} className="box-border py-2 px-0.5 text-center sticky right-0 z-30 bg-[#172B4D]">
                <SortableHeaderButton label="م" sortKey="order" sort={sort} onSort={onSort} />
              </th>
              <th aria-sort={ariaSort('code')} className="box-border py-2 px-0.5 text-center sticky right-[36px] z-30 bg-[#172B4D]">
                <SortableHeaderButton label="كود" sortKey="code" sort={sort} onSort={onSort} />
              </th>
              <th aria-sort={ariaSort('name')} className="box-border py-2 px-2 text-right sticky right-[94px] z-30 bg-[#172B4D]">
                <SortableHeaderButton label="اسم الصنف" sortKey="name" sort={sort} onSort={onSort} align="right" />
              </th>
              <th aria-sort={ariaSort('model')} className="box-border py-2 px-0.5 text-center">
                <SortableHeaderButton label="الموديل" sortKey="model" sort={sort} onSort={onSort} />
              </th>
              {STAGE_DEFINITIONS.map((stage) => (
                <th key={stage.key} aria-sort={ariaSort(stage.key)} className="box-border py-2 px-0.5 text-center leading-tight">
                  <SortableHeaderButton label={stage.shortLabel} sortKey={stage.key} sort={sort} onSort={onSort} />
                </th>
              ))}
              <th aria-sort={ariaSort('factoryTotal')} className="box-border py-2 px-0.5 text-center bg-[#14532D] text-white leading-tight">
                <SortableHeaderButton label="إجمالي المصنع" sortKey="factoryTotal" sort={sort} onSort={onSort} />
              </th>
              <th aria-sort={ariaSort('dailySupply')} className="box-border py-2 px-0.5 text-center bg-[#92400E] text-white leading-tight">
                <SortableHeaderButton label="متبقي توريد" sortKey="dailySupply" sort={sort} onSort={onSort} />
              </th>
              <th aria-sort={ariaSort('requiredFromShears')} className="box-border py-2 px-0.5 text-center bg-[#0F172A] text-white leading-tight">
                <SortableHeaderButton label="المطلوب مقصات" sortKey="requiredFromShears" sort={sort} onSort={onSort} />
              </th>
              <th aria-sort={ariaSort('requiredFromPresses')} className="box-border py-2 px-0.5 text-center bg-[#1E3A5F] text-white leading-tight">
                <SortableHeaderButton label="المطلوب مكابس" sortKey="requiredFromPresses" sort={sort} onSort={onSort} />
              </th>
              <th aria-sort={ariaSort('requiredFromWelding')} className="box-border py-2 px-0.5 text-center bg-[#1E3A5F] text-white leading-tight">
                <SortableHeaderButton label="المطلوب لحام" sortKey="requiredFromWelding" sort={sort} onSort={onSort} />
              </th>
              {showCuttingColumns && (
                <>
                  <th aria-sort={ariaSort('cutDone')} className="box-border py-2 px-0.5 text-center bg-[#2E75B6] text-white leading-tight">
                    <SortableHeaderButton label="ما تم تقطيعه" sortKey="cutDone" sort={sort} onSort={onSort} />
                  </th>
                  <th aria-sort={ariaSort('cutRemaining')} className="box-border py-2 px-0.5 text-center bg-[#2E75B6] text-white leading-tight">
                    <SortableHeaderButton label="المتبقي" sortKey="cutRemaining" sort={sort} onSort={onSort} />
                  </th>
                </>
              )}
              <th className="box-border py-2 px-1 text-center">
                إجراء
              </th>
            </tr>
          </thead>

          <tbody className="text-[12.5px] bg-white">
            {rows.map((row, rowIndex) => {
              const isDeficit = row.requiredFromShears > 0;
              return (
                <tr key={row.id} className="group transition-colors">
                  <td className="box-border py-0 px-1 text-center tabular-nums text-[12px] text-[#64748B] sticky right-0 z-10 bg-white group-hover:bg-[#F1F5FB]">
                    {row.order}
                  </td>
                  <td
                    className="box-border py-0 px-1 text-center font-mono text-[12px] font-semibold text-[#172B4D] sticky right-[36px] z-10 bg-white group-hover:bg-[#F1F5FB]"
                    dir="ltr"
                  >
                    {row.code}
                  </td>
                  <td className="box-border py-1 px-2.5 font-medium text-[#0F172A] whitespace-nowrap overflow-hidden text-ellipsis sticky right-[94px] z-10 bg-white group-hover:bg-[#F1F5FB]">
                    <span className="block truncate" title={row.name}>
                      {row.name}
                    </span>
                  </td>
                  <td className="box-border py-0 px-1 text-center font-mono text-[11.5px] font-medium text-[#334155]">
                    {row.model}
                  </td>

                  {STAGE_DEFINITIONS.map((stage, colIdx) => (
                    <EditableNumberCell
                      key={stage.key}
                      value={row[stage.key]}
                      rowIndex={rowIndex}
                      colKey={stage.key}
                      ariaLabel={`${row.code} ${row.name} - ${stage.label}`}
                      onCommit={(val) => onUpdateField(row.id, stage.key, val ?? 0)}
                      onNavigate={(dr, dc) => focusCell(rowIndex + dr, colIdx + dc)}
                    />
                  ))}

                  <td
                    dir="ltr"
                    className="cell-total py-0 px-1.5 text-center tabular-nums font-semibold text-[#14532D] bg-[#EEF7EF]"
                  >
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
                    onNavigate={(dr, dc) =>
                      focusCell(rowIndex + dr, navCols.indexOf('dailySupply') + dc)
                    }
                  />

                  <td
                    dir="ltr"
                    className={`cell-req py-0 px-1.5 text-center tabular-nums font-semibold ${
                      isDeficit
                        ? 'bg-[#FEE2E2] text-[#991B1B]'
                        : 'bg-[#F1F5F9] text-[#0F172A]'
                    }`}
                  >
                    {formatNumber(row.requiredFromShears)}
                  </td>

                  <td
                    dir="ltr"
                    className={`py-0 px-1.5 text-center tabular-nums font-medium ${
                      row.requiredFromPresses > 0
                        ? 'bg-[#FEF2F2] text-[#991B1B]'
                        : 'text-[#1E293B]'
                    }`}
                  >
                    {formatNumber(row.requiredFromPresses)}
                  </td>

                  <td
                    dir="ltr"
                    className={`py-0 px-1.5 text-center tabular-nums font-medium ${
                      row.requiredFromWelding > 0
                        ? 'bg-[#FEF2F2] text-[#991B1B]'
                        : 'text-[#1E293B]'
                    }`}
                  >
                    {formatNumber(row.requiredFromWelding)}
                  </td>

                  {showCuttingColumns && (
                    <>
                      <EditableNumberCell
                        value={row.cutDone}
                        rowIndex={rowIndex}
                        colKey="cutDone"
                        ariaLabel={`${row.code} ${row.name} - ماتم تقطيعه`}
                        highlightClass="cell-cut bg-[#F0F9FF]"
                        onCommit={(val) => onUpdateField(row.id, 'cutDone', val ?? 0)}
                        onNavigate={(dr, dc) =>
                          focusCell(rowIndex + dr, navCols.indexOf('cutDone') + dc)
                        }
                      />
                      <td
                        dir="ltr"
                        className={`cell-cut py-0 px-1.5 text-center tabular-nums font-semibold ${
                          row.cutRemaining > 0
                            ? 'bg-[#FEE2E2] text-[#991B1B]'
                            : 'bg-[#E0F2FE] text-[#0C4A6E]'
                        }`}
                      >
                        {formatNumber(row.cutRemaining)}
                      </td>
                    </>
                  )}

                  <td className="py-0 px-1 text-center w-[62px]">
                    <div className="inline-flex items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => onEditItem(row)}
                        aria-label={`تعديل الصنف ${row.code}`}
                        title="تعديل بيانات الصنف"
                        className="p-1 text-[#64748B] hover:text-[#172B4D] hover:bg-[#E2E8F0] rounded transition-colors"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteItem(row)}
                        aria-label={`حذف الصنف ${row.code}`}
                        title="حذف الصنف"
                        className="p-1 text-[#64748B] hover:text-[#B91C1C] hover:bg-[#FEE2E2] rounded transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>

          <tfoot className="sticky bottom-0 z-20">
            <tr className="bg-[#E2E8F0] text-[#0F172A] font-bold text-[12px]">
              <td
                colSpan={4}
                className="py-2.5 px-3 text-right sticky right-0 z-30 bg-[#E2E8F0]"
              >
                الإجمالي ({rows.length} صنف)
              </td>
              {STAGE_DEFINITIONS.map((stage) => (
                <td key={stage.key} dir="ltr" className="py-2.5 px-1 text-center tabular-nums">
                  {formatNumber(summary.stageTotals[stage.key])}
                </td>
              ))}
              <td dir="ltr" className="py-2.5 px-1.5 text-center tabular-nums bg-[#C8E6C9] text-[#14532D]">
                {formatNumber(summary.totalStock)}
              </td>
              <td dir="ltr" className="py-2.5 px-1.5 text-center tabular-nums bg-[#FDE68A] text-[#78350F]">
                {formatNumber(summary.totalDailySupply)}
              </td>
              <td dir="ltr" className="py-2.5 px-1.5 text-center tabular-nums bg-[#CBD5E1]">
                {formatNumber(summary.totalRequiredShears)}
              </td>
              <td dir="ltr" className="py-2.5 px-1.5 text-center tabular-nums">
                {formatNumber(summary.totalRequiredPresses)}
              </td>
              <td dir="ltr" className="py-2.5 px-1.5 text-center tabular-nums">
                {formatNumber(summary.totalRequiredWelding)}
              </td>
              {showCuttingColumns && (
                <>
                  <td dir="ltr" className="py-2.5 px-1.5 text-center tabular-nums bg-[#BAE6FD] text-[#0C4A6E]">
                    {formatNumber(summary.totalCutDone)}
                  </td>
                  <td dir="ltr" className="py-2.5 px-1.5 text-center tabular-nums bg-[#BAE6FD] text-[#0C4A6E]">
                    {formatNumber(summary.totalCutRemaining)}
                  </td>
                </>
              )}
              <td className="py-2.5 px-1" />
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
