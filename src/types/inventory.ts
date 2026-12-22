export type SheetTabId = 'balance' | 'cutting' | 'count' | 'overview' | 'reports';

export type StatusFilter = 'all' | 'deficit' | 'surplus' | 'zero' | 'cut_active';

export type SortDirection = 'asc' | 'desc';

export type SortKey =
  | 'order'
  | 'code'
  | 'name'
  | 'model'
  | StageKey
  | 'factoryTotal'
  | 'dailySupply'
  | 'requiredFromShears'
  | 'requiredFromPresses'
  | 'requiredFromWelding'
  | 'cutDone'
  | 'cutRemaining';

export interface SortConfig {
  key: SortKey;
  direction: SortDirection;
}

export type StageKey =
  | 'shears'
  | 'pressRear1'
  | 'pressMain'
  | 'mid1'
  | 'welding'
  | 'mid2'
  | 'surface'
  | 'finalAssembly'
  | 'finished';

export type CountStageKey =
  | 'countShears'
  | 'countPressRear1'
  | 'countPressMain'
  | 'countMid1'
  | 'countWelding'
  | 'countMid2'
  | 'countSurface'
  | 'countFinalAssembly'
  | 'countFinished';

export interface StageDefinition {
  key: StageKey;
  countKey: CountStageKey;
  label: string;
  shortLabel: string;
}

export const STAGE_DEFINITIONS: readonly StageDefinition[] = [
  { key: 'shears', countKey: 'countShears', label: 'المقصات', shortLabel: 'المقصات' },
  { key: 'pressRear1', countKey: 'countPressRear1', label: 'مكابس 1 الخلفية', shortLabel: 'مكابس 1' },
  { key: 'pressMain', countKey: 'countPressMain', label: 'مكابس الرئيسية', shortLabel: 'الرئيسية' },
  { key: 'mid1', countKey: 'countMid1', label: 'وسيط 1', shortLabel: 'وسيط 1' },
  { key: 'welding', countKey: 'countWelding', label: 'اللحام', shortLabel: 'اللحام' },
  { key: 'mid2', countKey: 'countMid2', label: 'وسيط 2', shortLabel: 'وسيط 2' },
  { key: 'surface', countKey: 'countSurface', label: 'المعاملات السطحية', shortLabel: 'السطحية' },
  { key: 'finalAssembly', countKey: 'countFinalAssembly', label: 'التجميع النهائي', shortLabel: 'التجميع' },
  { key: 'finished', countKey: 'countFinished', label: 'المنتج التام', shortLabel: 'التام' },
] as const;

export interface FactorySheetMeta {
  id: string;
  companyName?: string;
  title: string;
  subtitle: string;
  department: string;
  notes: string;
  updatedAtIso: string;
}

export interface InventoryItem {
  id: string;
  order: number;
  code: string;
  name: string;
  model: string;
  shears: number;
  pressRear1: number;
  pressMain: number;
  mid1: number;
  welding: number;
  mid2: number;
  surface: number;
  finalAssembly: number;
  finished: number;
  dailySupply: number;
  cutDone: number;
  countShears?: number | null;
  countPressRear1?: number | null;
  countPressMain?: number | null;
  countMid1?: number | null;
  countWelding?: number | null;
  countMid2?: number | null;
  countSurface?: number | null;
  countFinalAssembly?: number | null;
  countFinished?: number | null;
  notes: string;
}

export interface ComputedInventoryItem extends InventoryItem {
  factoryTotal: number;
  requiredFromShears: number;
  requiredFromPresses: number;
  requiredFromWelding: number;
  cutRemaining: number;
}

export interface SheetSummary {
  itemCount: number;
  totalStock: number;
  totalDailySupply: number;
  totalRequiredShears: number;
  totalRequiredPresses: number;
  totalRequiredWelding: number;
  totalCutDone: number;
  totalCutRemaining: number;
  deficitItemCount: number;
  zeroStockCount: number;
  stageTotals: Record<StageKey, number>;
  modelStats: Array<{
    model: string;
    itemCount: number;
    totalStock: number;
    finished: number;
    welding: number;
    presses: number;
    deficitCount: number;
  }>;
}

export interface SheetSnapshotRecord {
  id: string;
  label: string;
  note: string;
  createdAtIso: string;
  itemCount: number;
  totalStock: number;
  totalDailySupply: number;
  totalRequiredShears: number;
  totalCutDone: number;
  /** Present for locally stored snapshots so the user can restore exact rows. */
  items?: InventoryItem[];
}

export type EditableNumericField =
  | StageKey
  | CountStageKey
  | 'dailySupply'
  | 'cutDone';

export type PrintSheetMode = 'balance' | 'balance_with_cutting' | 'cutting' | 'count' | 'summary';

export type PageOrientation = 'portrait' | 'landscape';

