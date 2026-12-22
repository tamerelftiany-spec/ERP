import { useState, type FormEvent } from 'react';
import { History, RotateCcw, Trash2, X } from 'lucide-react';
import type { SheetSnapshotRecord } from '../types/inventory';
import { formatNumber } from '../utils/calculations';

interface SnapshotsModalProps {
  open: boolean;
  snapshots: SheetSnapshotRecord[];
  onClose: () => void;
  onCreateSnapshot: (label: string, note: string) => void;
  onRestoreSnapshot: (snapshot: SheetSnapshotRecord) => void;
  onDeleteSnapshot: (snapshotId: string) => void;
}

export function SnapshotsModal({
  open,
  snapshots,
  onClose,
  onCreateSnapshot,
  onRestoreSnapshot,
  onDeleteSnapshot,
}: SnapshotsModalProps) {
  const [label, setLabel] = useState('');
  const [note, setNote] = useState('');

  if (!open) return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const defaultLabel = `نسخة ${new Date().toLocaleDateString('ar-EG')} — ${new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })}`;
    onCreateSnapshot(label.trim() || defaultLabel, note.trim());
    setLabel('');
    setNote('');
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0F172A]/45 flex items-center justify-center p-4 no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="snapshots-modal-title"
    >
      <div className="bg-white border border-[#DDE3EC] rounded-lg w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E2E8F0] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-[#172B4D]" />
            <h2 id="snapshots-modal-title" className="text-base font-semibold text-[#0F172A]">
              سجل النسخ المحفوظة
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق سجل النسخ"
            className="p-1.5 text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] rounded-md transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 bg-[#F8FAFC] border-b border-[#E2E8F0] space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              maxLength={120}
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="اسم النسخة (مثال: جرد وردية صباحية)"
              aria-label="اسم النسخة الجديدة"
              className="h-9 px-3 text-sm bg-white border border-[#CBD5E1] rounded-md focus:outline-none focus:ring-2 focus:ring-[#172B4D]"
            />
            <input
              type="text"
              maxLength={300}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="ملاحظة اختيارية..."
              aria-label="ملاحظة النسخة الجديدة"
              className="h-9 px-3 text-sm bg-white border border-[#CBD5E1] rounded-md focus:outline-none focus:ring-2 focus:ring-[#172B4D]"
            />
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              className="px-4 py-1.5 text-sm font-medium bg-[#172B4D] text-white rounded-md hover:bg-[#1E3A66] transition-colors"
            >
              حفظ نسخة من الشيت الحالي
            </button>
          </div>
        </form>

        <div className="flex-1 overflow-y-auto p-5">
          {snapshots.length === 0 ? (
            <div className="text-center py-8">
              <p className="text-sm font-medium text-[#334155]">لا توجد نسخ محفوظة بعد</p>
              <p className="text-xs text-[#64748B] mt-1">
                احفظ نسخة يومية لتوثيق الرصيد والعودة إليه في أي وقت.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#E2E8F0]">
              {snapshots.map((snap) => {
                const canRestore = Array.isArray(snap.items) && snap.items.length > 0;
                return (
                  <div
                    key={snap.id}
                    className="py-3.5 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#0F172A]">{snap.label}</p>
                      <p className="text-xs text-[#64748B] mt-0.5 tabular-nums">
                        {new Date(snap.createdAtIso).toLocaleString('ar-EG')} ·{' '}
                        {snap.itemCount} صنف · إجمالي الرصيد{' '}
                        <strong className="text-[#14532D]">
                          {formatNumber(snap.totalStock)}
                        </strong>
                        {snap.totalCutDone > 0
                          ? ` · تقطيع ${formatNumber(snap.totalCutDone)}`
                          : ''}
                      </p>
                      {snap.note && (
                        <p className="text-xs text-[#475569] mt-1">{snap.note}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {canRestore && (
                        <button
                          type="button"
                          onClick={() => onRestoreSnapshot(snap)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#172B4D] border border-[#CBD5E1] rounded-md hover:bg-[#F1F5F9] transition-colors"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          استرجاع
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onDeleteSnapshot(snap.id)}
                        aria-label={`حذف النسخة ${snap.label}`}
                        className="p-1.5 text-[#64748B] hover:text-[#B91C1C] hover:bg-[#FEE2E2] rounded-md transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
