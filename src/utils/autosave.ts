import type { FactorySheetMeta, InventoryItem } from '../types/inventory';

export type AutoSaveState =
  | 'idle'
  | 'saving'
  | 'saved_local'
  | 'saved_cloud'
  | 'cloud_error';

export const CLOUD_AUTOSAVE_DEBOUNCE_MS = 1000;
export const SETTINGS_AUTOSAVE_DEBOUNCE_MS = 450;

const ITEM_COMPARED_KEYS: readonly (keyof InventoryItem)[] = [
  'order',
  'code',
  'name',
  'model',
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
  'cutDone',
  'countShears',
  'countPressRear1',
  'countPressMain',
  'countMid1',
  'countWelding',
  'countMid2',
  'countSurface',
  'countFinalAssembly',
  'countFinished',
  'notes',
];

export function hasMetaChanged(
  a: FactorySheetMeta,
  b: FactorySheetMeta,
): boolean {
  return (
    (a.companyName ?? '') !== (b.companyName ?? '') ||
    a.title !== b.title ||
    a.subtitle !== b.subtitle ||
    a.department !== b.department ||
    a.notes !== b.notes
  );
}

export function hasItemChanged(a: InventoryItem, b: InventoryItem): boolean {
  for (const key of ITEM_COMPARED_KEYS) {
    const valA = a[key] ?? null;
    const valB = b[key] ?? null;
    if (valA !== valB) return true;
  }
  return false;
}

export function formatSavedTime(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(date);
  } catch {
    const hh = String(date.getHours()).padStart(2, '0');
    const mm = String(date.getMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  }
}

export function getAutoSaveMessage(state: AutoSaveState): string {
  switch (state) {
    case 'saving':
      return 'جارٍ الحفظ التلقائي...';
    case 'saved_cloud':
      return 'حُفظ تلقائياً';
    case 'saved_local':
      return 'حُفظ تلقائياً على الجهاز';
    case 'cloud_error':
      return 'حُفظ محلياً — تعذرت المزامنة';
    case 'idle':
    default:
      return 'الحفظ التلقائي مفعّل';
  }
}

export function queuePendingId(
  pending: ReadonlySet<string>,
  id: string,
): Set<string> {
  const next = new Set(pending);
  if (id) next.add(id);
  return next;
}

export function clearSyncedIds(
  pending: ReadonlySet<string>,
  syncedIds: Iterable<string>,
): Set<string> {
  const next = new Set(pending);
  for (const id of syncedIds) {
    next.delete(id);
  }
  return next;
}
