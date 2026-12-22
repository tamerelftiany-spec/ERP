import type {
  ComputedInventoryItem,
  InventoryItem,
  SheetSummary,
  StageKey,
} from '../types/inventory';

export const MAX_QTY = 100_000_000;
export const MIN_QTY = -100_000_000;

/**
 * Clamp and sanitize a numeric input value into a safe finite integer/decimal
 * within the Firestore security rule bounds.
 */
export function sanitizeQuantity(raw: string | number | null | undefined): number {
  if (raw === null || raw === undefined) return 0;
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) return 0;
    return Math.max(MIN_QTY, Math.min(MAX_QTY, Math.round(raw)));
  }
  const normalized = raw
    .trim()
    // Convert Eastern Arabic-Indic digits (٠-٩) to Western digits
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[٫]/g, '.')
    .replace(/[,،٬\s]/g, '');
  if (normalized === '' || normalized === '-') return 0;
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed)) return 0;
  return Math.max(MIN_QTY, Math.min(MAX_QTY, Math.round(parsed)));
}

/**
 * Parse an optional shop-floor count cell where empty string means null (blank for print).
 */
export function parseOptionalCount(raw: string | number | null | undefined): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'string' && raw.trim() === '') return null;
  return sanitizeQuantity(raw);
}

/**
 * Compute all derived spreadsheet columns for a single factory row.
 * Formulas verified against all 78 rows of the attached factory PDF:
 * - إجمالي المصنع = sum of all 9 manufacturing stages
 * - المطلوب تصنيعه من المقصات = متبقي توريد لليوم - إجمالي المصنع
 * - المطلوب من المكابس = المطلوب تصنيعه من المقصات + المقصات
 * - المطلوب من اللحام = المطلوب من المكابس + مكابس 1 الخلفية + مكابس الرئيسية + وسيط 1
 * - المتبقي (متابعة التقطيع) = المطلوب تصنيعه من المقصات - ما تم تقطيعه
 */
export function computeRow(item: InventoryItem): ComputedInventoryItem {
  const factoryTotal =
    item.shears +
    item.pressRear1 +
    item.pressMain +
    item.mid1 +
    item.welding +
    item.mid2 +
    item.surface +
    item.finalAssembly +
    item.finished;

  const requiredFromShears = item.dailySupply - factoryTotal;
  const requiredFromPresses = requiredFromShears + item.shears;
  const requiredFromWelding =
    requiredFromPresses + item.pressRear1 + item.pressMain + item.mid1;
  const cutRemaining = requiredFromShears - item.cutDone;

  return {
    ...item,
    factoryTotal,
    requiredFromShears,
    requiredFromPresses,
    requiredFromWelding,
    cutRemaining,
  };
}

export function computeAllRows(items: InventoryItem[]): ComputedInventoryItem[] {
  return items.map(computeRow);
}

