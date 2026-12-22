import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { DEFAULT_SHEET_ID, DEFAULT_SHEET_META, createSeedItems } from '../data/seedItems';
import type {
  FactorySheetMeta,
  InventoryItem,
  SheetSnapshotRecord,
} from '../types/inventory';
import { sanitizeQuantity, toSafeDocumentId } from '../utils/calculations';
import { isSafeLogoDataUrl, sanitizeCompanyName } from '../utils/branding';

const LOCAL_ITEMS_KEY = 'factory_balance_items_v1';
const LOCAL_META_KEY = 'factory_balance_meta_v1';
const LOCAL_SNAPSHOTS_KEY = 'factory_balance_snapshots_v1';
const LOCAL_COMPANY_LOGO_KEY = 'factory_balance_company_logo_v1';

export interface LocalWorkspaceState {
  meta: FactorySheetMeta;
  items: InventoryItem[];
  snapshots: SheetSnapshotRecord[];
}

export function loadLocalWorkspace(): LocalWorkspaceState {
  try {
    const rawItems = localStorage.getItem(LOCAL_ITEMS_KEY);
    const rawMeta = localStorage.getItem(LOCAL_META_KEY);
    const rawSnapshots = localStorage.getItem(LOCAL_SNAPSHOTS_KEY);

    const parsedItems = rawItems ? (JSON.parse(rawItems) as InventoryItem[]) : null;
    const parsedMeta = rawMeta ? (JSON.parse(rawMeta) as FactorySheetMeta) : null;
    const parsedSnapshots = rawSnapshots
      ? (JSON.parse(rawSnapshots) as SheetSnapshotRecord[])
      : [];

    return {
      meta: parsedMeta?.id ? parsedMeta : { ...DEFAULT_SHEET_META },
      items:
        Array.isArray(parsedItems) && parsedItems.length > 0
          ? parsedItems
          : createSeedItems(),
      snapshots: Array.isArray(parsedSnapshots) ? parsedSnapshots : [],
    };
  } catch {
    return {
      meta: { ...DEFAULT_SHEET_META },
      items: createSeedItems(),
      snapshots: [],
    };
  }
}

