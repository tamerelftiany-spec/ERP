import { useEffect, useRef, useState } from 'react';
import { formatNumber, parseOptionalCount, sanitizeQuantity } from '../utils/calculations';

interface EditableNumberCellProps {
  value: number | null | undefined;
  rowIndex: number;
  colKey: string;
  ariaLabel: string;
  nullable?: boolean;
  highlightClass?: string;
  mutedZero?: boolean;
  bold?: boolean;
  onCommit: (nextValue: number | null) => void;
  onNavigate?: (deltaRow: number, deltaCol: number) => void;
}

export function EditableNumberCell({
  value,
  rowIndex,
  colKey,
  ariaLabel,
  nullable = false,
  highlightClass = '',
  mutedZero = true,
  bold = false,
  onCommit,
  onNavigate,
}: EditableNumberCellProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const draftRef = useRef(draft);
  const valueRef = useRef(value);
  const onCommitRef = useRef(onCommit);
  const committedRef = useRef(false);

  draftRef.current = draft;
  valueRef.current = value;
  onCommitRef.current = onCommit;

  useEffect(() => {
    if (!editing) return;
    committedRef.current = false;
    inputRef.current?.focus();
    inputRef.current?.select();

    const flushIfNeeded = () => {
      if (committedRef.current) return;
      committedRef.current = true;
      if (nullable) {
        const next = parseOptionalCount(draftRef.current);
        if (next !== (valueRef.current ?? null)) {
          onCommitRef.current(next);
        }
      } else {
        const next = sanitizeQuantity(draftRef.current);
        if (next !== (valueRef.current ?? 0)) {
          onCommitRef.current(next);
        }
      }
    };

    window.addEventListener('pagehide', flushIfNeeded);
    window.addEventListener('beforeunload', flushIfNeeded);
    return () => {
      window.removeEventListener('pagehide', flushIfNeeded);
      window.removeEventListener('beforeunload', flushIfNeeded);
    };
  }, [editing, nullable]);

  const startEdit = () => {
    committedRef.current = false;
    setDraft(value === null || value === undefined ? '' : value === 0 && !nullable ? '0' : String(value));
    setEditing(true);
  };

  const commit = (moveRow = 0, moveCol = 0) => {
    if (committedRef.current) {
      setEditing(false);
      return;
    }
    committedRef.current = true;
    setEditing(false);
    if (nullable) {
      const next = parseOptionalCount(draft);
      if (next !== (value ?? null)) {
        onCommit(next);
      }
    } else {
      const next = sanitizeQuantity(draft);
      if (next !== (value ?? 0)) {
        onCommit(next);
      }
    }
    if ((moveRow !== 0 || moveCol !== 0) && onNavigate) {
      onNavigate(moveRow, moveCol);
    }
  };

  if (editing) {
    return (
      <td className={`p-0 align-middle bg-white ${highlightClass}`}>
        <input
          ref={inputRef}
          type="text"
          inputMode="numeric"
          dir="ltr"
          aria-label={ariaLabel}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => commit(0, 0)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              commit(e.shiftKey ? -1 : 1, 0);
            } else if (e.key === 'Tab') {
              e.preventDefault();
              commit(0, e.shiftKey ? -1 : 1);
            } else if (e.key === 'Escape') {
              e.preventDefault();
              setEditing(false);
            }
          }}
          className="w-full h-9 px-2 text-center tabular-nums text-[13px] font-medium text-[#0F172A] bg-[#EFF6FF] outline-none ring-2 ring-inset ring-[#1D4ED8]"
        />
      </td>
    );
  }

  const display =
    value === null || value === undefined
      ? ''
      : formatNumber(value);
  const isZero = value === 0;

  return (
    <td
      data-cell-coord={`${rowIndex}:${colKey}`}
      className={`p-0 align-middle transition-colors ${highlightClass}`}
    >
      <button
        type="button"
        onClick={startEdit}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            onNavigate?.(1, 0);
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            onNavigate?.(-1, 0);
          } else if (e.key === 'ArrowLeft') {
            e.preventDefault();
            onNavigate?.(0, 1);
          } else if (e.key === 'ArrowRight') {
            e.preventDefault();
            onNavigate?.(0, -1);
          }
        }}
        data-row={rowIndex}
        data-col={colKey}
        dir="ltr"
        aria-label={ariaLabel}
        title="انقر لتعديل القيمة"
        className={`w-full h-[34px] px-1 text-center tabular-nums text-[12.5px] focus:outline-none focus:ring-2 focus:ring-inset focus:ring-[#1D4ED8] hover:bg-[#1D4ED8]/8 transition-colors ${
          bold ? 'font-semibold' : 'font-normal'
        } ${
          isZero && mutedZero ? 'text-[#94A3B8]' : 'text-[#0F172A]'
        }`}
      >
        {display}
      </button>
    </td>
  );
}
