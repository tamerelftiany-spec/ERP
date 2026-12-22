import { CheckCheck, Eraser, Printer } from 'lucide-react';
import {
  STAGE_DEFINITIONS,
  type ComputedInventoryItem,
  type EditableNumericField,
  type SortConfig,
  type SortKey,
} from '../types/inventory';
import { EditableNumberCell } from './EditableNumberCell';
import { SortableHeaderButton } from './SortableHeaderButton';

interface CountSheetGridProps {
  rows: ComputedInventoryItem[];
  sort: SortConfig;
  onSort: (key: SortKey) => void;
  onUpdateField: (itemId: string, field: EditableNumericField, value: number | null) => void;
  onApplyCountsToBalance: () => void;
  onClearAllCounts: () => void;
  onPrintBlankCount: () => void;
  onClearFilters: () => void;
  hasActiveFilters: boolean;
}

const COUNT_KEYS = STAGE_DEFINITIONS.map((s) => s.countKey);

export function CountSheetGrid({
  rows,
  sort,
  onSort,
  onUpdateField,
  onApplyCountsToBalance,
  onClearAllCounts,
  onPrintBlankCount,
  onClearFilters,
  hasActiveFilters,
}: CountSheetGridProps) {
  const ariaSort = (key: SortKey) =>
    sort.key === key ? (sort.direction === 'asc' ? 'ascending' : 'descending') : 'none';
  const filledCellCount = rows.reduce((acc, row) => {
    let local = 0;
    for (const s of STAGE_DEFINITIONS) {
      if (row[s.countKey] !== null && row[s.countKey] !== undefined) local += 1;
    }
    return acc + local;
  }, 0);

  const focusCell = (rowIndex: number, colIndex: number) => {
    const clampedRow = Math.max(0, Math.min(rows.length - 1, rowIndex));
    const clampedCol = Math.max(0, Math.min(COUNT_KEYS.length - 1, colIndex));
    const colKey = COUNT_KEYS[clampedCol];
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
          أعد ضبط التصفية لعرض نموذج الجرد الكامل.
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
        <div className="flex flex-wrap items-center gap-3 text-[#475569]">
          <span>
            نموذج الجرد الميداني المطابق للصفحات 9–12 — الخانات المسجلة:{' '}
            <strong className="tabular-nums text-[#0F172A]">{filledCellCount}</strong>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onPrintBlankCount}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#172B4D] border border-[#CBD5E1] rounded-md hover:bg-[#F8FAFC] transition-colors whitespace-nowrap shrink-0"
          >
            <Printer className="w-3.5 h-3.5" />
            طباعة نموذج فارغ
          </button>
          <button
            type="button"
            disabled={filledCellCount === 0}
            onClick={onClearAllCounts}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#475569] border border-[#CBD5E1] rounded-md hover:bg-[#F8FAFC] disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
          >
            <Eraser className="w-3.5 h-3.5" />
            مسح المسودة
          </button>
          <button
            type="button"
            disabled={filledCellCount === 0}
            onClick={onApplyCountsToBalance}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#14532D] text-white rounded-md hover:bg-[#166534] disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
          >
            <CheckCheck className="w-3.5 h-3.5" />
            ترحيل الجرد لرصيد المصنع
          </button>
        </div>
      </div>

      <div className="bg-white border border-[#DDE3EC] rounded-lg overflow-hidden">
        <div className="overflow-x-auto max-h-[calc(100vh-304px)]">
          <table className="sheet-table table-fixed w-full min-w-[1120px] text-right">
            <colgroup>
              <col style={{ width: '44px' }} />
              <col style={{ width: '68px' }} />
              <col style={{ width: '190px' }} />
              <col style={{ width: '68px' }} />
              {STAGE_DEFINITIONS.map((stage) => (
                <col key={stage.countKey} style={{ width: '84px' }} />
              ))}
            </colgroup>
            <thead className="sticky top-0 z-20">
              <tr className="bg-[#172B4D] text-white text-[12px] font-semibold">
                <th aria-sort={ariaSort('order')} className="box-border py-2.5 px-1 text-center sticky right-0 z-30 bg-[#172B4D]">
                  <SortableHeaderButton label="م" sortKey="order" sort={sort} onSort={onSort} />
                </th>
                <th aria-sort={ariaSort('code')} className="box-border py-2.5 px-1 text-center sticky right-[44px] z-30 bg-[#172B4D]">
                  <SortableHeaderButton label="كود الصنف" sortKey="code" sort={sort} onSort={onSort} />
                </th>
                <th aria-sort={ariaSort('name')} className="box-border py-2.5 px-3 text-right sticky right-[112px] z-30 bg-[#172B4D]">
                  <SortableHeaderButton label="اسم الصنف" sortKey="name" sort={sort} onSort={onSort} align="right" />
                </th>
                <th aria-sort={ariaSort('model')} className="box-border py-2.5 px-1 text-center">
                  <SortableHeaderButton label="الموديل" sortKey="model" sort={sort} onSort={onSort} />
                </th>
                {STAGE_DEFINITIONS.map((stage) => (
                  <th
                    key={stage.countKey}
                    className="box-border py-2.5 px-2 text-center text-[11px]"
                  >
                    {stage.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="text-[13px] bg-white">
              {rows.map((row, rowIndex) => (
                <tr key={row.id} className="group transition-colors">
                  <td className="box-border py-0 px-2 text-center tabular-nums text-[12px] text-[#64748B] sticky right-0 z-10 bg-white group-hover:bg-[#F1F5FB]">
                    {row.order}
                  </td>
                  <td
                    className="box-border py-0 px-2 text-center font-mono text-[12px] font-semibold text-[#172B4D] sticky right-[44px] z-10 bg-white group-hover:bg-[#F1F5FB]"
                    dir="ltr"
                  >
                    {row.code}
                  </td>
                  <td className="box-border py-1.5 px-3 font-medium text-[#0F172A] whitespace-nowrap overflow-hidden text-ellipsis sticky right-[112px] z-10 bg-white group-hover:bg-[#F1F5FB]">
                    <span className="block truncate" title={row.name}>
                      {row.name}
                    </span>
                  </td>
                  <td className="box-border py-0 px-2 text-center font-mono text-[12px] text-[#334155]">
                    {row.model}
                  </td>
                  {STAGE_DEFINITIONS.map((stage, colIdx) => (
                    <EditableNumberCell
                      key={stage.countKey}
                      value={row[stage.countKey] ?? null}
                      nullable
                      rowIndex={rowIndex}
                      colKey={stage.countKey}
                      ariaLabel={`جرد ${row.code} ${row.name} - ${stage.label}`}
                      mutedZero={false}
                      highlightClass={
                        row[stage.countKey] !== null && row[stage.countKey] !== undefined
                          ? 'bg-[#EFF6FF]'
                          : 'bg-[#FFFFFF]'
                      }
                      onCommit={(val) => onUpdateField(row.id, stage.countKey, val)}
                      onNavigate={(dr, dc) => focusCell(rowIndex + dr, colIdx + dc)}
                    />
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
