import type {
  ComputedInventoryItem,
  PrintSheetMode,
  SortConfig,
  SortDirection,
  SortKey,
  StatusFilter,
} from '../types/inventory';

export const DEFAULT_SORT: SortConfig = {
  key: 'order',
  direction: 'asc',
};

export interface SortFieldOption {
  key: SortKey;
  label: string;
  isNumeric: boolean;
}

export const SORT_FIELD_OPTIONS: readonly SortFieldOption[] = [
  { key: 'order', label: 'الترتيب الأصلي (م)', isNumeric: true },
  { key: 'code', label: 'كود الصنف', isNumeric: false },
  { key: 'name', label: 'اسم الصنف', isNumeric: false },
  { key: 'model', label: 'الموديل', isNumeric: false },
  { key: 'shears', label: 'المقصات', isNumeric: true },
  { key: 'pressRear1', label: 'مكابس 1 الخلفية', isNumeric: true },
  { key: 'pressMain', label: 'مكابس الرئيسية', isNumeric: true },
  { key: 'mid1', label: 'وسيط 1', isNumeric: true },
  { key: 'welding', label: 'اللحام', isNumeric: true },
  { key: 'mid2', label: 'وسيط 2', isNumeric: true },
  { key: 'surface', label: 'المعاملات السطحية', isNumeric: true },
  { key: 'finalAssembly', label: 'التجميع النهائي', isNumeric: true },
  { key: 'finished', label: 'المنتج التام', isNumeric: true },
  { key: 'factoryTotal', label: 'إجمالي المصنع', isNumeric: true },
  { key: 'dailySupply', label: 'متبقي توريد لليوم', isNumeric: true },
  { key: 'requiredFromShears', label: 'المطلوب من المقصات', isNumeric: true },
  { key: 'requiredFromPresses', label: 'المطلوب من المكابس', isNumeric: true },
  { key: 'requiredFromWelding', label: 'المطلوب من اللحام', isNumeric: true },
  { key: 'cutDone', label: 'ما تم تقطيعه', isNumeric: true },
  { key: 'cutRemaining', label: 'المتبقي (التقطيع)', isNumeric: true },
] as const;

export function getSortFieldLabel(key: SortKey): string {
  return SORT_FIELD_OPTIONS.find((opt) => opt.key === key)?.label ?? 'الترتيب الأصلي (م)';
}

export function getSortSummaryLabel(sort: SortConfig): string {
  const fieldLabel = getSortFieldLabel(sort.key);
  const dirLabel = sort.direction === 'asc' ? 'تصاعدي' : 'تنازلي';
  return `${fieldLabel} (${dirLabel})`;
}

/**
 * Returns the next sort config when clicking a column header.
 * Text fields start ascending; numeric fields default to descending (except order).
 */
export function toggleSortConfig(current: SortConfig, clickedKey: SortKey): SortConfig {
  if (current.key === clickedKey) {
    return {
      key: clickedKey,
      direction: current.direction === 'asc' ? 'desc' : 'asc',
    };
  }
  const meta = SORT_FIELD_OPTIONS.find((opt) => opt.key === clickedKey);
  const defaultDir: SortDirection =
    clickedKey === 'order' || !meta?.isNumeric ? 'asc' : 'desc';
  return { key: clickedKey, direction: defaultDir };
}

/**
 * Pure stable sort across all factory inventory columns.
 * Uses natural alphanumeric sorting for codes (NH2 before NH10) and Arabic collation for names.
 */
export function sortRows(
  rows: readonly ComputedInventoryItem[],
  sort: SortConfig,
): ComputedInventoryItem[] {
  const factor = sort.direction === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    let cmp = 0;
    switch (sort.key) {
      case 'code':
        cmp = a.code.localeCompare(b.code, 'en', { numeric: true, sensitivity: 'base' });
        break;
      case 'name':
        cmp = a.name.localeCompare(b.name, 'ar', { numeric: true, sensitivity: 'base' });
        break;
      case 'model':
        cmp = a.model.localeCompare(b.model, 'en', { numeric: true, sensitivity: 'base' });
        break;
      default: {
        const av = Number(a[sort.key] ?? 0);
        const bv = Number(b[sort.key] ?? 0);
        cmp = av - bv;
        break;
      }
    }
    if (cmp !== 0) return cmp * factor;
    // Stable tie-breaker by original PDF row order
    return a.order - b.order;
  });
}

