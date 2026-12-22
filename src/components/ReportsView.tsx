import { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Download,
  FileDown,
  FileSpreadsheet,
  FileText,
  Loader2,
  Printer,
  RectangleHorizontal,
  RectangleVertical,
} from 'lucide-react';
import type {
  ComputedInventoryItem,
  PageOrientation,
  PrintSheetMode,
  SortConfig,
  SortKey,
  StatusFilter,
} from '../types/inventory';
import { filterRows, formatNumber } from '../utils/calculations';
import {
  DEFAULT_SORT,
  REPORT_PRESETS,
  SORT_FIELD_OPTIONS,
  getSortSummaryLabel,
  sortRows,
  type ReportPreset,
} from '../utils/sorting';

export interface ReportLaunchRequest {
  title: string;
  mode: PrintSheetMode;
  orientation: PageOrientation;
  model: string;
  status: StatusFilter;
  sort: SortConfig;
  includeHeader: boolean;
  includeSignatures: boolean;
  blankCountSheet: boolean;
  autoPrint?: boolean;
}

interface ReportsViewProps {
  allRows: ComputedInventoryItem[];
  availableModels: string[];
  orientation: PageOrientation;
  onChangeOrientation: (next: PageOrientation) => void;
  downloadingKey: string | null;
  onOpenReport: (req: ReportLaunchRequest) => void;
  onExportReportExcel: (req: ReportLaunchRequest, rows: ComputedInventoryItem[]) => void;
  onDownloadReportPdf: (
    req: ReportLaunchRequest,
    rows: ComputedInventoryItem[],
    key: string,
  ) => void;
  onDownloadReportHtml: (req: ReportLaunchRequest, rows: ComputedInventoryItem[]) => void;
}

const MODE_OPTIONS: Array<{ id: PrintSheetMode; label: string }> = [
  { id: 'balance', label: 'رصيد المصنع (17 عمود)' },
  { id: 'balance_with_cutting', label: 'رصيد المصنع + التقطيع' },
  { id: 'cutting', label: 'متابعة التقطيع (المقصات)' },
  { id: 'count', label: 'نموذج الجرد الميداني' },
  { id: 'summary', label: 'ملخص الموديلات والمراحل' },
];

const STATUS_OPTIONS: Array<{ id: StatusFilter; label: string }> = [
  { id: 'all', label: 'جميع الحالات' },
  { id: 'deficit', label: 'يوجد عجز للتصنيع' },
  { id: 'surplus', label: 'مغطّى بالرصيد' },
  { id: 'zero', label: 'رصيد صفري' },
  { id: 'cut_active', label: 'جاري تقطيعه' },
];

