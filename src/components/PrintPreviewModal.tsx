import {
  ArrowDown,
  ArrowUp,
  Download,
  FileDown,
  Loader2,
  Printer,
  RectangleHorizontal,
  RectangleVertical,
  X,
} from 'lucide-react';
import type {
  ComputedInventoryItem,
  FactorySheetMeta,
  PageOrientation,
  PrintSheetMode,
  SheetSummary,
  SortConfig,
  SortKey,
} from '../types/inventory';
import { computeSummary } from '../utils/calculations';
import {
  SORT_FIELD_OPTIONS,
  getSortSummaryLabel,
  sortRows,
} from '../utils/sorting';
import { PrintDocument } from './PrintDocument';

export interface PrintOptions {
  mode: PrintSheetMode;
  orientation: PageOrientation;
  scope: 'all' | 'filtered';
  includeHeader: boolean;
  includeSignatures: boolean;
  blankCountSheet: boolean;
  dateLabel: string;
  sort: SortConfig;
  customTitle?: string;
}

interface PrintPreviewModalProps {
  open: boolean;
  meta: FactorySheetMeta;
  companyLogo?: string | null;
  allRows: ComputedInventoryItem[];
  filteredRows: ComputedInventoryItem[];
  hasActiveFilters: boolean;
  options: PrintOptions;
  downloadingPdf?: boolean;
  onChangeOptions: (next: PrintOptions) => void;
  onPrint: () => void;
  onDownloadPdf: () => void;
  onDownloadHtml: () => void;
  onClose: () => void;
}

const PRINT_MODES: Array<{ id: PrintSheetMode; label: string }> = [
  { id: 'balance', label: 'رصيد المصنع (17 عمود)' },
  { id: 'balance_with_cutting', label: 'رصيد المصنع + التقطيع' },
  { id: 'cutting', label: 'متابعة التقطيع' },
  { id: 'count', label: 'نموذج الجرد الميداني' },
  { id: 'summary', label: 'ملخص الموديلات والمراحل' },
];

