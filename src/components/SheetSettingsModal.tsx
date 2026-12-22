import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Building2, Check, ImagePlus, RotateCcw, Trash2, X } from 'lucide-react';
import type { FactorySheetMeta } from '../types/inventory';
import {
  isSafeLogoDataUrl,
  processCompanyLogoFile,
  sanitizeCompanyName,
} from '../utils/branding';
import {
  SETTINGS_AUTOSAVE_DEBOUNCE_MS,
  hasMetaChanged,
} from '../utils/autosave';

interface SheetSettingsModalProps {
  open: boolean;
  meta: FactorySheetMeta;
  companyLogo: string | null;
  onClose: () => void;
  onSaveMeta: (meta: FactorySheetMeta) => void;
  onSaveLogo: (dataUrl: string | null) => void;
  onRequestResetSeed: () => void;
}

export function SheetSettingsModal({
  open,
  meta,
  companyLogo,
  onClose,
  onSaveMeta,
  onSaveLogo,
  onRequestResetSeed,
}: SheetSettingsModalProps) {
  const [companyName, setCompanyName] = useState(meta.companyName ?? '');
  const [logoError, setLogoError] = useState<string | null>(null);
  const [processingLogo, setProcessingLogo] = useState(false);

  const [title, setTitle] = useState(meta.title);
  const [subtitle, setSubtitle] = useState(meta.subtitle);
  const [department, setDepartment] = useState(meta.department);
  const [notes, setNotes] = useState(meta.notes);
  const [settingsSavedState, setSettingsSavedState] = useState<
    'idle' | 'saving' | 'saved'
  >('idle');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const wasOpenRef = useRef(false);
  const metaRef = useRef(meta);
  const onSaveMetaRef = useRef(onSaveMeta);
  const timerRef = useRef<number | null>(null);
  const draftMetaRef = useRef<FactorySheetMeta>(meta);

  metaRef.current = meta;
  onSaveMetaRef.current = onSaveMeta;

  const buildNextMeta = useCallback(
    (fields: {
      companyName: string;
      title: string;
      subtitle: string;
      department: string;
      notes: string;
    }): FactorySheetMeta => ({
      ...metaRef.current,
      companyName: sanitizeCompanyName(fields.companyName),
      title: fields.title.trim() || 'شيت رصيد المصنع',
      subtitle: fields.subtitle.trim(),
      department: fields.department.trim() || 'إدارة الإنتاج والتخطيط',
      notes: fields.notes.trim(),
      updatedAtIso: new Date().toISOString(),
    }),
    [],
  );

  draftMetaRef.current = buildNextMeta({
    companyName,
    title,
    subtitle,
    department,
    notes,
  });

  const flushDraftMeta = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const next = draftMetaRef.current;
    if (hasMetaChanged(metaRef.current, next)) {
      metaRef.current = next;
      onSaveMetaRef.current(next);
      setSettingsSavedState('saved');
    }
  }, []);

  // Sync local inputs only on closed -> open transition so auto-saves don't disrupt typing
  useEffect(() => {
    if (open && !wasOpenRef.current) {
      setCompanyName(meta.companyName ?? '');
      setLogoError(null);
      setProcessingLogo(false);
      setTitle(meta.title);
      setSubtitle(meta.subtitle);
      setDepartment(meta.department);
      setNotes(meta.notes);
      setSettingsSavedState('idle');
    }
    if (!open && wasOpenRef.current && timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    wasOpenRef.current = open;
  }, [open, meta]);

  // Flush pending text changes on pagehide/beforeunload while modal is open
  useEffect(() => {
    if (!open) return;
    const onUnload = () => flushDraftMeta();
    window.addEventListener('pagehide', onUnload);
    window.addEventListener('beforeunload', onUnload);
    return () => {
      window.removeEventListener('pagehide', onUnload);
      window.removeEventListener('beforeunload', onUnload);
    };
  }, [open, flushDraftMeta]);

  const scheduleMetaSave = (nextFields: {
    companyName: string;
    title: string;
    subtitle: string;
    department: string;
    notes: string;
  }) => {
    const nextMeta = buildNextMeta(nextFields);
    draftMetaRef.current = nextMeta;
    setSettingsSavedState('saving');
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      if (hasMetaChanged(metaRef.current, draftMetaRef.current)) {
        metaRef.current = draftMetaRef.current;
        onSaveMetaRef.current(draftMetaRef.current);
      }
      setSettingsSavedState('saved');
    }, SETTINGS_AUTOSAVE_DEBOUNCE_MS);
  };

  if (!open) return null;

  const handleClose = () => {
    flushDraftMeta();
    onClose();
  };

  const handleLogoFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Reset input value so selecting the same file again still triggers onChange
    e.target.value = '';
    if (!file) return;

    setLogoError(null);
    setProcessingLogo(true);
    try {
      const dataUrl = await processCompanyLogoFile(file);
      onSaveLogo(dataUrl && isSafeLogoDataUrl(dataUrl) ? dataUrl : null);
      setSettingsSavedState('saved');
    } catch (err) {
      setLogoError(
        err instanceof Error ? err.message : 'تعذر قراءة ملف الشعار.',
      );
    } finally {
      setProcessingLogo(false);
    }
  };

  const currentFields = { companyName, title, subtitle, department, notes };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0F172A]/45 flex items-center justify-center p-4 no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
    >
      <div className="bg-white border border-[#DDE3EC] rounded-lg w-full max-w-xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E2E8F0] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <h2 id="settings-modal-title" className="text-base font-semibold text-[#0F172A]">
              هوية الشركة وإعدادات الطباعة
            </h2>
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#14532D] whitespace-nowrap">
              {settingsSavedState === 'saving' ? (
                'جارٍ الحفظ...'
              ) : (
                <>
                  <Check className="w-3 h-3" />
                  {settingsSavedState === 'saved' ? 'حُفظ تلقائياً' : 'يُحفظ تلقائياً'}
                </>
              )}
            </span>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="إغلاق إعدادات الشيت"
            className="p-1.5 text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] rounded-md transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5 overflow-y-auto">
          {/* Company Branding Section */}
          <section className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-3.5">
            <div className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-[#172B4D]" />
              <h3 className="text-sm font-semibold text-[#0F172A]">
                اسم وشعار الشركة
              </h3>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-4">
              <div className="w-20 h-20 rounded-md border border-[#CBD5E1] bg-white flex items-center justify-center overflow-hidden shrink-0">
                {companyLogo && isSafeLogoDataUrl(companyLogo) ? (
                  <img
                    src={companyLogo}
                    alt={companyName.trim() || 'شعار الشركة'}
                    className="w-full h-full object-contain p-1.5"
                  />
                ) : (
                  <Building2 className="w-7 h-7 text-[#94A3B8]" />
                )}
              </div>

              <div className="flex-1 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={fileInputRef}
                    id="company-logo-input"
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
                    onChange={handleLogoFileChange}
                    className="sr-only"
                  />
                  <button
                    type="button"
                    disabled={processingLogo}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white text-[#172B4D] border border-[#CBD5E1] rounded-md hover:bg-[#F1F5F9] disabled:opacity-50 transition-colors"
                  >
                    <ImagePlus className="w-3.5 h-3.5" />
                    {processingLogo
                      ? 'جارٍ المعالجة...'
                      : companyLogo
                        ? 'تغيير الشعار'
                        : 'رفع شعار الشركة'}
                  </button>

                  {companyLogo && (
                    <button
                      type="button"
                      onClick={() => {
                        onSaveLogo(null);
                        setLogoError(null);
                        setSettingsSavedState('saved');
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#991B1B] bg-white border border-[#FECACA] rounded-md hover:bg-[#FEF2F2] transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      إزالة الشعار
                    </button>
                  )}
                </div>

                <p className="text-[11px] text-[#64748B]">
                  يظهر الشعار والاسم في أعلى البرنامج وفي ترويسة الطباعة (PNG / JPG / WebP / SVG). يُحفظ الشعار تلقائياً على هذا الجهاز.
                </p>

                {logoError && (
                  <p role="alert" className="text-xs font-medium text-[#991B1B]">
                    {logoError}
                  </p>
                )}
              </div>
            </div>

            <div>
              <label
                htmlFor="company-name"
                className="block text-xs font-medium text-[#334155] mb-1"
              >
                اسم الشركة
              </label>
              <input
                id="company-name"
                type="text"
                maxLength={100}
                value={companyName}
                onChange={(e) => {
                  const next = e.target.value;
                  setCompanyName(next);
                  scheduleMetaSave({ ...currentFields, companyName: next });
                }}
                onBlur={flushDraftMeta}
                placeholder="مثال: الشركة الهندسية للصناعات المعدنية"
                className="w-full h-9 px-3 text-sm bg-white border border-[#CBD5E1] rounded-md focus:outline-none focus:ring-2 focus:ring-[#172B4D]"
              />
            </div>
          </section>

          {/* Sheet Header Metadata */}
          <div className="space-y-3.5">
            <div>
              <label htmlFor="sheet-title" className="block text-xs font-medium text-[#334155] mb-1">
                عنوان الشيت
              </label>
              <input
                id="sheet-title"
                type="text"
                maxLength={120}
                value={title}
                onChange={(e) => {
                  const next = e.target.value;
                  setTitle(next);
                  scheduleMetaSave({ ...currentFields, title: next });
                }}
                onBlur={flushDraftMeta}
                className="w-full h-9 px-3 text-sm border border-[#CBD5E1] rounded-md focus:outline-none focus:ring-2 focus:ring-[#172B4D]"
              />
            </div>

            <div>
              <label htmlFor="sheet-dept" className="block text-xs font-medium text-[#334155] mb-1">
                اسم المصنع / الإدارة
              </label>
              <input
                id="sheet-dept"
                type="text"
                maxLength={100}
                value={department}
                onChange={(e) => {
                  const next = e.target.value;
                  setDepartment(next);
                  scheduleMetaSave({ ...currentFields, department: next });
                }}
                onBlur={flushDraftMeta}
                className="w-full h-9 px-3 text-sm border border-[#CBD5E1] rounded-md focus:outline-none focus:ring-2 focus:ring-[#172B4D]"
              />
            </div>

            <div>
              <label htmlFor="sheet-subtitle" className="block text-xs font-medium text-[#334155] mb-1">
                الوصف الفرعي / الوردية
              </label>
              <input
                id="sheet-subtitle"
                type="text"
                maxLength={200}
                value={subtitle}
                onChange={(e) => {
                  const next = e.target.value;
                  setSubtitle(next);
                  scheduleMetaSave({ ...currentFields, subtitle: next });
                }}
                onBlur={flushDraftMeta}
                className="w-full h-9 px-3 text-sm border border-[#CBD5E1] rounded-md focus:outline-none focus:ring-2 focus:ring-[#172B4D]"
              />
            </div>

            <div>
              <label htmlFor="sheet-notes" className="block text-xs font-medium text-[#334155] mb-1">
                ملاحظات عامة (تظهر في رأس الطباعة)
              </label>
              <textarea
                id="sheet-notes"
                rows={2}
                maxLength={500}
                value={notes}
                onChange={(e) => {
                  const next = e.target.value;
                  setNotes(next);
                  scheduleMetaSave({ ...currentFields, notes: next });
                }}
                onBlur={flushDraftMeta}
                className="w-full p-2.5 text-sm border border-[#CBD5E1] rounded-md focus:outline-none focus:ring-2 focus:ring-[#172B4D]"
              />
            </div>
          </div>

          <div className="pt-4 border-t border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => {
                flushDraftMeta();
                onClose();
                onRequestResetSeed();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#991B1B] border border-[#FECACA] bg-[#FEF2F2] rounded-md hover:bg-[#FEE2E2] transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              استعادة بيانات الـ PDF الأصلية
            </button>

            <button
              type="button"
              onClick={handleClose}
              disabled={processingLogo}
              className="px-5 py-2 text-sm font-medium bg-[#172B4D] text-white rounded-md hover:bg-[#1E3A66] disabled:opacity-50 transition-colors"
            >
              إغلاق
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