export function saveLocalItems(items: InventoryItem[]): void {
  try {
    localStorage.setItem(LOCAL_ITEMS_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

export function saveLocalMeta(meta: FactorySheetMeta): void {
  try {
    localStorage.setItem(LOCAL_META_KEY, JSON.stringify(meta));
  } catch {
    // Ignore storage quota errors
  }
}

export function saveLocalSnapshots(snapshots: SheetSnapshotRecord[]): void {
  try {
    localStorage.setItem(LOCAL_SNAPSHOTS_KEY, JSON.stringify(snapshots));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadLocalCompanyLogo(): string | null {
  try {
    const raw = localStorage.getItem(LOCAL_COMPANY_LOGO_KEY);
    return isSafeLogoDataUrl(raw) ? raw : null;
  } catch {
    return null;
  }
}

export function saveLocalCompanyLogo(dataUrl: string | null): void {
  try {
    if (!dataUrl || !isSafeLogoDataUrl(dataUrl)) {
      localStorage.removeItem(LOCAL_COMPANY_LOGO_KEY);
    } else {
      localStorage.setItem(LOCAL_COMPANY_LOGO_KEY, dataUrl);
    }
  } catch {
    // Ignore storage quota errors
  }
}

function toFirestoreItemFields(item: InventoryItem) {
  const payload: Record<string, string | number> = {
    order: sanitizeQuantity(item.order),
    code: item.code.trim().slice(0, 32) || item.id,
    name: item.name.trim().slice(0, 120) || 'صنف',
    model: item.model.trim().slice(0, 32),
    shears: sanitizeQuantity(item.shears),
    pressRear1: sanitizeQuantity(item.pressRear1),
    pressMain: sanitizeQuantity(item.pressMain),
    mid1: sanitizeQuantity(item.mid1),
    welding: sanitizeQuantity(item.welding),
    mid2: sanitizeQuantity(item.mid2),
    surface: sanitizeQuantity(item.surface),
    finalAssembly: sanitizeQuantity(item.finalAssembly),
    finished: sanitizeQuantity(item.finished),
    dailySupply: sanitizeQuantity(item.dailySupply),
    cutDone: sanitizeQuantity(item.cutDone),
    notes: (item.notes ?? '').trim().slice(0, 300),
  };

  const countFields = [
    'countShears',
    'countPressRear1',
    'countPressMain',
    'countMid1',
    'countWelding',
    'countMid2',
    'countSurface',
    'countFinalAssembly',
    'countFinished',
  ] as const;

  for (const key of countFields) {
    const val = item[key];
    if (typeof val === 'number' && Number.isFinite(val)) {
      payload[key] = sanitizeQuantity(val);
    }
  }
  return payload;
}

function fromFirestoreItemDoc(id: string, data: Record<string, unknown>): InventoryItem {
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
  const optNum = (v: unknown) =>
    typeof v === 'number' && Number.isFinite(v) ? v : null;
  return {
    id,
    order: num(data.order),
    code: typeof data.code === 'string' ? data.code : id,
    name: typeof data.name === 'string' ? data.name : '',
    model: typeof data.model === 'string' ? data.model : '',
    shears: num(data.shears),
    pressRear1: num(data.pressRear1),
    pressMain: num(data.pressMain),
    mid1: num(data.mid1),
    welding: num(data.welding),
    mid2: num(data.mid2),
    surface: num(data.surface),
    finalAssembly: num(data.finalAssembly),
    finished: num(data.finished),
    dailySupply: num(data.dailySupply),
    cutDone: num(data.cutDone),
    countShears: optNum(data.countShears),
    countPressRear1: optNum(data.countPressRear1),
    countPressMain: optNum(data.countPressMain),
    countMid1: optNum(data.countMid1),
    countWelding: optNum(data.countWelding),
    countMid2: optNum(data.countMid2),
    countSurface: optNum(data.countSurface),
    countFinalAssembly: optNum(data.countFinalAssembly),
    countFinished: optNum(data.countFinished),
    notes: typeof data.notes === 'string' ? data.notes : '',
  };
}

export async function loadOrSeedCloudWorkspace(
  userId: string,
  fallbackLocal: LocalWorkspaceState,
): Promise<LocalWorkspaceState> {
  const sheetPath = `users/${userId}/sheets/${DEFAULT_SHEET_ID}`;
  const sheetRef = doc(db, 'users', userId, 'sheets', DEFAULT_SHEET_ID);

  let sheetSnap;
  try {
    sheetSnap = await getDoc(sheetRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, sheetPath);
  }

  if (!sheetSnap.exists()) {
    try {
      await setDoc(sheetRef, {
        id: DEFAULT_SHEET_ID,
        ownerId: userId,
        companyName: sanitizeCompanyName(fallbackLocal.meta.companyName),
        title: fallbackLocal.meta.title.trim().slice(0, 120) || DEFAULT_SHEET_META.title,
        subtitle: fallbackLocal.meta.subtitle.trim().slice(0, 200),
        department: fallbackLocal.meta.department.trim().slice(0, 100),
        notes: fallbackLocal.meta.notes.trim().slice(0, 500),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, sheetPath);
    }

    // Batch write current items (max 500 per batch; 78 fits cleanly in one batch)
    const itemsPath = `users/${userId}/sheets/${DEFAULT_SHEET_ID}/items`;
    try {
      const batch = writeBatch(db);
      for (const item of fallbackLocal.items) {
        const safeId = toSafeDocumentId(item.id || item.code);
        const itemRef = doc(
          db,
          'users',
          userId,
          'sheets',
          DEFAULT_SHEET_ID,
          'items',
          safeId,
        );
        batch.set(itemRef, {
          id: safeId,
          ownerId: userId,
          sheetId: DEFAULT_SHEET_ID,
          ...toFirestoreItemFields(item),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, itemsPath);
    }

    return fallbackLocal;
  }

  const sheetData = sheetSnap.data() as Record<string, unknown>;
  const meta: FactorySheetMeta = {
    id: DEFAULT_SHEET_ID,
    companyName: sanitizeCompanyName(sheetData.companyName),
    title:
      typeof sheetData.title === 'string'
        ? sheetData.title
        : DEFAULT_SHEET_META.title,
    subtitle: typeof sheetData.subtitle === 'string' ? sheetData.subtitle : '',
    department:
      typeof sheetData.department === 'string'
        ? sheetData.department
        : DEFAULT_SHEET_META.department,
    notes: typeof sheetData.notes === 'string' ? sheetData.notes : '',
    updatedAtIso: new Date().toISOString(),
  };

  const itemsPath = `users/${userId}/sheets/${DEFAULT_SHEET_ID}/items`;
  let items: InventoryItem[] = [];
  try {
    const q = query(
      collection(db, 'users', userId, 'sheets', DEFAULT_SHEET_ID, 'items'),
      where('ownerId', '==', userId),
      orderBy('order', 'asc'),
      limit(300),
    );
    const snap = await getDocs(q);
    items = snap.docs.map((d) =>
      fromFirestoreItemDoc(d.id, d.data() as Record<string, unknown>),
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, itemsPath);
  }

  const snapshotsPath = `users/${userId}/sheets/${DEFAULT_SHEET_ID}/snapshots`;
  let snapshots: SheetSnapshotRecord[] = [];
  try {
    const sq = query(
      collection(db, 'users', userId, 'sheets', DEFAULT_SHEET_ID, 'snapshots'),
      where('ownerId', '==', userId),
      orderBy('createdAt', 'desc'),
      limit(50),
    );
    const snap = await getDocs(sq);
    snapshots = snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      const createdAtVal = data.createdAt as { toDate?: () => Date } | undefined;
      return {
        id: d.id,
        label: typeof data.label === 'string' ? data.label : 'نسخة محفوظة',
        note: typeof data.note === 'string' ? data.note : '',
        createdAtIso: createdAtVal?.toDate
          ? createdAtVal.toDate().toISOString()
          : new Date().toISOString(),
        itemCount: typeof data.itemCount === 'number' ? data.itemCount : 0,
        totalStock: typeof data.totalStock === 'number' ? data.totalStock : 0,
        totalDailySupply:
          typeof data.totalDailySupply === 'number' ? data.totalDailySupply : 0,
        totalRequiredShears:
          typeof data.totalRequiredShears === 'number'
            ? data.totalRequiredShears
            : 0,
        totalCutDone: typeof data.totalCutDone === 'number' ? data.totalCutDone : 0,
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, snapshotsPath);
  }

  return {
    meta,
    items: items.length > 0 ? items : fallbackLocal.items,
    snapshots,
  };
}

export async function updateCloudMeta(
  userId: string,
  meta: FactorySheetMeta,
): Promise<void> {
  const path = `users/${userId}/sheets/${DEFAULT_SHEET_ID}`;
  try {
    await updateDoc(doc(db, 'users', userId, 'sheets', DEFAULT_SHEET_ID), {
      companyName: sanitizeCompanyName(meta.companyName),
      title: meta.title.trim().slice(0, 120) || DEFAULT_SHEET_META.title,
      subtitle: meta.subtitle.trim().slice(0, 200),
      department: meta.department.trim().slice(0, 100),
      notes: meta.notes.trim().slice(0, 500),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function upsertCloudItem(
  userId: string,
  item: InventoryItem,
  isNew: boolean,
): Promise<void> {
  const safeId = toSafeDocumentId(item.id || item.code);
  const path = `users/${userId}/sheets/${DEFAULT_SHEET_ID}/items/${safeId}`;
  const ref = doc(db, 'users', userId, 'sheets', DEFAULT_SHEET_ID, 'items', safeId);
  try {
    if (isNew) {
      await setDoc(ref, {
        id: safeId,
        ownerId: userId,
        sheetId: DEFAULT_SHEET_ID,
        ...toFirestoreItemFields(item),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        ...toFirestoreItemFields(item),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(
      err,
      isNew ? OperationType.CREATE : OperationType.UPDATE,
      path,
    );
  }
}

export async function deleteCloudItem(userId: string, itemId: string): Promise<void> {
  const safeId = toSafeDocumentId(itemId);
  const path = `users/${userId}/sheets/${DEFAULT_SHEET_ID}/items/${safeId}`;
  try {
    await deleteDoc(
      doc(db, 'users', userId, 'sheets', DEFAULT_SHEET_ID, 'items', safeId),
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function replaceAllCloudItems(
  userId: string,
  items: InventoryItem[],
  previousItemIds: string[],
): Promise<void> {
  const path = `users/${userId}/sheets/${DEFAULT_SHEET_ID}/items`;
  try {
    const batch = writeBatch(db);
    const keepIds = new Set(items.map((i) => toSafeDocumentId(i.id || i.code)));
    for (const oldId of previousItemIds) {
      const safeOld = toSafeDocumentId(oldId);
      if (!keepIds.has(safeOld)) {
        batch.delete(
          doc(db, 'users', userId, 'sheets', DEFAULT_SHEET_ID, 'items', safeOld),
        );
      }
    }
    for (const item of items) {
      const safeId = toSafeDocumentId(item.id || item.code);
      const ref = doc(
        db,
        'users',
        userId,
        'sheets',
        DEFAULT_SHEET_ID,
        'items',
        safeId,
      );
      batch.set(ref, {
        id: safeId,
        ownerId: userId,
        sheetId: DEFAULT_SHEET_ID,
        ...toFirestoreItemFields(item),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function createCloudSnapshot(
  userId: string,
  snapshot: SheetSnapshotRecord,
): Promise<void> {
  const safeId = toSafeDocumentId(snapshot.id);
  const path = `users/${userId}/sheets/${DEFAULT_SHEET_ID}/snapshots/${safeId}`;
  try {
    await setDoc(
      doc(db, 'users', userId, 'sheets', DEFAULT_SHEET_ID, 'snapshots', safeId),
      {
        id: safeId,
        ownerId: userId,
        sheetId: DEFAULT_SHEET_ID,
        label: snapshot.label.trim().slice(0, 120) || 'نسخة محفوظة',
        note: snapshot.note.trim().slice(0, 300),
        itemCount: sanitizeQuantity(snapshot.itemCount),
        totalStock: sanitizeQuantity(snapshot.totalStock),
        totalDailySupply: sanitizeQuantity(snapshot.totalDailySupply),
        totalRequiredShears: sanitizeQuantity(snapshot.totalRequiredShears),
        totalCutDone: sanitizeQuantity(snapshot.totalCutDone),
        createdAt: serverTimestamp(),
      },
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deleteCloudSnapshot(
  userId: string,
  snapshotId: string,
): Promise<void> {
  const safeId = toSafeDocumentId(snapshotId);
  const path = `users/${userId}/sheets/${DEFAULT_SHEET_ID}/snapshots/${safeId}`;
  try {
    await deleteDoc(
      doc(db, 'users', userId, 'sheets', DEFAULT_SHEET_ID, 'snapshots', safeId),
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
