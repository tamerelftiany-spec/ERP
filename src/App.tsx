import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Building2,
  Check,
  Cloud,
  Columns2,
  FileSpreadsheet,
  History,
  Loader2,
  LogOut,
  Plus,
  Printer,
  Search,
  Settings2,
  Undo2,
} from 'lucide-react';
import { auth, googleProvider } from './lib/firebase';
import { createSeedItems, DEFAULT_SHEET_META } from './data/seedItems';
import {
  STAGE_DEFINITIONS,
  type ComputedInventoryItem,
  type EditableNumericField,
  type FactorySheetMeta,
  type InventoryItem,
  type PageOrientation,
  type SheetSnapshotRecord,
  type SheetTabId,
  type SortConfig,
  type SortKey,
  type StatusFilter,
} from './types/inventory';
import {
  computeAllRows,
  computeSummary,
  filterRows,
  formatNumber,
  sanitizeQuantity,
  toSafeDocumentId,
} from './utils/calculations';
import {
  DEFAULT_SORT,
  SORT_FIELD_OPTIONS,
  getSortSummaryLabel,
  sortRows,
  toggleSortConfig,
} from './utils/sorting';
import { exportWorkbookToExcel } from './utils/exportExcel';
import { downloadReportAsHtml, downloadReportAsPdf } from './utils/exportPdf';
import {
  createCloudSnapshot,
  deleteCloudItem,
  deleteCloudSnapshot,
  loadLocalCompanyLogo,
  loadLocalWorkspace,
  loadOrSeedCloudWorkspace,
  replaceAllCloudItems,
  saveLocalCompanyLogo,
  saveLocalItems,
  saveLocalMeta,
  saveLocalSnapshots,
  updateCloudMeta,
  upsertCloudItem,
} from './services/storage';
import { isSafeLogoDataUrl } from './utils/branding';
import {
  CLOUD_AUTOSAVE_DEBOUNCE_MS,
  clearSyncedIds,
  formatSavedTime,
  getAutoSaveMessage,
  hasItemChanged,
  hasMetaChanged,
  queuePendingId,
  type AutoSaveState,
} from './utils/autosave';
import { BalanceSheetGrid } from './components/BalanceSheetGrid';
import { CuttingSheetGrid } from './components/CuttingSheetGrid';
import { CountSheetGrid } from './components/CountSheetGrid';
import { SummaryOverview } from './components/SummaryOverview';
import { ReportsView, type ReportLaunchRequest } from './components/ReportsView';
import { ItemFormModal } from './components/ItemFormModal';
import {
  PrintPreviewModal,
  type PrintOptions,
} from './components/PrintPreviewModal';
import { PrintDocument } from './components/PrintDocument';
import { SheetSettingsModal } from './components/SheetSettingsModal';
import { SnapshotsModal } from './components/SnapshotsModal';
import { ConfirmDialog } from './components/ConfirmDialog';

const NAV_TABS: Array<{ id: SheetTabId; label: string }> = [
  { id: 'balance', label: 'رصيد المصنع' },
  { id: 'cutting', label: 'متابعة التقطيع' },
  { id: 'count', label: 'نموذج الجرد' },
  { id: 'overview', label: 'الملخص' },
  { id: 'reports', label: 'التقارير' },
];

interface PendingConfirm {
  title: string;
  description: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => void;
}

