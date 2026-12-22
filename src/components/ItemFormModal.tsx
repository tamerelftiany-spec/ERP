import { useEffect, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import {
  STAGE_DEFINITIONS,
  type InventoryItem,
  type StageKey,
} from '../types/inventory';
import {
  computeRow,
  formatNumber,
  sanitizeQuantity,
  toSafeDocumentId,
  validateItemInput,
} from '../utils/calculations';

interface ItemFormModalProps {
  open: boolean;
  initialItem: InventoryItem | null;
  nextOrder: number;
  existingCodes: string[];
  availableModels: string[];
  onClose: () => void;
  onSave: (item: InventoryItem, isNew: boolean) => void;
}

export function ItemFormModal({
  open,
  initialItem,
  nextOrder,
  existingCodes,
  availableModels,
  onClose,
  onSave,
}: ItemFormModalProps) {
  const isNew = !initialItem;
  const [order, setOrder] = useState(String(nextOrder));
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [model, setModel] = useState('RT95');
  const [notes, setNotes] = useState('');
  const [dailySupply, setDailySupply] = useState('0');
  const [cutDone, setCutDone] = useState('0');
  const [stages, setStages] = useState<Record<StageKey, string>>({
    shears: '0',
    pressRear1: '0',
    pressMain: '0',
    mid1: '0',
    welding: '0',
    mid2: '0',
    surface: '0',
    finalAssembly: '0',
    finished: '0',
  });
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    if (initialItem) {
      setOrder(String(initialItem.order));
      setCode(initialItem.code);
      setName(initialItem.name);
      setModel(initialItem.model);
      setNotes(initialItem.notes ?? '');
      setDailySupply(String(initialItem.dailySupply));
      setCutDone(String(initialItem.cutDone));
      setStages({
        shears: String(initialItem.shears),
        pressRear1: String(initialItem.pressRear1),
        pressMain: String(initialItem.pressMain),
        mid1: String(initialItem.mid1),
        welding: String(initialItem.welding),
        mid2: String(initialItem.mid2),
        surface: String(initialItem.surface),
        finalAssembly: String(initialItem.finalAssembly),
        finished: String(initialItem.finished),
      });
    } else {
      setOrder(String(nextOrder));
      setCode(`NH${nextOrder + 5}`);
      setName('');
      setModel(availableModels[0] || 'RT95');
      setNotes('');
      setDailySupply('0');
      setCutDone('0');
      setStages({
        shears: '0',
        pressRear1: '0',
        pressMain: '0',
        mid1: '0',
        welding: '0',
        mid2: '0',
        surface: '0',
        finalAssembly: '0',
        finished: '0',
      });
    }
  }, [open, initialItem, nextOrder, availableModels]);

  if (!open) return null;

  const previewItem: InventoryItem = {
    id: initialItem?.id ?? toSafeDocumentId(code || `item_${nextOrder}`),
    order: sanitizeQuantity(order),
    code: code.trim(),
    name: name.trim(),
    model: model.trim(),
    shears: sanitizeQuantity(stages.shears),
    pressRear1: sanitizeQuantity(stages.pressRear1),
    pressMain: sanitizeQuantity(stages.pressMain),
    mid1: sanitizeQuantity(stages.mid1),
    welding: sanitizeQuantity(stages.welding),
    mid2: sanitizeQuantity(stages.mid2),
    surface: sanitizeQuantity(stages.surface),
    finalAssembly: sanitizeQuantity(stages.finalAssembly),
    finished: sanitizeQuantity(stages.finished),
    dailySupply: sanitizeQuantity(dailySupply),
    cutDone: sanitizeQuantity(cutDone),
    countShears: initialItem?.countShears ?? null,
    countPressRear1: initialItem?.countPressRear1 ?? null,
    countPressMain: initialItem?.countPressMain ?? null,
    countMid1: initialItem?.countMid1 ?? null,
    countWelding: initialItem?.countWelding ?? null,
    countMid2: initialItem?.countMid2 ?? null,
    countSurface: initialItem?.countSurface ?? null,
    countFinalAssembly: initialItem?.countFinalAssembly ?? null,
    countFinished: initialItem?.countFinished ?? null,
    notes: notes.trim(),
  };

  const computed = computeRow(previewItem);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const validation = validateItemInput({ code, name, model, notes });
    if (!validation.ok) {
      setError(validation.error || 'يرجى التحقق من البيانات المدخلة.');
      return;
    }

    const normalizedCode = code.trim().toLowerCase();
    const conflict = existingCodes.some(
      (c) =>
        c.trim().toLowerCase() === normalizedCode &&
        (!initialItem || c.trim().toLowerCase() !== initialItem.code.trim().toLowerCase()),
    );
    if (conflict) {
      setError(`كود الصنف «${code.trim()}» موجود بالفعل في الشيت.`);
      return;
    }

    onSave(previewItem, isNew);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0F172A]/45 flex items-center justify-center p-4 no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="item-modal-title"
    >
      <div className="bg-white border border-[#DDE3EC] rounded-lg w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E2E8F0] flex items-center justify-between">
          <h2 id="item-modal-title" className="text-base font-semibold text-[#0F172A]">
            {isNew ? 'إضافة صنف جديد' : `تعديل بيانات الصنف — ${initialItem.code}`}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة الصنف"
            className="p-1.5 text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] rounded-md transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto p-6 space-y-5">
          {error && (
            <div className="text-sm text-[#991B1B] bg-[#FEE2E2] border border-[#FECACA] rounded-md px-3.5 py-2.5">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
            <div className="sm:col-span-2">
              <label htmlFor="item-order" className="block text-xs font-medium text-[#334155] mb-1">
                الترتيب (م)
              </label>
              <input
                id="item-order"
                type="text"
                inputMode="numeric"
                dir="ltr"
                value={order}
                onChange={(e) => setOrder(e.target.value)}
                className="w-full h-9 px-3 text-sm tabular-nums border border-[#CBD5E1] rounded-md focus:outline-none focus:ring-2 focus:ring-[#172B4D]"
              />
            </div>

            <div className="sm:col-span-3">
              <label htmlFor="item-code" className="block text-xs font-medium text-[#334155] mb-1">
                كود الصنف *
              </label>
              <input
                id="item-code"
                type="text"
                dir="ltr"
                maxLength={32}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="NH85"
                className="w-full h-9 px-3 text-sm font-mono border border-[#CBD5E1] rounded-md focus:outline-none focus:ring-2 focus:ring-[#172B4D]"
              />
            </div>

            <div className="sm:col-span-4">
              <label htmlFor="item-name" className="block text-xs font-medium text-[#334155] mb-1">
                اسم الصنف *
              </label>
              <input
                id="item-name"
                type="text"
                maxLength={120}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="مثال: حامل فرامل خلفي"
                className="w-full h-9 px-3 text-sm border border-[#CBD5E1] rounded-md focus:outline-none focus:ring-2 focus:ring-[#172B4D]"
              />
            </div>

            <div className="sm:col-span-3">
              <label htmlFor="item-model" className="block text-xs font-medium text-[#334155] mb-1">
                الموديل
              </label>
              <input
                id="item-model"
                type="text"
                dir="ltr"
                maxLength={32}
                list="factory-models-list"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder="RT95"
                className="w-full h-9 px-3 text-sm font-mono border border-[#CBD5E1] rounded-md focus:outline-none focus:ring-2 focus:ring-[#172B4D]"
              />
              <datalist id="factory-models-list">
                {availableModels.map((m) => (
                  <option key={m} value={m} />
                ))}
              </datalist>
            </div>
          </div>

          <div className="pt-2 border-t border-[#E2E8F0]">
            <p className="text-xs font-semibold text-[#172B4D] mb-3">
              كميات مراحل الإنتاج
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {STAGE_DEFINITIONS.map((stage) => (
                <div key={stage.key}>
                  <label
                    htmlFor={`stage-${stage.key}`}
                    className="block text-xs text-[#475569] mb-1"
                  >
                    {stage.label}
                  </label>
                  <input
                    id={`stage-${stage.key}`}
                    type="text"
                    inputMode="numeric"
                    dir="ltr"
                    value={stages[stage.key]}
                    onChange={(e) =>
                      setStages((prev) => ({ ...prev, [stage.key]: e.target.value }))
                    }
                    className="w-full h-9 px-3 text-sm tabular-nums border border-[#CBD5E1] rounded-md focus:outline-none focus:ring-2 focus:ring-[#172B4D]"
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[#E2E8F0]">
            <div>
              <label htmlFor="item-supply" className="block text-xs font-medium text-[#92400E] mb-1">
                متبقي توريد لليوم
              </label>
              <input
                id="item-supply"
                type="text"
                inputMode="numeric"
                dir="ltr"
                value={dailySupply}
                onChange={(e) => setDailySupply(e.target.value)}
                className="w-full h-9 px-3 text-sm tabular-nums bg-[#FFFBEB] border border-[#FCD34D] rounded-md focus:outline-none focus:ring-2 focus:ring-[#92400E]"
              />
            </div>

            <div>
              <label htmlFor="item-cut" className="block text-xs font-medium text-[#0C4A6E] mb-1">
                ماتم تقطيعه (شيت التقطيع)
              </label>
              <input
                id="item-cut"
                type="text"
                inputMode="numeric"
                dir="ltr"
                value={cutDone}
                onChange={(e) => setCutDone(e.target.value)}
                className="w-full h-9 px-3 text-sm tabular-nums bg-[#F0F9FF] border border-[#7DD3FC] rounded-md focus:outline-none focus:ring-2 focus:ring-[#2E75B6]"
              />
            </div>
          </div>

          {/* Live formula preview strip */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 bg-[#F8FAFC] border border-[#E2E8F0] rounded-md p-3 text-center text-xs">
            <div>
              <span className="block text-[#64748B]">إجمالي المصنع</span>
              <strong className="tabular-nums text-sm text-[#14532D]">
                {formatNumber(computed.factoryTotal)}
              </strong>
            </div>
            <div>
              <span className="block text-[#64748B]">مطلوب مقصات</span>
              <strong className="tabular-nums text-sm text-[#0F172A]">
                {formatNumber(computed.requiredFromShears)}
              </strong>
            </div>
            <div>
              <span className="block text-[#64748B]">مطلوب مكابس</span>
              <strong className="tabular-nums text-sm text-[#0F172A]">
                {formatNumber(computed.requiredFromPresses)}
              </strong>
            </div>
            <div>
              <span className="block text-[#64748B]">مطلوب لحام</span>
              <strong className="tabular-nums text-sm text-[#0F172A]">
                {formatNumber(computed.requiredFromWelding)}
              </strong>
            </div>
            <div>
              <span className="block text-[#64748B]">المتبقي تقطيع</span>
              <strong className="tabular-nums text-sm text-[#0C4A6E]">
                {formatNumber(computed.cutRemaining)}
              </strong>
            </div>
          </div>

          <div>
            <label htmlFor="item-notes" className="block text-xs font-medium text-[#334155] mb-1">
              ملاحظات الصنف
            </label>
            <textarea
              id="item-notes"
              rows={2}
              maxLength={300}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="ملاحظات اختيارية..."
              className="w-full p-2.5 text-sm border border-[#CBD5E1] rounded-md focus:outline-none focus:ring-2 focus:ring-[#172B4D]"
            />
          </div>

          <div className="pt-3 border-t border-[#E2E8F0] flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-[#475569] border border-[#CBD5E1] rounded-md hover:bg-[#F8FAFC] transition-colors"
            >
              إلغاء
            </button>
            <button
              type="submit"
              className="px-5 py-2 text-sm font-medium bg-[#172B4D] text-white rounded-md hover:bg-[#1E3A66] transition-colors"
            >
              {isNew ? 'إضافة الصنف' : 'حفظ التعديلات'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