export function computeSummary(rows: ComputedInventoryItem[]): SheetSummary {
  const stageTotals: Record<StageKey, number> = {
    shears: 0,
    pressRear1: 0,
    pressMain: 0,
    mid1: 0,
    welding: 0,
    mid2: 0,
    surface: 0,
    finalAssembly: 0,
    finished: 0,
  };

  let totalStock = 0;
  let totalDailySupply = 0;
  let totalRequiredShears = 0;
  let totalRequiredPresses = 0;
  let totalRequiredWelding = 0;
  let totalCutDone = 0;
  let totalCutRemaining = 0;
  let deficitItemCount = 0;
  let zeroStockCount = 0;

  const modelMap = new Map<
    string,
    {
      model: string;
      itemCount: number;
      totalStock: number;
      finished: number;
      welding: number;
      presses: number;
      deficitCount: number;
    }
  >();

  for (const row of rows) {
    stageTotals.shears += row.shears;
    stageTotals.pressRear1 += row.pressRear1;
    stageTotals.pressMain += row.pressMain;
    stageTotals.mid1 += row.mid1;
    stageTotals.welding += row.welding;
    stageTotals.mid2 += row.mid2;
    stageTotals.surface += row.surface;
    stageTotals.finalAssembly += row.finalAssembly;
    stageTotals.finished += row.finished;

    totalStock += row.factoryTotal;
    totalDailySupply += row.dailySupply;
    totalRequiredShears += row.requiredFromShears;
    totalRequiredPresses += row.requiredFromPresses;
    totalRequiredWelding += row.requiredFromWelding;
    totalCutDone += row.cutDone;
    totalCutRemaining += row.cutRemaining;

    if (row.requiredFromShears > 0) deficitItemCount += 1;
    if (row.factoryTotal === 0) zeroStockCount += 1;

    const modelKey = row.model.trim() || 'غير محدد';
    const existing = modelMap.get(modelKey) ?? {
      model: modelKey,
      itemCount: 0,
      totalStock: 0,
      finished: 0,
      welding: 0,
      presses: 0,
      deficitCount: 0,
    };
    existing.itemCount += 1;
    existing.totalStock += row.factoryTotal;
    existing.finished += row.finished;
    existing.welding += row.welding;
    existing.presses += row.pressRear1 + row.pressMain;
    if (row.requiredFromShears > 0) existing.deficitCount += 1;
    modelMap.set(modelKey, existing);
  }

  return {
    itemCount: rows.length,
    totalStock,
    totalDailySupply,
    totalRequiredShears,
    totalRequiredPresses,
    totalRequiredWelding,
    totalCutDone,
    totalCutRemaining,
    deficitItemCount,
    zeroStockCount,
    stageTotals,
    modelStats: Array.from(modelMap.values()).sort((a, b) =>
      a.model.localeCompare(b.model, 'en'),
    ),
  };
}

export function filterRows(
  rows: ComputedInventoryItem[],
  options: {
    search: string;
    model: string;
    status: 'all' | 'deficit' | 'surplus' | 'zero' | 'cut_active';
  },
): ComputedInventoryItem[] {
  const q = options.search.trim().toLowerCase();
  return rows.filter((row) => {
    if (options.model !== 'all' && row.model !== options.model) {
      return false;
    }
    if (options.status === 'deficit' && row.requiredFromShears <= 0) {
      return false;
    }
    if (options.status === 'surplus' && row.requiredFromShears >= 0) {
      return false;
    }
    if (options.status === 'zero' && row.factoryTotal !== 0) {
      return false;
    }
    if (options.status === 'cut_active' && row.cutDone === 0) {
      return false;
    }
    if (q) {
      const hay = `${row.order} ${row.code} ${row.name} ${row.model} ${row.notes}`.toLowerCase();
      return hay.includes(q);
    }
    return true;
  });
}

export function formatNumber(val: number): string {
  return new Intl.NumberFormat('en-US').format(val);
}

export function toSafeDocumentId(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  return cleaned || `item_${Date.now()}`;
}

export function validateItemInput(input: {
  code: string;
  name: string;
  model: string;
  notes?: string;
}): { ok: boolean; error?: string } {
  const code = input.code.trim();
  const name = input.name.trim();
  const model = input.model.trim();
  if (!code) return { ok: false, error: 'كود الصنف مطلوب.' };
  if (code.length > 32) return { ok: false, error: 'كود الصنف يجب ألا يتجاوز 32 حرفاً.' };
  if (!name) return { ok: false, error: 'اسم الصنف مطلوب.' };
  if (name.length > 120) return { ok: false, error: 'اسم الصنف يجب ألا يتجاوز 120 حرفاً.' };
  if (model.length > 32) return { ok: false, error: 'الموديل يجب ألا يتجاوز 32 حرفاً.' };
  if ((input.notes ?? '').length > 300) {
    return { ok: false, error: 'الملاحظات يجب ألا تتجاوز 300 حرف.' };
  }
  return { ok: true };
}