export function ReportsView({
  allRows,
  availableModels,
  orientation,
  onChangeOrientation,
  downloadingKey,
  onOpenReport,
  onExportReportExcel,
  onDownloadReportPdf,
  onDownloadReportHtml,
}: ReportsViewProps) {
  const [customTitle, setCustomTitle] = useState('تقرير رصيد المصنع المخصّص');
  const [mode, setMode] = useState<PrintSheetMode>('balance');
  const [modelFilter, setModelFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sort, setSort] = useState<SortConfig>({ ...DEFAULT_SORT });
  const [includeHeader, setIncludeHeader] = useState(true);
  const [includeSignatures, setIncludeSignatures] = useState(true);
  const [blankCountSheet, setBlankCountSheet] = useState(true);

  const customRows = useMemo(() => {
    const filtered = filterRows(allRows, {
      search: '',
      model: modelFilter,
      status: statusFilter,
    });
    return sortRows(filtered, sort);
  }, [allRows, modelFilter, statusFilter, sort]);

  const buildCustomRequest = (autoPrint = false): ReportLaunchRequest => ({
    title: customTitle.trim() || 'تقرير رصيد المصنع',
    mode,
    orientation,
    model: modelFilter,
    status: statusFilter,
    sort,
    includeHeader,
    includeSignatures,
    blankCountSheet: mode === 'count' ? blankCountSheet : false,
    autoPrint,
  });

  const handlePresetOpen = (preset: ReportPreset, autoPrint = false) => {
    const req: ReportLaunchRequest = {
      title: preset.title,
      mode: preset.mode,
      orientation,
      model: 'all',
      status: preset.status,
      sort: preset.sort,
      includeHeader: true,
      includeSignatures: preset.includeSignatures ?? true,
      blankCountSheet: Boolean(preset.blankCountSheet),
      autoPrint,
    };
    onOpenReport(req);
  };

  const buildPresetPayload = (preset: ReportPreset) => {
    const filtered = filterRows(allRows, {
      search: '',
      model: 'all',
      status: preset.status,
    });
    const sorted = sortRows(filtered, preset.sort);
    const req: ReportLaunchRequest = {
      title: preset.title,
      mode: preset.mode,
      orientation,
      model: 'all',
      status: preset.status,
      sort: preset.sort,
      includeHeader: true,
      includeSignatures: preset.includeSignatures ?? true,
      blankCountSheet: Boolean(preset.blankCountSheet),
    };
    return { req, sorted };
  };

  const handlePresetExport = (preset: ReportPreset) => {
    const { req, sorted } = buildPresetPayload(preset);
    onExportReportExcel(req, sorted);
  };

  const handlePresetDownloadPdf = (preset: ReportPreset) => {
    const { req, sorted } = buildPresetPayload(preset);
    onDownloadReportPdf(req, sorted, preset.id);
  };

  const previewRows = customRows.slice(0, 8);

  return (
    <div className="space-y-5">
      {/* Ready-to-print presets */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#0F172A]">
              تقارير جاهزة للطباعة
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              اختر تقريراً جاهزاً مرتّباً مسبقاً للمعاينة والطباعة الفورية على ورق A4 رأسي أو أفقي، مع شعار واسم الشركة تلقائياً.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0" role="group" aria-label="اتجاه ورق الطباعة">
            <span className="text-xs font-medium text-[#334155]">اتجاه الورق:</span>
            <div className="inline-flex rounded-md border border-[#CBD5E1] bg-white p-0.5">
              <button
                type="button"
                aria-pressed={orientation === 'portrait'}
                onClick={() => onChangeOrientation('portrait')}
                className={`h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  orientation === 'portrait'
                    ? 'bg-[#172B4D] text-white'
                    : 'text-[#334155] hover:bg-[#F1F5F9]'
                }`}
              >
                <RectangleVertical className="w-3.5 h-3.5" />
                رأسي (Portrait)
              </button>
              <button
                type="button"
                aria-pressed={orientation === 'landscape'}
                onClick={() => onChangeOrientation('landscape')}
                className={`h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  orientation === 'landscape'
                    ? 'bg-[#172B4D] text-white'
                    : 'text-[#334155] hover:bg-[#F1F5F9]'
                }`}
              >
                <RectangleHorizontal className="w-3.5 h-3.5" />
                أفقي (Landscape)
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {REPORT_PRESETS.map((preset) => {
            const count = filterRows(allRows, {
              search: '',
              model: 'all',
              status: preset.status,
            }).length;

            return (
              <div
                key={preset.id}
                className="bg-white border border-[#DDE3EC] rounded-lg p-4 flex flex-col justify-between gap-4 hover:border-[#94A3B8] transition-colors"
              >
                <div className="space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <FileText className="w-4 h-4 text-[#172B4D] shrink-0" />
                      <h3 className="text-sm font-bold text-[#0F172A] leading-snug">
                        {preset.title}
                      </h3>
                    </div>
                    <span className="text-xs font-medium text-[#475569] shrink-0">
                      <strong className="tabular-nums text-[#0F172A]">{count}</strong> صنف
                    </span>
                  </div>
                  <p className="text-xs text-[#64748B] leading-relaxed">
                    {preset.description}
                  </p>
                  {preset.mode !== 'summary' && (
                    <p className="text-[11px] text-[#334155] pt-0.5">
                      الترتيب: <span className="font-medium">{getSortSummaryLabel(preset.sort)}</span>
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-[#E2E8F0]">
                  <button
                    type="button"
                    disabled={count === 0}
                    onClick={() => handlePresetOpen(preset, false)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#172B4D] text-white rounded-md hover:bg-[#1E3A66] disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    {count === 0 ? 'لا توجد أصناف حالياً' : 'معاينة وطباعة'}
                  </button>
                  <button
                    type="button"
                    disabled={count === 0 || downloadingKey === preset.id}
                    onClick={() => handlePresetDownloadPdf(preset)}
                    title={`تحميل ${preset.title} بصيغة PDF جاهزة للطباعة`}
                    aria-label={`تحميل ${preset.title} PDF`}
                    className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium bg-white text-[#172B4D] border border-[#CBD5E1] rounded-md hover:bg-[#F1F5F9] disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
                  >
                    {downloadingKey === preset.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Download className="w-3.5 h-3.5" />
                    )}
                    PDF
                  </button>
                  <button
                    type="button"
                    disabled={count === 0}
                    onClick={() => handlePresetExport(preset)}
                    title={`تصدير ${preset.title} إلى Excel`}
                    className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium bg-white text-[#14532D] border border-[#CBD5E1] rounded-md hover:bg-[#F0FDF4] disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    Excel
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Custom Report Builder */}
      <section className="bg-white border border-[#DDE3EC] rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[#0F172A]">
              إنشاء تقرير مخصّص مع ترتيب (Sort)
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              حدّد التصفية وعمود الترتيب واتجاهه ثم عاين أول الأصناف مباشرة قبل الطباعة أو التصدير.
            </p>
          </div>
          <span className="text-xs font-medium text-[#334155]">
            إجمالي الأصناف المشمولة:{' '}
            <strong className="tabular-nums text-[#0F172A]">{customRows.length}</strong>
          </span>
        </div>

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            <div>
              <label
                htmlFor="custom-report-title"
                className="block text-xs font-medium text-[#334155] mb-1"
              >
                عنوان التقرير المطبوع
              </label>
              <input
                id="custom-report-title"
                type="text"
                maxLength={120}
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                className="w-full h-9 px-3 text-sm bg-white border border-[#CBD5E1] rounded-md focus:outline-none focus:ring-2 focus:ring-[#172B4D]"
              />
            </div>

            <div>
              <label
                htmlFor="custom-report-mode"
                className="block text-xs font-medium text-[#334155] mb-1"
              >
                نوع التقرير (الأعمدة)
              </label>
              <select
                id="custom-report-mode"
                value={mode}
                onChange={(e) => setMode(e.target.value as PrintSheetMode)}
                className="w-full h-9 px-3 text-sm bg-white border border-[#CBD5E1] rounded-md focus:outline-none focus:ring-2 focus:ring-[#172B4D]"
              >
                {MODE_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="custom-report-model"
                className="block text-xs font-medium text-[#334155] mb-1"
              >
                الموديل
              </label>
              <select
                id="custom-report-model"
                value={modelFilter}
                onChange={(e) => setModelFilter(e.target.value)}
                className="w-full h-9 px-3 text-sm bg-white border border-[#CBD5E1] rounded-md focus:outline-none focus:ring-2 focus:ring-[#172B4D]"
              >
                <option value="all">جميع الموديلات</option>
                {availableModels.map((m) => (
                  <option key={m} value={m}>
                    موديل {m}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="custom-report-status"
                className="block text-xs font-medium text-[#334155] mb-1"
              >
                تصفية حسب الحالة
              </label>
              <select
                id="custom-report-status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
                className="w-full h-9 px-3 text-sm bg-white border border-[#CBD5E1] rounded-md focus:outline-none focus:ring-2 focus:ring-[#172B4D]"
              >
                {STATUS_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="custom-report-sort"
                className="block text-xs font-medium text-[#334155] mb-1"
              >
                ترتيب حسب (Sort)
              </label>
              <select
                id="custom-report-sort"
                value={sort.key}
                onChange={(e) =>
                  setSort((prev) => ({
                    key: e.target.value as SortKey,
                    direction: prev.direction,
                  }))
                }
                className="w-full h-9 px-3 text-sm bg-white border border-[#CBD5E1] rounded-md focus:outline-none focus:ring-2 focus:ring-[#172B4D]"
              >
                {SORT_FIELD_OPTIONS.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <span className="block text-xs font-medium text-[#334155] mb-1">
                اتجاه الترتيب
              </span>
              <div className="grid grid-cols-2 gap-1.5 h-9">
                <button
                  type="button"
                  aria-pressed={sort.direction === 'asc'}
                  onClick={() => setSort((prev) => ({ ...prev, direction: 'asc' }))}
                  className={`inline-flex items-center justify-center gap-1.5 text-xs font-medium rounded-md border transition-colors ${
                    sort.direction === 'asc'
                      ? 'bg-[#172B4D] text-white border-[#172B4D]'
                      : 'bg-white text-[#334155] border-[#CBD5E1] hover:bg-[#F8FAFC]'
                  }`}
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                  تصاعدي
                </button>
                <button
                  type="button"
                  aria-pressed={sort.direction === 'desc'}
                  onClick={() => setSort((prev) => ({ ...prev, direction: 'desc' }))}
                  className={`inline-flex items-center justify-center gap-1.5 text-xs font-medium rounded-md border transition-colors ${
                    sort.direction === 'desc'
                      ? 'bg-[#172B4D] text-white border-[#172B4D]'
                      : 'bg-white text-[#334155] border-[#CBD5E1] hover:bg-[#F8FAFC]'
                  }`}
                >
                  <ArrowDown className="w-3.5 h-3.5" />
                  تنازلي
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-4 text-xs text-[#334155]">
              <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includeHeader}
                  onChange={(e) => setIncludeHeader(e.target.checked)}
                  className="rounded border-[#CBD5E1]"
                />
                إظهار الترويسة والشعار
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includeSignatures}
                  onChange={(e) => setIncludeSignatures(e.target.checked)}
                  className="rounded border-[#CBD5E1]"
                />
                إظهار خانات التوقيعات
              </label>
              {mode === 'count' && (
                <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={blankCountSheet}
                    onChange={(e) => setBlankCountSheet(e.target.checked)}
                    className="rounded border-[#CBD5E1]"
                  />
                  طباعة خانات فارغة
                </label>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={customRows.length === 0}
                onClick={() => onDownloadReportHtml(buildCustomRequest(false), customRows)}
                title="تحميل ملف HTML جاهز للطباعة بدون إنترنت"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white text-[#334155] border border-[#CBD5E1] rounded-md hover:bg-[#F8FAFC] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                <FileDown className="w-3.5 h-3.5" />
                HTML للطباعة
              </button>
              <button
                type="button"
                disabled={customRows.length === 0}
                onClick={() => onExportReportExcel(buildCustomRequest(false), customRows)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white text-[#14532D] border border-[#CBD5E1] rounded-md hover:bg-[#F0FDF4] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Excel مرتّباً
              </button>
              <button
                type="button"
                disabled={customRows.length === 0 || downloadingKey === 'custom'}
                onClick={() =>
                  onDownloadReportPdf(buildCustomRequest(false), customRows, 'custom')
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#1E3A5F] text-white rounded-md hover:bg-[#172B4D] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                {downloadingKey === 'custom' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                {downloadingKey === 'custom' ? 'جارٍ التجهيز...' : 'تحميل PDF'}
              </button>
              <button
                type="button"
                disabled={customRows.length === 0}
                onClick={() => onOpenReport(buildCustomRequest(false))}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#172B4D] text-white rounded-md hover:bg-[#1E3A66] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                <Printer className="w-3.5 h-3.5" />
                معاينة وطباعة التقرير
              </button>
            </div>
          </div>

          {/* Live compact sample of sorted rows */}
          <div className="border border-[#E2E8F0] rounded-md overflow-hidden">
            <div className="px-3 py-2 bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] font-medium text-[#475569] flex items-center justify-between">
              <span>معاينة سريعة للترتيب (أول {previewRows.length} من أصل {customRows.length} صنف)</span>
              <span>مرتّب حسب: {getSortSummaryLabel(sort)}</span>
            </div>
            {previewRows.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#64748B]">
                لا توجد أصناف مطابقة لهذه التصفية حالياً.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-right border-collapse">
                  <thead>
                    <tr className="bg-[#EEF2F6] text-[#334155] border-b border-[#E2E8F0]">
                      <th className="py-2 px-2.5 text-center w-10">م</th>
                      <th className="py-2 px-2.5 text-center w-20">الكود</th>
                      <th className="py-2 px-3 text-right">اسم الصنف</th>
                      <th className="py-2 px-2 text-center w-16">الموديل</th>
                      <th className="py-2 px-2.5 text-center w-24">إجمالي المصنع</th>
                      <th className="py-2 px-2.5 text-center w-24">المنتج التام</th>
                      <th className="py-2 px-2.5 text-center w-28">المطلوب من المقصات</th>
                      <th className="py-2 px-2.5 text-center w-24">المتبقي</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0] bg-white">
                    {previewRows.map((row) => (
                      <tr key={row.id}>
                        <td className="py-1.5 px-2.5 text-center tabular-nums text-[#64748B]">
                          {row.order}
                        </td>
                        <td dir="ltr" className="py-1.5 px-2.5 text-center font-mono font-semibold text-[#172B4D]">
                          {row.code}
                        </td>
                        <td className="py-1.5 px-3 font-medium text-[#0F172A]">
                          {row.name}
                        </td>
                        <td className="py-1.5 px-2 text-center font-mono text-[#334155]">
                          {row.model}
                        </td>
                        <td dir="ltr" className="py-1.5 px-2.5 text-center tabular-nums font-semibold text-[#14532D]">
                          {formatNumber(row.factoryTotal)}
                        </td>
                        <td dir="ltr" className="py-1.5 px-2.5 text-center tabular-nums text-[#0F172A]">
                          {formatNumber(row.finished)}
                        </td>
                        <td dir="ltr" className="py-1.5 px-2.5 text-center tabular-nums font-medium text-[#0F172A]">
                          {formatNumber(row.requiredFromShears)}
                        </td>
                        <td dir="ltr" className="py-1.5 px-2.5 text-center tabular-nums text-[#0C4A6E]">
                          {formatNumber(row.cutRemaining)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
