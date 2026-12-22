import {
  STAGE_DEFINITIONS,
  type ComputedInventoryItem,
  type SheetSummary,
} from '../types/inventory';
import { formatNumber } from '../utils/calculations';

interface SummaryOverviewProps {
  rows: ComputedInventoryItem[];
  summary: SheetSummary;
  onSelectModel: (model: string) => void;
  onSelectStatus: (status: 'all' | 'deficit' | 'zero' | 'cut_active') => void;
}

export function SummaryOverview({
  rows,
  summary,
  onSelectModel,
  onSelectStatus,
}: SummaryOverviewProps) {
  const maxStageTotal = Math.max(
    1,
    ...STAGE_DEFINITIONS.map((s) => summary.stageTotals[s.key]),
  );

  const deficitItems = rows
    .filter((r) => r.requiredFromShears > 0)
    .sort((a, b) => b.requiredFromShears - a.requiredFromShears)
    .slice(0, 12);

  const zeroStockItems = rows.filter((r) => r.factoryTotal === 0);

  return (
    <div className="space-y-6">
      {/* Top 4-column flat summary strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 bg-white border border-[#DDE3EC] rounded-lg divide-y sm:divide-y-0 sm:divide-x sm:divide-x-reverse divide-[#E2E8F0]">
        <div className="p-5">
          <p className="text-xs font-medium text-[#64748B] mb-1">إجمالي رصيد المصنع</p>
          <p className="text-2xl font-bold tabular-nums text-[#14532D]">
            {formatNumber(summary.totalStock)}
          </p>
          <p className="text-xs text-[#64748B] mt-1">
            عبر {summary.itemCount} صنف في 9 مراحل إنتاج
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-[#64748B] mb-1">المنتج التام الجاهز</p>
          <p className="text-2xl font-bold tabular-nums text-[#172B4D]">
            {formatNumber(summary.stageTotals.finished)}
          </p>
          <p className="text-xs text-[#64748B] mt-1">
            {summary.totalStock > 0
              ? `${((summary.stageTotals.finished / summary.totalStock) * 100).toFixed(1)}% من إجمالي الرصيد`
              : 'لا يوجد رصيد مسجل'}
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-[#64748B] mb-1">إجمالي متبقي توريد اليوم</p>
          <p className="text-2xl font-bold tabular-nums text-[#92400E]">
            {formatNumber(summary.totalDailySupply)}
          </p>
          <p className="text-xs text-[#64748B] mt-1">
            أصناف بها عجز للتصنيع:{' '}
            <span className="tabular-nums font-semibold text-[#0F172A]">
              {summary.deficitItemCount}
            </span>
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs font-medium text-[#64748B] mb-1">إجمالي ما تم تقطيعه</p>
          <p className="text-2xl font-bold tabular-nums text-[#0C4A6E]">
            {formatNumber(summary.totalCutDone)}
          </p>
          <p className="text-xs text-[#64748B] mt-1">
            أصناف برصيد صفري:{' '}
            <span className="tabular-nums font-semibold text-[#0F172A]">
              {summary.zeroStockCount}
            </span>
          </p>
        </div>
      </div>

      {/* Stage distribution + Model comparison */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 bg-white border border-[#DDE3EC] rounded-lg p-5">
          <div className="flex items-center justify-between mb-4 pb-3 border-b border-[#E2E8F0]">
            <h2 className="text-base font-semibold text-[#0F172A]">
              توزيع الرصيد حسب مراحل الإنتاج
            </h2>
            <span className="text-xs text-[#64748B]">الكمية بالقطعة</span>
          </div>
          <div className="space-y-3">
            {STAGE_DEFINITIONS.map((stage) => {
              const qty = summary.stageTotals[stage.key];
              const pct = (qty / maxStageTotal) * 100;
              const share =
                summary.totalStock > 0 ? (qty / summary.totalStock) * 100 : 0;
              return (
                <div key={stage.key} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#1E293B]">{stage.label}</span>
                    <div className="flex items-center gap-3 tabular-nums">
                      <span className="text-[#64748B]">{share.toFixed(1)}%</span>
                      <span className="font-semibold text-[#0F172A] min-w-[64px] text-left">
                        {formatNumber(qty)}
                      </span>
                    </div>
                  </div>
                  <div className="h-2.5 w-full bg-[#F1F5F9] rounded-sm overflow-hidden">
                    <div
                      className={`h-full transition-all duration-300 ${
                        stage.key === 'finished'
                          ? 'bg-[#14532D]'
                          : stage.key === 'pressRear1' || stage.key === 'pressMain'
                            ? 'bg-[#172B4D]'
                            : stage.key === 'welding'
                              ? 'bg-[#2E75B6]'
                              : 'bg-[#64748B]'
                      }`}
                      style={{ width: `${Math.max(qty > 0 ? 1.5 : 0, pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-[#DDE3EC] rounded-lg p-5 flex flex-col">
          <div className="flex items-center justify-between mb-4 pb-3 border-b border-[#E2E8F0]">
            <h2 className="text-base font-semibold text-[#0F172A]">
              ملخص الموديلات
            </h2>
            <span className="text-xs text-[#64748B]">انقر لعرض أصناف الموديل</span>
          </div>
          <div className="overflow-x-auto flex-1">
            <table className="w-full text-right text-sm">
              <thead>
                <tr className="text-xs text-[#64748B] border-b border-[#E2E8F0]">
                  <th className="py-2 font-medium">الموديل</th>
                  <th className="py-2 font-medium text-center">الأصناف</th>
                  <th className="py-2 font-medium text-center">المكابس</th>
                  <th className="py-2 font-medium text-center">اللحام</th>
                  <th className="py-2 font-medium text-center">التام</th>
                  <th className="py-2 font-medium text-left">الإجمالي</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {summary.modelStats.map((m) => (
                  <tr key={m.model} className="hover:bg-[#F8FAFC] transition-colors">
                    <td className="py-3">
                      <button
                        type="button"
                        onClick={() => onSelectModel(m.model)}
                        className="font-mono font-semibold text-[#172B4D] hover:underline"
                      >
                        {m.model}
                      </button>
                    </td>
                    <td className="py-3 text-center tabular-nums text-[#475569]">
                      {m.itemCount}
                    </td>
                    <td className="py-3 text-center tabular-nums text-[#475569]">
                      {formatNumber(m.presses)}
                    </td>
                    <td className="py-3 text-center tabular-nums text-[#475569]">
                      {formatNumber(m.welding)}
                    </td>
                    <td className="py-3 text-center tabular-nums text-[#14532D] font-medium">
                      {formatNumber(m.finished)}
                    </td>
                    <td className="py-3 text-left tabular-nums font-bold text-[#0F172A]">
                      {formatNumber(m.totalStock)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Watchlist: Deficits & Zero Stock */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-[#DDE3EC] rounded-lg p-5">
          <div className="flex items-center justify-between mb-3 pb-3 border-b border-[#E2E8F0]">
            <h2 className="text-base font-semibold text-[#0F172A]">
              الأصناف المطلوب تصنيعها (عجز التوريد)
            </h2>
            {deficitItems.length > 0 && (
              <button
                type="button"
                onClick={() => onSelectStatus('deficit')}
                className="text-xs font-medium text-[#1D4ED8] hover:underline"
              >
                عرض في الشيت
              </button>
            )}
          </div>
          {deficitItems.length === 0 ? (
            <p className="text-sm text-[#64748B] py-4">
              لا توجد أصناف بها عجز حالياً. أدخل قيم «متبقي توريد لليوم» في شيت رصيد المصنع لاحتساب الاحتياجات تلقائياً.
            </p>
          ) : (
            <div className="divide-y divide-[#E2E8F0]">
              {deficitItems.map((item) => (
                <div
                  key={item.id}
                  className="py-2.5 flex items-center justify-between text-sm"
                >
                  <div>
                    <span className="font-mono text-xs font-semibold text-[#172B4D] ml-2">
                      {item.code}
                    </span>
                    <span className="text-[#0F172A]">{item.name}</span>
                  </div>
                  <span className="tabular-nums font-semibold text-[#991B1B]">
                    +{formatNumber(item.requiredFromShears)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white border border-[#DDE3EC] rounded-lg p-5">
          <div className="flex items-center justify-between mb-3 pb-3 border-b border-[#E2E8F0]">
            <h2 className="text-base font-semibold text-[#0F172A]">
              الأصناف ذات الرصيد الصفري
            </h2>
            {zeroStockItems.length > 0 && (
              <button
                type="button"
                onClick={() => onSelectStatus('zero')}
                className="text-xs font-medium text-[#1D4ED8] hover:underline"
              >
                عرض في الشيت
              </button>
            )}
          </div>
          {zeroStockItems.length === 0 ? (
            <p className="text-sm text-[#64748B] py-4">
              جميع الأصناف المسجلة تحتوي على رصيد في إحدى مراحل الإنتاج.
            </p>
          ) : (
            <div className="divide-y divide-[#E2E8F0]">
              {zeroStockItems.map((item) => (
                <div
                  key={item.id}
                  className="py-2.5 flex items-center justify-between text-sm"
                >
                  <div>
                    <span className="font-mono text-xs font-semibold text-[#172B4D] ml-2">
                      {item.code}
                    </span>
                    <span className="text-[#0F172A]">{item.name}</span>
                  </div>
                  <span className="font-mono text-xs text-[#64748B]">
                    {item.model} · رصيد 0
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