export interface ReportPreset {
  id: string;
  title: string;
  description: string;
  mode: PrintSheetMode;
  status: StatusFilter;
  sort: SortConfig;
  blankCountSheet?: boolean;
  includeSignatures?: boolean;
}

export const REPORT_PRESETS: readonly ReportPreset[] = [
  {
    id: 'full_balance',
    title: 'تقرير رصيد المصنع الكامل',
    description: 'كافة الأصناف عبر المراحل الإنتاجية التسع مع معادلات المطلوب للتصنيع.',
    mode: 'balance',
    status: 'all',
    sort: { key: 'order', direction: 'asc' },
    includeSignatures: true,
  },
  {
    id: 'balance_with_cutting',
    title: 'تقرير الرصيد والتقطيع الشامل',
    description: 'الرصيد الكامل مضافاً إليه عمودا ما تم تقطيعه والمتبقي لكل صنف.',
    mode: 'balance_with_cutting',
    status: 'all',
    sort: { key: 'order', direction: 'asc' },
    includeSignatures: true,
  },
  {
    id: 'deficit_priority',
    title: 'تقرير أولويات العجز للتصنيع',
    description: 'الأصناف التي بها عجز فقط، مرتبة من الأكبر احتياجاً من المقصات.',
    mode: 'balance',
    status: 'deficit',
    sort: { key: 'requiredFromShears', direction: 'desc' },
    includeSignatures: true,
  },
  {
    id: 'cutting_tracker',
    title: 'تقرير متابعة التقطيع (المقصات)',
    description: 'كشف مخصص لقسم المقصات مرتب حسب أعلى كمية متبقية للتقطيع.',
    mode: 'cutting',
    status: 'all',
    sort: { key: 'cutRemaining', direction: 'desc' },
    includeSignatures: true,
  },
  {
    id: 'finished_ranking',
    title: 'تقرير أرصدة المنتج التام',
    description: 'مرتب تنازلياً حسب كمية المنتج التام الجاهز للشحن أو التسليم.',
    mode: 'balance',
    status: 'all',
    sort: { key: 'finished', direction: 'desc' },
    includeSignatures: true,
  },
  {
    id: 'highest_stock',
    title: 'تقرير أعلى الأصناف رصيداً',
    description: 'مراجعة تركّز المخزون عبر المصنع مرتباً من الأعلى إجمالاً.',
    mode: 'balance',
    status: 'all',
    sort: { key: 'factoryTotal', direction: 'desc' },
    includeSignatures: true,
  },
  {
    id: 'zero_stock',
    title: 'تقرير الأصناف ذات الرصيد الصفري',
    description: 'حصر سريع للأصناف التي لا يتوفر لها أي رصيد بأي مرحلة.',
    mode: 'balance',
    status: 'zero',
    sort: { key: 'code', direction: 'asc' },
    includeSignatures: true,
  },
  {
    id: 'blank_count',
    title: 'نموذج جرد ميداني فارغ',
    description: 'ورقة جرد جاهزة للطباعة والكتابة اليدوية في عنابر الإنتاج.',
    mode: 'count',
    status: 'all',
    sort: { key: 'order', direction: 'asc' },
    blankCountSheet: true,
    includeSignatures: true,
  },
  {
    id: 'model_summary',
    title: 'تقرير ملخص الموديلات والمراحل',
    description: 'ملخص تنفيذي يوضح إجماليات كل مرحلة ومقارنة الموديلات.',
    mode: 'summary',
    status: 'all',
    sort: { key: 'order', direction: 'asc' },
    includeSignatures: true,
  },
] as const;
