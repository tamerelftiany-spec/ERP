import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import type { SortConfig, SortKey } from '../types/inventory';

interface SortableHeaderButtonProps {
  label: string;
  sortKey: SortKey;
  sort: SortConfig;
  onSort: (key: SortKey) => void;
  align?: 'center' | 'right';
}

export function SortableHeaderButton({
  label,
  sortKey,
  sort,
  onSort,
  align = 'center',
}: SortableHeaderButtonProps) {
  const active = sort.key === sortKey;
  return (
    <button
      type="button"
      onClick={() => onSort(sortKey)}
      title={`ترتيب حسب ${label}`}
      className={`w-full inline-flex items-center gap-1 leading-tight transition-opacity hover:opacity-100 focus:outline-none focus-visible:underline ${
        align === 'right' ? 'justify-between text-right' : 'justify-center text-center'
      } ${active ? 'opacity-100' : 'opacity-90'}`}
    >
      <span>{label}</span>
      {active ? (
        sort.direction === 'asc' ? (
          <ArrowUp className="w-3 h-3 shrink-0" aria-hidden="true" />
        ) : (
          <ArrowDown className="w-3 h-3 shrink-0" aria-hidden="true" />
        )
      ) : (
        <ArrowUpDown
          className="w-2.5 h-2.5 shrink-0 opacity-45"
          aria-hidden="true"
        />
      )}
    </button>
  );
}