export function PrintPreviewModal({
  open,
  meta,
  companyLogo,
  allRows,
  filteredRows,
  hasActiveFilters,
  options,
  downloadingPdf = false,
  onChangeOptions,
  onPrint,
  onDownloadPdf,
  onDownloadHtml,
  onClose,
}: PrintPreviewModalProps) {
  if (!open) return null;

  const baseRows = options.scope === 'filtered' ? filteredRows : allRows;
  const targetRows = sortRows(baseRows, options.sort);
  const targetSummary: SheetSummary = computeSummary(targetRows);
  const sortLabel =
    options.sort.key === 'order' && options.sort.direction === 'asc'
      ? undefined
      : getSortSummaryLabel(options.sort);

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0F172A]/55 flex items-center justify-center p-4 no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="print-modal-title"
    >
      <div className="bg-white border border-[#DDE3EC] rounded-lg w-full max-w-[1320px] max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E2E8F0] flex items-center justify-between">
          <div>
            <h2 id="print-modal-title" className="text-base font-semibold text-[#0F172A]">
              معاينة وإعدادات الطباعة ({options.orientation === 'landscape' ? 'A4 أفقي' : 'A4 رأسي'})
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              اختر نوع الشيت واتجاه الورق ونطاق البيانات ثم اضغط «طباعة الآن» — يتم تكرار رؤوس الأعمدة تلقائياً في كل صفحة.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق معاينة الطباعة"
            className="p-1.5 text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] rounded-md transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Controls Bar */}
        <div className="px-6 py-3 bg-[#F8FAFC] border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <div className="flex items-center gap-1.5">
              <label htmlFor="print-mode-select" className="font-medium text-[#334155]">
                الشيت:
              </label>
              <select
                id="print-mode-select"
                value={options.mode}
                onChange={(e) =>
                  onChangeOptions({ ...options, mode: e.target.value as PrintSheetMode })
                }
                className="h-8 px-2.5 text-xs bg-white border border-[#CBD5E1] rounded-md text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#172B4D]"
              >
                {PRINT_MODES.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-1.5" role="group" aria-label="اتجاه الورق">
              <span className="font-medium text-[#334155]">الاتجاه:</span>
              <div className="inline-flex rounded-md border border-[#CBD5E1] bg-white p-0.5">
                <button
                  type="button"
                  aria-pressed={options.orientation === 'portrait'}
                  onClick={() => onChangeOptions({ ...options, orientation: 'portrait' })}
                  className={`h-7 px-2 inline-flex items-center gap-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                    options.orientation === 'portrait'
                      ? 'bg-[#172B4D] text-white'
                      : 'text-[#334155] hover:bg-[#F1F5F9]'
                  }`}
                >
                  <RectangleVertical className="w-3.5 h-3.5" />
                  رأسي
                </button>
                <button
                  type="button"
                  aria-pressed={options.orientation === 'landscape'}
                  onClick={() => onChangeOptions({ ...options, orientation: 'landscape' })}
                  className={`h-7 px-2 inline-flex items-center gap-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                    options.orientation === 'landscape'
                      ? 'bg-[#172B4D] text-white'
                      : 'text-[#334155] hover:bg-[#F1F5F9]'
                  }`}
                >
                  <RectangleHorizontal className="w-3.5 h-3.5" />
                  أفقي
                </button>
              </div>
            </div>

            {hasActiveFilters && (
              <div className="flex items-center gap-1.5">
                <label htmlFor="print-scope-select" className="font-medium text-[#334155]">
                  النطاق:
                </label>
                <select
                  id="print-scope-select"
                  value={options.scope}
                  onChange={(e) =>
                    onChangeOptions({
                      ...options,
                      scope: e.target.value as 'all' | 'filtered',
                    })
                  }
                  className="h-8 px-2.5 text-xs bg-white border border-[#CBD5E1] rounded-md text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#172B4D]"
                >
                  <option value="all">جميع الأصناف ({allRows.length})</option>
                  <option value="filtered">التصفية الحالية ({filteredRows.length})</option>
                </select>
              </div>
            )}

            <div className="flex items-center gap-1.5">
              <label htmlFor="print-sort-select" className="font-medium text-[#334155]">
                الترتيب:
              </label>
              <select
                id="print-sort-select"
                value={options.sort.key}
                onChange={(e) =>
                  onChangeOptions({
                    ...options,
                    sort: { key: e.target.value as SortKey, direction: options.sort.direction },
                  })
                }
                className="h-8 px-2 text-xs bg-white border border-[#CBD5E1] rounded-md text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#172B4D]"
              >
                {SORT_FIELD_OPTIONS.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() =>
                  onChangeOptions({
                    ...options,
                    sort: {
                      ...options.sort,
                      direction: options.sort.direction === 'asc' ? 'desc' : 'asc',
                    },
                  })
                }
                title={options.sort.direction === 'asc' ? 'تصاعدي — اضغط لعكس الاتجاه' : 'تنازلي — اضغط لعكس الاتجاه'}
                aria-label="تغيير اتجاه الترتيب"
                className="h-8 px-2 inline-flex items-center gap-1 text-xs font-medium bg-white border border-[#CBD5E1] rounded-md text-[#172B4D] hover:bg-[#F1F5F9] transition-colors whitespace-nowrap shrink-0"
              >
                {options.sort.direction === 'asc' ? (
                  <>
                    <ArrowUp className="w-3.5 h-3.5" />
                    تصاعدي
                  </>
                ) : (
                  <>
                    <ArrowDown className="w-3.5 h-3.5" />
                    تنازلي
                  </>
                )}
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <label htmlFor="print-date-input" className="font-medium text-[#334155]">
                التاريخ:
              </label>
              <input
                id="print-date-input"
                type="text"
                value={options.dateLabel}
                onChange={(e) =>
                  onChangeOptions({ ...options, dateLabel: e.target.value })
                }
                className="h-8 w-28 px-2 text-xs bg-white border border-[#CBD5E1] rounded-md tabular-nums focus:outline-none focus:ring-2 focus:ring-[#172B4D]"
              />
            </div>

            <label className="inline-flex items-center gap-1.5 text-[#334155] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={options.includeHeader}
                onChange={(e) =>
                  onChangeOptions({ ...options, includeHeader: e.target.checked })
                }
                className="rounded border-[#CBD5E1]"
              />
              ترويسة الشيت
            </label>

            <label className="inline-flex items-center gap-1.5 text-[#334155] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={options.includeSignatures}
                onChange={(e) =>
                  onChangeOptions({ ...options, includeSignatures: e.target.checked })
                }
                className="rounded border-[#CBD5E1]"
              />
              خانات التوقيعات
            </label>

            {options.mode === 'count' && (
              <label className="inline-flex items-center gap-1.5 text-[#334155] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={options.blankCountSheet}
                  onChange={(e) =>
                    onChangeOptions({ ...options, blankCountSheet: e.target.checked })
                  }
                  className="rounded border-[#CBD5E1]"
                />
                طباعة خانات فارغة
              </label>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onDownloadHtml}
              title="تحميل نسخة HTML جاهزة للطباعة بدون إنترنت"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white text-[#334155] border border-[#CBD5E1] rounded-md hover:bg-[#F1F5F9] transition-colors whitespace-nowrap shrink-0"
            >
              <FileDown className="w-3.5 h-3.5" />
              HTML
            </button>
            <button
              type="button"
              disabled={downloadingPdf}
              onClick={onDownloadPdf}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium bg-white text-[#172B4D] border border-[#172B4D] rounded-md hover:bg-[#F1F5F9] disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
            >
              {downloadingPdf ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              {downloadingPdf ? 'جارٍ التجهيز...' : 'تحميل PDF'}
            </button>
            <button
              type="button"
              onClick={onPrint}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium bg-[#172B4D] text-white rounded-md hover:bg-[#1E3A66] transition-colors whitespace-nowrap shrink-0"
            >
              <Printer className="w-4 h-4" />
              طباعة الآن
            </button>
          </div>
        </div>

        {/* Live Scaled Paper Preview */}
        <div className="flex-1 overflow-auto bg-[#E2E8F0] p-4 sm:p-6">
          <div
            className={`bg-white shadow-sm border border-[#CBD5E1] mx-auto w-full overflow-x-auto ${
              options.orientation === 'landscape'
                ? 'p-4 max-w-full text-[11px]'
                : 'p-3 max-w-[820px] text-[10px]'
            }`}
          >
            <style>{`
              .preview-scope .print-sheet-table {
                width: 100%;
                border-collapse: collapse;
                font-size: ${options.orientation === 'landscape' ? '10.5px' : '8.2px'};
              }
              .preview-scope .print-sheet-table th,
              .preview-scope .print-sheet-table td {
                border: 1px solid #1E293B;
                padding: ${options.orientation === 'landscape' ? '5px 3.5px' : '4px 2px'};
                white-space: nowrap;
                font-weight: 600;
              }
              .preview-scope .print-sheet-table tbody tr:nth-child(even) td {
                background-color: #F8FAFC;
              }
              .preview-scope .print-sheet-table tbody tr:nth-child(even) td.print-total-cell {
                background-color: #E8F5E9;
              }
              .preview-scope .print-sheet-table tbody tr:nth-child(even) td.print-supply-cell {
                background-color: #FEF3C7;
              }
              .preview-scope .print-sheet-table tbody tr:nth-child(even) td.print-req-cell {
                background-color: #EEF2F6;
              }
              .preview-scope .print-sheet-table tbody tr:nth-child(even) td.print-deficit-cell {
                background-color: #FEE2E2;
              }
              .preview-scope .print-sheet-table th {
                background-color: #172B4D;
                color: #FFFFFF;
                font-weight: 700;
                white-space: normal;
                line-height: 1.25;
                font-size: ${options.orientation === 'landscape' ? '9.5px' : '7.5px'};
              }
              .preview-scope .print-sheet-table td.print-name-cell {
                text-align: right;
                white-space: normal;
                min-width: ${options.orientation === 'landscape' ? '148px' : '96px'};
                font-size: ${options.orientation === 'landscape' ? '10.8px' : '8.4px'};
              }
              .preview-scope .print-sheet-table th.print-cut-header {
                background-color: #2E75B6;
              }
              .preview-scope .print-sheet-table td.print-total-cell {
                background-color: #E8F5E9;
                font-weight: 700;
              }
              .preview-scope .print-sheet-table td.print-supply-cell {
                background-color: #FEF3C7;
              }
              .preview-scope .print-sheet-table td.print-req-cell {
                background-color: #EEF2F6;
                font-weight: 600;
              }
              .preview-scope .print-sheet-table td.print-deficit-cell {
                background-color: #FEE2E2;
                color: #991B1B;
                font-weight: 700;
              }
              .preview-scope .print-sheet-table tr.print-totals-row td {
                background-color: #E2E8F0;
                font-weight: 700;
              }
            `}</style>
            <div className="preview-scope">
              <PrintDocument
                meta={meta}
                companyLogo={companyLogo}
                customTitle={options.customTitle}
                sortLabel={sortLabel}
                rows={targetRows}
                summary={targetSummary}
                mode={options.mode}
                includeHeader={options.includeHeader}
                includeSignatures={options.includeSignatures}
                blankCountSheet={options.blankCountSheet}
                dateLabel={options.dateLabel}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