export default function App() {
  const initialLocal = useMemo(() => loadLocalWorkspace(), []);

  const [activeTab, setActiveTab] = useState<SheetTabId>('balance');
  const [meta, setMeta] = useState<FactorySheetMeta>(initialLocal.meta);
  const [companyLogo, setCompanyLogo] = useState<string | null>(() =>
    loadLocalCompanyLogo(),
  );
  const [items, setItems] = useState<InventoryItem[]>(initialLocal.items);
  const [snapshots, setSnapshots] = useState<SheetSnapshotRecord[]>(
    initialLocal.snapshots,
  );
  const [undoStack, setUndoStack] = useState<InventoryItem[][]>([]);

  // Search, filters & sorting
  const [search, setSearch] = useState('');
  const [modelFilter, setModelFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sort, setSort] = useState<SortConfig>({ ...DEFAULT_SORT });
  const [showCuttingColumns, setShowCuttingColumns] = useState(false);

  // Auth & cloud sync
  const [user, setUser] = useState<User | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [autoSaveState, setAutoSaveState] = useState<AutoSaveState>('saved_local');
  const [lastSavedAtIso, setLastSavedAtIso] = useState<string | null>(
    initialLocal.meta.updatedAtIso ?? null,
  );
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Refs for synchronous auto-save & debounced cloud queue
  const itemsRef = useRef<InventoryItem[]>(initialLocal.items);
  const metaRef = useRef<FactorySheetMeta>(initialLocal.meta);
  const userRef = useRef<User | null>(null);
  const pendingItemIdsRef = useRef<Set<string>>(new Set());
  const pendingMetaRef = useRef(false);
  const cloudTimerRef = useRef<number | null>(null);
  const inFlightSyncRef = useRef(false);

  itemsRef.current = items;
  metaRef.current = meta;
  userRef.current = user;

  // Modals
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [snapshotsOpen, setSnapshotsOpen] = useState(false);
  const [printOpen, setPrintOpen] = useState(false);
  const [reportFilterOverride, setReportFilterOverride] = useState<{
    model: string;
    status: StatusFilter;
  } | null>(null);
  const [confirmState, setConfirmState] = useState<PendingConfirm | null>(null);
  const [downloadingReportKey, setDownloadingReportKey] = useState<string | null>(null);

  const [pageOrientation, setPageOrientation] = useState<PageOrientation>(() => {
    try {
      const saved = window.localStorage.getItem('factory_balance_print_orientation_v1');
      return saved === 'landscape' ? 'landscape' : 'portrait';
    } catch {
      return 'portrait';
    }
  });

  const [printOptions, setPrintOptions] = useState<PrintOptions>(() => {
    let initialOrientation: PageOrientation = 'portrait';
    try {
      const saved = window.localStorage.getItem('factory_balance_print_orientation_v1');
      if (saved === 'landscape') initialOrientation = 'landscape';
    } catch {
      initialOrientation = 'portrait';
    }
    return {
      mode: 'balance',
      orientation: initialOrientation,
      scope: 'all',
      includeHeader: true,
      includeSignatures: true,
      blankCountSheet: true,
      dateLabel: new Date().toLocaleDateString('ar-EG'),
      sort: { ...DEFAULT_SORT },
    };
  });

  const handleChangeOrientation = useCallback((next: PageOrientation) => {
    setPageOrientation(next);
    setPrintOptions((prev) => (prev.orientation === next ? prev : { ...prev, orientation: next }));
    try {
      window.localStorage.setItem('factory_balance_print_orientation_v1', next);
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  const handleChangePrintOptions = useCallback((next: PrintOptions) => {
    setPrintOptions(next);
    setPageOrientation((prev) => {
      if (prev === next.orientation) return prev;
      try {
        window.localStorage.setItem('factory_balance_print_orientation_v1', next.orientation);
      } catch {
        // Ignore storage quota errors
      }
      return next.orientation;
    });
  }, []);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 3000);
  }, []);

  // Persist locally immediately on every change
  useEffect(() => {
    saveLocalItems(items);
  }, [items]);

  useEffect(() => {
    saveLocalMeta(meta);
  }, [meta]);

  useEffect(() => {
    saveLocalSnapshots(snapshots);
  }, [snapshots]);

  useEffect(() => {
    saveLocalCompanyLogo(companyLogo);
  }, [companyLogo]);

  const flushCloudAutoSave = useCallback(async () => {
    if (cloudTimerRef.current !== null) {
      window.clearTimeout(cloudTimerRef.current);
      cloudTimerRef.current = null;
    }

    const activeUser = userRef.current;
    if (!activeUser) {
      setAutoSaveState('saved_local');
      return;
    }

    if (pendingItemIdsRef.current.size === 0 && !pendingMetaRef.current) {
      return;
    }

    if (inFlightSyncRef.current) {
      // Re-schedule shortly so concurrent edits made mid-flight are flushed right after
      cloudTimerRef.current = window.setTimeout(() => {
        void flushCloudAutoSave();
      }, 350);
      return;
    }

    const idsToSync = Array.from(pendingItemIdsRef.current);
    const shouldSyncMeta = pendingMetaRef.current;
    pendingItemIdsRef.current = clearSyncedIds(pendingItemIdsRef.current, idsToSync);
    pendingMetaRef.current = false;

    inFlightSyncRef.current = true;
    setAutoSaveState('saving');

    let hadError = false;
    const itemById = new Map(itemsRef.current.map((row) => [row.id, row]));
    const failedIds: string[] = [];

    for (const id of idsToSync) {
      const target = itemById.get(id);
      if (!target) continue;
      try {
        await upsertCloudItem(activeUser.uid, target, false);
      } catch (err) {
        console.error('Cloud auto-save item failed:', err);
        hadError = true;
        failedIds.push(id);
      }
    }

    let metaFailed = false;
    if (shouldSyncMeta) {
      try {
        await updateCloudMeta(activeUser.uid, metaRef.current);
      } catch (err) {
        console.error('Cloud auto-save meta failed:', err);
        hadError = true;
        metaFailed = true;
      }
    }

    if (failedIds.length > 0) {
      const merged = new Set(pendingItemIdsRef.current);
      for (const id of failedIds) merged.add(id);
      pendingItemIdsRef.current = merged;
    }
    if (metaFailed) {
      pendingMetaRef.current = true;
    }

    inFlightSyncRef.current = false;

    if (hadError) {
      setAutoSaveState('cloud_error');
      return;
    }

    if (pendingItemIdsRef.current.size > 0 || pendingMetaRef.current) {
      cloudTimerRef.current = window.setTimeout(() => {
        void flushCloudAutoSave();
      }, 350);
      return;
    }

    setLastSavedAtIso(new Date().toISOString());
    setAutoSaveState('saved_cloud');
  }, []);

  const scheduleCloudItemSave = useCallback(
    (itemId: string) => {
      const nowIso = new Date().toISOString();
      setLastSavedAtIso(nowIso);
      if (!userRef.current) {
        setAutoSaveState('saved_local');
        return;
      }
      pendingItemIdsRef.current = queuePendingId(pendingItemIdsRef.current, itemId);
      setAutoSaveState('saving');
      if (cloudTimerRef.current !== null) {
        window.clearTimeout(cloudTimerRef.current);
      }
      cloudTimerRef.current = window.setTimeout(() => {
        void flushCloudAutoSave();
      }, CLOUD_AUTOSAVE_DEBOUNCE_MS);
    },
    [flushCloudAutoSave],
  );

  const scheduleCloudMetaSave = useCallback(() => {
    const nowIso = new Date().toISOString();
    setLastSavedAtIso(nowIso);
    if (!userRef.current) {
      setAutoSaveState('saved_local');
      return;
    }
    pendingMetaRef.current = true;
    setAutoSaveState('saving');
    if (cloudTimerRef.current !== null) {
      window.clearTimeout(cloudTimerRef.current);
    }
    cloudTimerRef.current = window.setTimeout(() => {
      void flushCloudAutoSave();
    }, CLOUD_AUTOSAVE_DEBOUNCE_MS);
  }, [flushCloudAutoSave]);

  const cancelPendingItemCloudWrites = useCallback(() => {
    if (cloudTimerRef.current !== null) {
      window.clearTimeout(cloudTimerRef.current);
      cloudTimerRef.current = null;
    }
    pendingItemIdsRef.current = new Set();
  }, []);

  // Flush any pending cloud auto-save before page hide or tab switch
  useEffect(() => {
    const onVisibilityOrHide = () => {
      if (document.visibilityState === 'hidden') {
        void flushCloudAutoSave();
      }
    };
    const onPageHide = () => {
      void flushCloudAutoSave();
    };
    document.addEventListener('visibilitychange', onVisibilityOrHide);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityOrHide);
      window.removeEventListener('pagehide', onPageHide);
      if (cloudTimerRef.current !== null) {
        window.clearTimeout(cloudTimerRef.current);
      }
    };
  }, [flushCloudAutoSave]);

  // Listen to Firebase Auth state and load cloud workspace when signed in
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      userRef.current = nextUser;
      if (!nextUser) {
        setAutoSaveState('saved_local');
        return;
      }
      setSyncing(true);
      try {
        const localCurrent = loadLocalWorkspace();
        const cloudState = await loadOrSeedCloudWorkspace(
          nextUser.uid,
          localCurrent,
        );
        metaRef.current = cloudState.meta;
        itemsRef.current = cloudState.items;
        setMeta(cloudState.meta);
        setItems(cloudState.items);
        saveLocalMeta(cloudState.meta);
        saveLocalItems(cloudState.items);
        setSnapshots((prev) => {
          const localWithRows = new Map(
            prev.filter((s) => Array.isArray(s.items)).map((s) => [s.id, s]),
          );
          const merged: SheetSnapshotRecord[] = cloudState.snapshots.map((cs) => ({
            ...cs,
            items: localWithRows.get(cs.id)?.items,
          }));
          for (const localSnap of prev) {
            if (!merged.some((m) => m.id === localSnap.id)) {
              merged.push(localSnap);
            }
          }
          return merged.sort((a, b) =>
            b.createdAtIso.localeCompare(a.createdAtIso),
          );
        });
        setLastSavedAtIso(new Date().toISOString());
        setAutoSaveState('saved_cloud');
        showToast('تمت مزامنة الشيتات مع حسابك السحابي.');
      } catch (err) {
        console.error('Cloud sync failed:', err);
        setAutoSaveState('cloud_error');
        showToast('تعذرت المزامنة السحابية — يتم الحفظ تلقائياً محلياً.');
      } finally {
        setSyncing(false);
      }
    });
    return unsubscribe;
  }, [showToast]);

  const computedRows = useMemo(() => computeAllRows(items), [items]);

  const availableModels = useMemo(() => {
    const set = new Set<string>();
    for (const item of items) {
      if (item.model.trim()) set.add(item.model.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'en'));
  }, [items]);

  const filteredRows = useMemo(
    () =>
      filterRows(computedRows, {
        search,
        model: modelFilter,
        status: statusFilter,
      }),
    [computedRows, search, modelFilter, statusFilter],
  );

  const sortedFilteredRows = useMemo(
    () => sortRows(filteredRows, sort),
    [filteredRows, sort],
  );

  const handleSort = useCallback((key: SortKey) => {
    setSort((prev) => toggleSortConfig(prev, key));
  }, []);

  const summaryAll = useMemo(() => computeSummary(computedRows), [computedRows]);
  const summaryFiltered = useMemo(() => computeSummary(sortedFilteredRows), [sortedFilteredRows]);

  const hasActiveFilters =
    search.trim() !== '' || modelFilter !== 'all' || statusFilter !== 'all';

  const clearFilters = () => {
    setSearch('');
    setModelFilter('all');
    setStatusFilter('all');
  };

  const pushUndo = (prevItems: InventoryItem[]) => {
    setUndoStack((stack) => [...stack.slice(-19), prevItems]);
  };

  const handleUpdateField = (
    itemId: string,
    field: EditableNumericField,
    value: number | null,
  ) => {
    const prevItems = itemsRef.current;
    const prevRow = prevItems.find((row) => row.id === itemId);
    if (!prevRow) return;

    const sanitizedValue = value === null ? null : sanitizeQuantity(value);
    const nextRow: InventoryItem = {
      ...prevRow,
      [field]: sanitizedValue,
    };
    if (!hasItemChanged(prevRow, nextRow)) return;

    const nextItems = prevItems.map((row) => (row.id === itemId ? nextRow : row));
    pushUndo(prevItems);
    itemsRef.current = nextItems;
    saveLocalItems(nextItems);
    setItems(nextItems);
    scheduleCloudItemSave(itemId);
  };

  const handleUpdateNote = (itemId: string, note: string) => {
    const prevItems = itemsRef.current;
    const prevRow = prevItems.find((row) => row.id === itemId);
    if (!prevRow) return;

    const nextRow: InventoryItem = { ...prevRow, notes: note.slice(0, 300) };
    if (!hasItemChanged(prevRow, nextRow)) return;

    const nextItems = prevItems.map((row) => (row.id === itemId ? nextRow : row));
    itemsRef.current = nextItems;
    saveLocalItems(nextItems);
    setItems(nextItems);
    scheduleCloudItemSave(itemId);
  };

  const handleSaveItem = (saved: InventoryItem, isNew: boolean) => {
    const prevItems = itemsRef.current;
    pushUndo(prevItems);

    const normalized: InventoryItem = {
      ...saved,
      id: isNew ? toSafeDocumentId(saved.code) : saved.id,
    };

    const nextItems = (
      isNew
        ? [...prevItems, normalized]
        : prevItems.map((r) => (r.id === normalized.id ? normalized : r))
    ).sort((a, b) => a.order - b.order);

    itemsRef.current = nextItems;
    saveLocalItems(nextItems);
    setItems(nextItems);
    setLastSavedAtIso(new Date().toISOString());

    if (userRef.current) {
      setAutoSaveState('saving');
      void upsertCloudItem(userRef.current.uid, normalized, isNew)
        .then(() => {
          setLastSavedAtIso(new Date().toISOString());
          setAutoSaveState('saved_cloud');
        })
        .catch(() => {
          setAutoSaveState('cloud_error');
          showToast('تم الحفظ تلقائياً محلياً فقط.');
        });
    } else {
      setAutoSaveState('saved_local');
    }

    showToast(
      isNew
        ? `تمت إضافة الصنف ${normalized.code} وحُفظ تلقائياً.`
        : `تم تحديث الصنف ${normalized.code} وحُفظ تلقائياً.`,
    );
  };

  const handleDeleteItem = (item: ComputedInventoryItem) => {
    setConfirmState({
      title: `حذف الصنف ${item.code}؟`,
      description: `سيتم حذف «${item.name}» نهائياً من جميع الشيتات (يمكنك التراجع عن آخر تعديل).`,
      confirmLabel: 'حذف الصنف',
      danger: true,
      onConfirm: () => {
        setConfirmState(null);
        const prevItems = itemsRef.current;
        pushUndo(prevItems);
        const nextItems = prevItems.filter((r) => r.id !== item.id);
        pendingItemIdsRef.current.delete(item.id);
        itemsRef.current = nextItems;
        saveLocalItems(nextItems);
        setItems(nextItems);
        setLastSavedAtIso(new Date().toISOString());
        if (userRef.current) {
          setAutoSaveState('saving');
          void deleteCloudItem(userRef.current.uid, item.id)
            .then(() => setAutoSaveState('saved_cloud'))
            .catch(() => setAutoSaveState('cloud_error'));
        } else {
          setAutoSaveState('saved_local');
        }
        showToast(`تم حذف الصنف ${item.code}.`);
      },
    });
  };

  const syncBulkItemsChange = (nextItems: InventoryItem[], prevIds: string[]) => {
    cancelPendingItemCloudWrites();
    itemsRef.current = nextItems;
    saveLocalItems(nextItems);
    setItems(nextItems);
    setLastSavedAtIso(new Date().toISOString());
    if (userRef.current) {
      setAutoSaveState('saving');
      void replaceAllCloudItems(userRef.current.uid, nextItems, prevIds)
        .then(() => {
          setLastSavedAtIso(new Date().toISOString());
          setAutoSaveState('saved_cloud');
        })
        .catch(() => setAutoSaveState('cloud_error'));
    } else {
      setAutoSaveState('saved_local');
    }
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const prevIds = itemsRef.current.map((i) => i.id);
    const restored = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    syncBulkItemsChange(restored, prevIds);
    showToast('تم التراجع عن آخر تعديل وحُفظ تلقائياً.');
  };

  const handleSaveMeta = (nextMeta: FactorySheetMeta) => {
    if (!hasMetaChanged(metaRef.current, nextMeta)) return;
    metaRef.current = nextMeta;
    saveLocalMeta(nextMeta);
    setMeta(nextMeta);
    scheduleCloudMetaSave();
  };

  const handleSaveLogo = (nextLogo: string | null) => {
    const clean = nextLogo && isSafeLogoDataUrl(nextLogo) ? nextLogo : null;
    saveLocalCompanyLogo(clean);
    setCompanyLogo(clean);
    setLastSavedAtIso(new Date().toISOString());
    setAutoSaveState(userRef.current ? 'saved_cloud' : 'saved_local');
  };

  const handleResetToSeed = () => {
    setConfirmState({
      title: 'استعادة بيانات الـ PDF الأصلية؟',
      description:
        'سيتم استبدال القيم الحالية بالـ 78 صنفاً الأصلية المستخرجة من الملف المرفق. يمكنك حفظ نسخة أولاً من زر «النسخ».',
      confirmLabel: 'استعادة البيانات الأصلية',
      danger: true,
      onConfirm: () => {
        setConfirmState(null);
        const prevItems = itemsRef.current;
        const prevIds = prevItems.map((i) => i.id);
        pushUndo(prevItems);
        const seeded = createSeedItems();
        const nextMeta: FactorySheetMeta = {
          ...DEFAULT_SHEET_META,
          companyName: metaRef.current.companyName ?? '',
          updatedAtIso: new Date().toISOString(),
        };
        metaRef.current = nextMeta;
        saveLocalMeta(nextMeta);
        setMeta(nextMeta);
        syncBulkItemsChange(seeded, prevIds);
        if (userRef.current) {
          scheduleCloudMetaSave();
        }
        showToast('تمت استعادة البيانات الأصلية (78 صنف).');
      },
    });
  };

  const handleResetAllCutting = () => {
    setConfirmState({
      title: 'تصفير عمود «ما تم تقطيعه»؟',
      description: 'سيتم تصفير جميع قيم التقطيع المسجلة لجميع الأصناف لبدء وردية جديدة.',
      confirmLabel: 'تصفير التقطيع',
      danger: true,
      onConfirm: () => {
        setConfirmState(null);
        const prevItems = itemsRef.current;
        const prevIds = prevItems.map((i) => i.id);
        pushUndo(prevItems);
        const updated = prevItems.map((r) => ({ ...r, cutDone: 0 }));
        syncBulkItemsChange(updated, prevIds);
        showToast('تم تصفير عمود «ما تم تقطيعه» وحُفظ تلقائياً.');
      },
    });
  };

  const handleClearAllCounts = () => {
    setConfirmState({
      title: 'مسح مسودة الجرد الميداني؟',
      description: 'سيتم تفريغ جميع الخانات المدخلة في نموذج الجرد دون المساس بشيت رصيد المصنع.',
      confirmLabel: 'مسح المسودة',
      onConfirm: () => {
        setConfirmState(null);
        const prevItems = itemsRef.current;
        const prevIds = prevItems.map((i) => i.id);
        pushUndo(prevItems);
        const updated = prevItems.map((r) => ({
          ...r,
          countShears: null,
          countPressRear1: null,
          countPressMain: null,
          countMid1: null,
          countWelding: null,
          countMid2: null,
          countSurface: null,
          countFinalAssembly: null,
          countFinished: null,
        }));
        syncBulkItemsChange(updated, prevIds);
        showToast('تم تفريغ مسودة الجرد وحُفظ تلقائياً.');
      },
    });
  };

  const handleApplyCountsToBalance = () => {
    setConfirmState({
      title: 'ترحيل الجرد إلى رصيد المصنع؟',
      description:
        'سيتم تحديث كميات رصيد المصنع فقط للخانات التي أدخلتها في نموذج الجرد، ثم تفريغ مسودة الجرد.',
      confirmLabel: 'ترحيل الجرد',
      onConfirm: () => {
        setConfirmState(null);
        const prevItems = itemsRef.current;
        const prevIds = prevItems.map((i) => i.id);
        pushUndo(prevItems);
        const updated = prevItems.map((row) => {
          const next = { ...row };
          for (const stage of STAGE_DEFINITIONS) {
            const drafted = row[stage.countKey];
            if (drafted !== null && drafted !== undefined) {
              next[stage.key] = sanitizeQuantity(drafted);
              next[stage.countKey] = null;
            }
          }
          return next;
        });
        syncBulkItemsChange(updated, prevIds);
        setActiveTab('balance');
        showToast('تم ترحيل قيم الجرد وتحديث رصيد المصنع تلقائياً.');
      },
    });
  };

  const handleCreateSnapshot = (label: string, note: string) => {
    const snap: SheetSnapshotRecord = {
      id: `snap_${Date.now()}`,
      label,
      note,
      createdAtIso: new Date().toISOString(),
      itemCount: summaryAll.itemCount,
      totalStock: summaryAll.totalStock,
      totalDailySupply: summaryAll.totalDailySupply,
      totalRequiredShears: summaryAll.totalRequiredShears,
      totalCutDone: summaryAll.totalCutDone,
      items: items.map((i) => ({ ...i })),
    };
    setSnapshots((prev) => [snap, ...prev]);
    if (user) {
      void createCloudSnapshot(user.uid, snap).catch(() => {});
    }
    showToast(`تم حفظ النسخة «${label}».`);
  };

  const handleRestoreSnapshot = (snap: SheetSnapshotRecord) => {
    if (!snap.items || snap.items.length === 0) return;
    setConfirmState({
      title: `استرجاع النسخة «${snap.label}»؟`,
      description: 'سيتم استبدال بيانات الشيت الحالي ببيانات هذه النسخة المحفوظة.',
      confirmLabel: 'استرجاع النسخة',
      onConfirm: () => {
        setConfirmState(null);
        const prevItems = itemsRef.current;
        const prevIds = prevItems.map((i) => i.id);
        pushUndo(prevItems);
        const restored = snap.items!.map((i) => ({ ...i }));
        syncBulkItemsChange(restored, prevIds);
        setSnapshotsOpen(false);
        showToast(`تم استرجاع النسخة «${snap.label}» وحُفظ تلقائياً.`);
      },
    });
  };

  const handleDeleteSnapshot = (snapshotId: string) => {
    setSnapshots((prev) => prev.filter((s) => s.id !== snapshotId));
    if (user) {
      void deleteCloudSnapshot(user.uid, snapshotId).catch(() => {});
    }
    showToast('تم حذف النسخة المحفوظة.');
  };

  const openPrintPreview = (suggestedMode?: PrintOptions['mode']) => {
    setReportFilterOverride(null);
    const modeByTab: Record<SheetTabId, PrintOptions['mode']> = {
      balance: showCuttingColumns ? 'balance_with_cutting' : 'balance',
      cutting: 'cutting',
      count: 'count',
      overview: 'summary',
      reports: 'balance',
    };
    setPrintOptions((prev) => ({
      ...prev,
      mode: suggestedMode ?? modeByTab[activeTab],
      orientation: pageOrientation,
      scope: hasActiveFilters ? 'filtered' : 'all',
      sort,
      customTitle: undefined,
      dateLabel: new Date().toLocaleDateString('ar-EG'),
    }));
    setPrintOpen(true);
  };

  const handleOpenReport = (req: ReportLaunchRequest) => {
    const hasOverride = req.model !== 'all' || req.status !== 'all';
    setReportFilterOverride(
      hasOverride ? { model: req.model, status: req.status } : null,
    );
    handleChangeOrientation(req.orientation);
    setPrintOptions({
      mode: req.mode,
      orientation: req.orientation,
      scope: hasOverride ? 'filtered' : 'all',
      includeHeader: req.includeHeader,
      includeSignatures: req.includeSignatures,
      blankCountSheet: req.blankCountSheet,
      dateLabel: new Date().toLocaleDateString('ar-EG'),
      sort: req.sort,
      customTitle: req.title,
    });
    setPrintOpen(true);
  };

  const handleExportReportExcel = async (
    req: ReportLaunchRequest,
    rowsToExport: ComputedInventoryItem[],
  ) => {
    try {
      const sortLabel =
        req.sort.key === 'order' && req.sort.direction === 'asc'
          ? undefined
          : getSortSummaryLabel(req.sort);
      await exportWorkbookToExcel({
        meta,
        companyLogo,
        rows: rowsToExport,
        customTitle: req.title,
        sortLabel,
        mode: req.mode,
        orientation: req.orientation,
        includeHeader: req.includeHeader,
        includeSignatures: req.includeSignatures,
        blankCountSheet: req.blankCountSheet,
        dateLabel: new Date().toLocaleDateString('ar-EG'),
      });
      showToast(`تم تصدير «${req.title}» إلى Excel بنفس تنسيق طباعة PDF.`);
    } catch (err) {
      console.error('Excel export failed:', err);
      showToast('تعذر تجهيز ملف Excel حالياً.');
    }
  };

  const handleDownloadReportPdf = async (
    req: ReportLaunchRequest,
    rowsToExport: ComputedInventoryItem[],
    key: string,
  ) => {
    if (downloadingReportKey) return;
    setDownloadingReportKey(key);
    try {
      const sortLabel =
        req.sort.key === 'order' && req.sort.direction === 'asc'
          ? undefined
          : getSortSummaryLabel(req.sort);
      await downloadReportAsPdf({
        meta,
        companyLogo,
        customTitle: req.title,
        sortLabel,
        rows: rowsToExport,
        summary: computeSummary(rowsToExport),
        mode: req.mode,
        orientation: req.orientation,
        includeHeader: req.includeHeader,
        includeSignatures: req.includeSignatures,
        blankCountSheet: req.blankCountSheet,
        dateLabel: new Date().toLocaleDateString('ar-EG'),
      });
      showToast(`تم تنزيل «${req.title}» بصيغة PDF جاهز للطباعة.`);
    } catch (err) {
      console.error('PDF export failed:', err);
      showToast('تعذر تجهيز ملف PDF — يمكنك استخدام زر HTML للطباعة أو الطباعة المباشرة.');
    } finally {
      setDownloadingReportKey(null);
    }
  };

  const handleDownloadReportHtml = (
    req: ReportLaunchRequest,
    rowsToExport: ComputedInventoryItem[],
  ) => {
    const sortLabel =
      req.sort.key === 'order' && req.sort.direction === 'asc'
        ? undefined
        : getSortSummaryLabel(req.sort);
    downloadReportAsHtml({
      meta,
      companyLogo,
      customTitle: req.title,
      sortLabel,
      rows: rowsToExport,
      summary: computeSummary(rowsToExport),
      mode: req.mode,
      orientation: req.orientation,
      includeHeader: req.includeHeader,
      includeSignatures: req.includeSignatures,
      blankCountSheet: req.blankCountSheet,
      dateLabel: new Date().toLocaleDateString('ar-EG'),
    });
    showToast(`تم تنزيل «${req.title}» كملف HTML جاهز للطباعة.`);
  };

  const handleDownloadPreviewPdf = async () => {
    if (downloadingReportKey) return;
    setDownloadingReportKey('preview');
    try {
      await downloadReportAsPdf({
        meta,
        companyLogo,
        customTitle: printOptions.customTitle,
        sortLabel: printSortLabel,
        rows: printTargetRows,
        summary: printTargetSummary,
        mode: printOptions.mode,
        orientation: printOptions.orientation,
        includeHeader: printOptions.includeHeader,
        includeSignatures: printOptions.includeSignatures,
        blankCountSheet: printOptions.blankCountSheet,
        dateLabel: printOptions.dateLabel,
      });
      showToast('تم تنزيل التقرير بصيغة PDF جاهز للطباعة.');
    } catch (err) {
      console.error('Preview PDF export failed:', err);
      showToast('تعذر تجهيز ملف PDF — جرّب تنزيل HTML أو الطباعة المباشرة.');
    } finally {
      setDownloadingReportKey(null);
    }
  };

  const handleDownloadPreviewHtml = () => {
    downloadReportAsHtml({
      meta,
      companyLogo,
      customTitle: printOptions.customTitle,
      sortLabel: printSortLabel,
      rows: printTargetRows,
      summary: printTargetSummary,
      mode: printOptions.mode,
      orientation: printOptions.orientation,
      includeHeader: printOptions.includeHeader,
      includeSignatures: printOptions.includeSignatures,
      blankCountSheet: printOptions.blankCountSheet,
      dateLabel: printOptions.dateLabel,
    });
    showToast('تم تنزيل التقرير كملف HTML جاهز للطباعة.');
  };

  const handleTriggerPrint = () => {
    window.print();
  };

  const handleExportExcel = async () => {
    try {
      const rowsToExport = hasActiveFilters
        ? sortedFilteredRows
        : sortRows(computedRows, sort);
      const sortLabel =
        sort.key === 'order' && sort.direction === 'asc'
          ? undefined
          : getSortSummaryLabel(sort);
      await exportWorkbookToExcel({
        meta,
        companyLogo,
        rows: rowsToExport,
        sortLabel,
        mode: activeTab === 'cutting' ? 'cutting' : activeTab === 'count' ? 'count' : 'balance',
        orientation: pageOrientation,
        includeHeader: true,
        includeSignatures: true,
        blankCountSheet: false,
        dateLabel: new Date().toLocaleDateString('ar-EG'),
      });
      showToast('تم تنزيل ملف Excel بجميع الشيتات بنفس تنسيق طباعة PDF.');
    } catch (err) {
      console.error('Excel export failed:', err);
      showToast('تعذر تجهيز ملف Excel حالياً.');
    }
  };

  const handleSignIn = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      console.error('Sign in failed:', err);
      showToast('تعذر تسجيل الدخول حالياً.');
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut(auth);
      showToast('تم تسجيل الخروج — يتم الحفظ محلياً على هذا الجهاز.');
    } catch (err) {
      console.error(err);
    }
  };

  const printModalFilteredRows = useMemo(() => {
    if (!reportFilterOverride) return sortedFilteredRows;
    return filterRows(computedRows, {
      search: '',
      model: reportFilterOverride.model,
      status: reportFilterOverride.status,
    });
  }, [reportFilterOverride, computedRows, sortedFilteredRows]);

  const printHasActiveFilters = reportFilterOverride ? true : hasActiveFilters;

  const printTargetRows = useMemo(() => {
    const base =
      printOptions.scope === 'filtered' ? printModalFilteredRows : computedRows;
    return sortRows(base, printOptions.sort);
  }, [printOptions.scope, printOptions.sort, printModalFilteredRows, computedRows]);

  const printTargetSummary = computeSummary(printTargetRows);
  const printSortLabel =
    printOptions.sort.key === 'order' && printOptions.sort.direction === 'asc'
      ? undefined
      : getSortSummaryLabel(printOptions.sort);

  const nextOrder =
    items.length > 0 ? Math.max(...items.map((i) => i.order)) + 1 : 1;

  return (
    <div dir="rtl" className="min-h-screen bg-[#F4F6F9] text-[#0F172A] flex flex-col">
      {/* Top Bar Contract — 3 clean zones on one horizontal line */}
      <header className="no-print sticky top-0 z-30 bg-white border-b border-[#DDE3EC]">
        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-6">
          {/* Zone 1: Company logo (when set) + single-line brand wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('balance')}
            className="inline-flex items-center gap-2.5 text-lg font-bold tracking-tight text-[#172B4D] whitespace-nowrap shrink-0 max-w-[260px]"
          >
            {companyLogo && (
              <img
                src={companyLogo}
                alt={meta.companyName?.trim() || 'شعار الشركة'}
                className="h-7 w-auto max-w-[72px] object-contain shrink-0"
              />
            )}
            <span className="truncate">
              {meta.companyName?.trim() || 'رصيد المصنع'}
            </span>
          </button>

          {/* Zone 2: 4 clean single-line navigation tabs */}
          <nav
            aria-label="أقسام الشيتات"
            className="flex items-center gap-1 sm:gap-5 overflow-x-auto"
          >
            {NAV_TABS.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(tab.id)}
                  className={`py-4 px-2 text-sm font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                    active
                      ? 'border-[#172B4D] text-[#172B4D] font-semibold'
                      : 'border-transparent text-[#475569] hover:text-[#0F172A]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Primary action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => openPrintPreview()}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium bg-[#172B4D] text-white rounded-md hover:bg-[#1E3A66] transition-colors whitespace-nowrap shrink-0"
            >
              <Printer className="w-4 h-4" />
              طباعة الشيت
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="no-print flex-1 max-w-[1600px] w-full mx-auto px-4 sm:px-6 py-4 space-y-4">
        {/* Quiet Sheet Header & Summary Metadata Line */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {companyLogo && (
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                title="تعديل اسم وشعار الشركة"
                className="w-11 h-11 rounded-md border border-[#DDE3EC] bg-white flex items-center justify-center overflow-hidden shrink-0 hover:border-[#94A3B8] transition-colors"
              >
                <img
                  src={companyLogo}
                  alt={meta.companyName?.trim() || 'شعار الشركة'}
                  className="w-full h-full object-contain p-1"
                />
              </button>
            )}
            <div className="min-w-0">
              {meta.companyName?.trim() && (
                <div className="text-xs font-semibold text-[#172B4D] leading-snug mb-0.5">
                  {meta.companyName.trim()}
                </div>
              )}
              <h1 className="text-xl font-bold text-[#0F172A] leading-tight">
                {meta.title}
              </h1>
              <p className="text-xs text-[#64748B] mt-0.5">
                <span>{meta.department}</span>
                <span aria-hidden="true" className="mx-1.5">
                  ·
                </span>
                <span>{summaryAll.itemCount} صنف</span>
                <span aria-hidden="true" className="mx-1.5">
                  ·
                </span>
                <span>
                  إجمالي الرصيد{' '}
                  <strong className="tabular-nums text-[#14532D]">
                    {formatNumber(summaryAll.totalStock)}
                  </strong>
                </span>
                <span aria-hidden="true" className="mx-1.5">
                  ·
                </span>
                <span>
                  المنتج التام{' '}
                  <strong className="tabular-nums text-[#0F172A]">
                    {formatNumber(summaryAll.stageTotals.finished)}
                  </strong>
                </span>
                <span aria-hidden="true" className="mx-1.5">
                  ·
                </span>
                {autoSaveState === 'cloud_error' ? (
                  <button
                    type="button"
                    onClick={() => void flushCloudAutoSave()}
                    className="inline-flex items-center gap-1 text-[#92400E] hover:underline font-medium"
                  >
                    <AlertCircle className="w-3 h-3 shrink-0" />
                    <span>{getAutoSaveMessage(autoSaveState)}</span>
                  </button>
                ) : (
                  <span
                    role="status"
                    aria-live="polite"
                    className={`inline-flex items-center gap-1 font-medium ${
                      autoSaveState === 'saving'
                        ? 'text-[#1D4ED8]'
                        : 'text-[#14532D]'
                    }`}
                  >
                    {autoSaveState === 'saving' ? (
                      <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                    ) : (
                      <Check className="w-3 h-3 shrink-0" />
                    )}
                    <span>{getAutoSaveMessage(autoSaveState)}</span>
                    {autoSaveState !== 'saving' && formatSavedTime(lastSavedAtIso) && (
                      <span dir="ltr" className="tabular-nums text-[#64748B] font-normal">
                        {formatSavedTime(lastSavedAtIso)}
                      </span>
                    )}
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#334155] bg-white border border-[#CBD5E1] rounded-md hover:bg-[#F8FAFC] transition-colors whitespace-nowrap shrink-0"
            >
              <Building2 className="w-3.5 h-3.5 text-[#172B4D]" />
              {meta.companyName?.trim() || companyLogo
                ? 'تعديل الشركة والشعار'
                : 'اسم وشعار الشركة'}
            </button>

            {user ? (
              <div className="flex items-center gap-2 text-xs text-[#334155]">
                <Cloud className="w-3.5 h-3.5 text-[#14532D]" />
                <span className="max-w-[180px] truncate" title={user.email || ''}>
                  {syncing ? 'جارٍ المزامنة...' : user.email}
                </span>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="inline-flex items-center gap-1 px-2 py-1 text-xs text-[#475569] border border-[#CBD5E1] rounded hover:bg-white transition-colors"
                >
                  <LogOut className="w-3 h-3" />
                  خروج
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleSignIn}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#172B4D] bg-white border border-[#CBD5E1] rounded-md hover:bg-[#F8FAFC] transition-colors whitespace-nowrap shrink-0"
              >
                <Cloud className="w-3.5 h-3.5" />
                حفظ سحابي (Google)
              </button>
            )}
          </div>
        </div>

        {/* Workspace Toolbar */}
        {activeTab !== 'reports' && (
          <div className="bg-white border border-[#DDE3EC] rounded-lg px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
            <div className="relative flex-1 min-w-[200px] max-w-xs">
              <Search className="w-4 h-4 text-[#64748B] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="بحث بالكود أو اسم الصنف أو الموديل..."
                aria-label="بحث في الشيت"
                className="w-full h-9 pr-9 pl-3 text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-md focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#172B4D]"
              />
            </div>

            <select
              value={modelFilter}
              onChange={(e) => setModelFilter(e.target.value)}
              aria-label="تصفية حسب الموديل"
              className="h-9 px-3 text-xs font-medium bg-[#F8FAFC] border border-[#CBD5E1] rounded-md text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#172B4D]"
            >
              <option value="all">جميع الموديلات</option>
              {availableModels.map((m) => (
                <option key={m} value={m}>
                  موديل {m}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
              aria-label="تصفية حسب الحالة"
              className="h-9 px-3 text-xs font-medium bg-[#F8FAFC] border border-[#CBD5E1] rounded-md text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#172B4D]"
            >
              <option value="all">جميع الحالات</option>
              <option value="deficit">يوجد عجز للتصنيع</option>
              <option value="surplus">مغطّى بالرصيد</option>
              <option value="zero">رصيد صفري</option>
              <option value="cut_active">جاري تقطيعه</option>
            </select>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="px-2.5 h-9 text-xs font-medium text-[#1D4ED8] hover:underline whitespace-nowrap shrink-0"
              >
                مسح التصفية ({sortedFilteredRows.length})
              </button>
            )}

            {activeTab !== 'overview' && (
              <div className="flex items-center gap-1">
                <select
                  value={sort.key}
                  onChange={(e) =>
                    setSort((prev) => ({
                      key: e.target.value as SortKey,
                      direction: prev.direction,
                    }))
                  }
                  aria-label="ترتيب الجدول حسب"
                  className="h-9 px-2.5 text-xs font-medium bg-[#F8FAFC] border border-[#CBD5E1] rounded-md text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#172B4D]"
                >
                  {SORT_FIELD_OPTIONS.map((opt) => (
                    <option key={opt.key} value={opt.key}>
                      ترتيب: {opt.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() =>
                    setSort((prev) => ({
                      ...prev,
                      direction: prev.direction === 'asc' ? 'desc' : 'asc',
                    }))
                  }
                  aria-label={sort.direction === 'asc' ? 'ترتيب تصاعدي — اضغط لعكس الاتجاه' : 'ترتيب تنازلي — اضغط لعكس الاتجاه'}
                  title={sort.direction === 'asc' ? 'تصاعدي — اضغط للتنازلي' : 'تنازلي — اضغط للتصاعدي'}
                  className="inline-flex items-center justify-center w-9 h-9 bg-[#F8FAFC] border border-[#CBD5E1] rounded-md text-[#172B4D] hover:bg-white transition-colors shrink-0"
                >
                  {sort.direction === 'asc' ? (
                    <ArrowUp className="w-4 h-4" />
                  ) : (
                    <ArrowDown className="w-4 h-4" />
                  )}
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {activeTab === 'balance' && (
              <button
                type="button"
                onClick={() => setShowCuttingColumns((prev) => !prev)}
                aria-pressed={showCuttingColumns}
                className={`inline-flex items-center gap-1.5 px-3 h-9 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                  showCuttingColumns
                    ? 'bg-[#E0F2FE] border-[#7DD3FC] text-[#0C4A6E]'
                    : 'bg-white border-[#CBD5E1] text-[#334155] hover:bg-[#F8FAFC]'
                }`}
              >
                <Columns2 className="w-3.5 h-3.5" />
                أعمدة التقطيع
              </button>
            )}

            <button
              type="button"
              onClick={handleUndo}
              disabled={undoStack.length === 0}
              aria-label="تراجع عن آخر تعديل"
              title="تراجع عن آخر تعديل"
              className="inline-flex items-center gap-1 px-2.5 h-9 text-xs font-medium bg-white border border-[#CBD5E1] text-[#334155] rounded-md hover:bg-[#F8FAFC] disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
            >
              <Undo2 className="w-3.5 h-3.5" />
              تراجع
            </button>

            <button
              type="button"
              onClick={() => setSnapshotsOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 h-9 text-xs font-medium bg-white border border-[#CBD5E1] text-[#334155] rounded-md hover:bg-[#F8FAFC] transition-colors whitespace-nowrap shrink-0"
            >
              <History className="w-3.5 h-3.5" />
              النسخ
            </button>

            <button
              type="button"
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 px-3 h-9 text-xs font-medium bg-white border border-[#CBD5E1] text-[#14532D] rounded-md hover:bg-[#F0FDF4] transition-colors whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Excel
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="إعدادات الشيت"
              title="إعدادات الشيت"
              className="inline-flex items-center gap-1.5 px-2.5 h-9 text-xs font-medium bg-white border border-[#CBD5E1] text-[#334155] rounded-md hover:bg-[#F8FAFC] transition-colors whitespace-nowrap shrink-0"
            >
              <Settings2 className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => {
                setEditingItem(null);
                setItemModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 h-9 text-xs font-medium bg-[#14532D] text-white rounded-md hover:bg-[#166534] transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              إضافة صنف
            </button>
          </div>
        </div>
        )}

        {/* Active Sheet Content */}
        {activeTab === 'balance' && (
          <BalanceSheetGrid
            rows={sortedFilteredRows}
            summary={summaryFiltered}
            showCuttingColumns={showCuttingColumns}
            sort={sort}
            onSort={handleSort}
            onUpdateField={handleUpdateField}
            onEditItem={(item) => {
              setEditingItem(item);
              setItemModalOpen(true);
            }}
            onDeleteItem={handleDeleteItem}
            onClearFilters={clearFilters}
            hasActiveFilters={hasActiveFilters}
          />
        )}

        {activeTab === 'cutting' && (
          <CuttingSheetGrid
            rows={sortedFilteredRows}
            summary={summaryFiltered}
            sort={sort}
            onSort={handleSort}
            onUpdateField={handleUpdateField}
            onUpdateNote={handleUpdateNote}
            onResetAllCutting={handleResetAllCutting}
            onClearFilters={clearFilters}
            hasActiveFilters={hasActiveFilters}
          />
        )}

        {activeTab === 'count' && (
          <CountSheetGrid
            rows={sortedFilteredRows}
            sort={sort}
            onSort={handleSort}
            onUpdateField={handleUpdateField}
            onApplyCountsToBalance={handleApplyCountsToBalance}
            onClearAllCounts={handleClearAllCounts}
            onPrintBlankCount={() => {
              setReportFilterOverride(null);
              setPrintOptions((prev) => ({
                ...prev,
                mode: 'count',
                blankCountSheet: true,
                customTitle: undefined,
                sort,
                dateLabel: new Date().toLocaleDateString('ar-EG'),
              }));
              setPrintOpen(true);
            }}
            onClearFilters={clearFilters}
            hasActiveFilters={hasActiveFilters}
          />
        )}

        {activeTab === 'overview' && (
          <SummaryOverview
            rows={computedRows}
            summary={summaryAll}
            onSelectModel={(model) => {
              setModelFilter(model);
              setActiveTab('balance');
            }}
            onSelectStatus={(status) => {
              setStatusFilter(status);
              setActiveTab('balance');
            }}
          />
        )}

        {activeTab === 'reports' && (
          <ReportsView
            allRows={computedRows}
            availableModels={availableModels}
            orientation={pageOrientation}
            onChangeOrientation={handleChangeOrientation}
            downloadingKey={downloadingReportKey}
            onOpenReport={handleOpenReport}
            onExportReportExcel={handleExportReportExcel}
            onDownloadReportPdf={(req, rows, key) =>
              void handleDownloadReportPdf(req, rows, key)
            }
            onDownloadReportHtml={handleDownloadReportHtml}
          />
        )}
      </main>

      {/* Dynamic @page orientation and full-page table sizing for native window.print() */}
      <style>{`
        @page {
          size: A4 ${printOptions.orientation};
          margin: ${printOptions.orientation === 'landscape' ? '5mm 4.5mm 6mm 4.5mm' : '4.5mm 3.5mm 5.5mm 3.5mm'};
        }
        @media print {
          .print-sheet-table {
            font-size: ${printOptions.orientation === 'landscape' ? '8.4pt' : '6.9pt'} !important;
          }
          .print-sheet-table th,
          .print-sheet-table td {
            padding: ${printOptions.orientation === 'landscape' ? '4.4pt 2.4pt' : '3.4pt 1.6pt'} !important;
          }
          .print-sheet-table td.print-name-cell {
            min-width: ${printOptions.orientation === 'landscape' ? '108pt' : '72pt'} !important;
          }
        }
      `}</style>

      {/* Dedicated A4 Printable Output (visible only when printing) */}
      <div className="print-only">
        <PrintDocument
          meta={meta}
          companyLogo={companyLogo}
          customTitle={printOptions.customTitle}
          sortLabel={printSortLabel}
          rows={printTargetRows}
          summary={printTargetSummary}
          mode={printOptions.mode}
          includeHeader={printOptions.includeHeader}
          includeSignatures={printOptions.includeSignatures}
          blankCountSheet={printOptions.blankCountSheet}
          dateLabel={printOptions.dateLabel}
        />
      </div>

      {/* Modals */}
      <ItemFormModal
        open={itemModalOpen}
        initialItem={editingItem}
        nextOrder={nextOrder}
        existingCodes={items.map((i) => i.code)}
        availableModels={availableModels}
        onClose={() => {
          setItemModalOpen(false);
          setEditingItem(null);
        }}
        onSave={handleSaveItem}
      />

      <PrintPreviewModal
        open={printOpen}
        meta={meta}
        companyLogo={companyLogo}
        allRows={computedRows}
        filteredRows={printModalFilteredRows}
        hasActiveFilters={printHasActiveFilters}
        options={printOptions}
        downloadingPdf={downloadingReportKey === 'preview'}
        onChangeOptions={handleChangePrintOptions}
        onPrint={handleTriggerPrint}
        onDownloadPdf={() => void handleDownloadPreviewPdf()}
        onDownloadHtml={handleDownloadPreviewHtml}
        onClose={() => {
          setPrintOpen(false);
          setReportFilterOverride(null);
        }}
      />

      <SheetSettingsModal
        open={settingsOpen}
        meta={meta}
        companyLogo={companyLogo}
        onClose={() => setSettingsOpen(false)}
        onSaveMeta={handleSaveMeta}
        onSaveLogo={handleSaveLogo}
        onRequestResetSeed={handleResetToSeed}
      />

      <SnapshotsModal
        open={snapshotsOpen}
        snapshots={snapshots}
        onClose={() => setSnapshotsOpen(false)}
        onCreateSnapshot={handleCreateSnapshot}
        onRestoreSnapshot={handleRestoreSnapshot}
        onDeleteSnapshot={handleDeleteSnapshot}
      />

      <ConfirmDialog
        open={Boolean(confirmState)}
        title={confirmState?.title ?? ''}
        description={confirmState?.description ?? ''}
        confirmLabel={confirmState?.confirmLabel ?? 'تأكيد'}
        danger={confirmState?.danger}
        onConfirm={() => confirmState?.onConfirm()}
        onCancel={() => setConfirmState(null)}
      />

      {/* Transient toast confirmation */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="no-print fixed bottom-4 left-4 z-50 bg-[#0F172A] text-white text-sm font-medium px-4 py-2.5 rounded-md shadow-lg"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
