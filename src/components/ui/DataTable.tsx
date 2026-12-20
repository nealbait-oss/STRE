import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight } from 'lucide-react';

export interface DataTableColumn<T> {
  key: string;
  header: string;
  align?: 'left' | 'right' | 'center';
  widthClass?: string;
  sortable?: boolean;
  sortAccessor?: (row: T) => string | number;
  render: (row: T) => React.ReactNode;
}

interface DataTableProps<T extends { id: string }> {
  data: T[];
  columns: DataTableColumn<T>[];
  selectedRowId?: string | null;
  onRowClick?: (row: T) => void;
  selectable?: boolean;
  selectedIds?: Set<string>;
  onToggleSelect?: (id: string) => void;
  onToggleSelectAll?: (ids: string[]) => void;
  pageSize?: number;
  emptyTitle?: string;
  emptyDescription?: string;
}

export function DataTable<T extends { id: string }>({
  data,
  columns,
  selectedRowId,
  onRowClick,
  selectable = false,
  selectedIds,
  onToggleSelect,
  onToggleSelectAll,
  pageSize = 10,
  emptyTitle = 'Sin registros para mostrar',
  emptyDescription = 'Ajusta los filtros activos o crea un nuevo registro.',
}: DataTableProps<T>) {
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);

  const sorted = useMemo(() => {
    if (!sortKey) return data;
    const col = columns.find((c) => c.key === sortKey);
    if (!col?.sortAccessor) return data;
    const accessor = col.sortAccessor;
    return [...data].sort((a, b) => {
      const av = accessor(a);
      const bv = accessor(b);
      if (typeof av === 'number' && typeof bv === 'number') {
        return sortDir === 'asc' ? av - bv : bv - av;
      }
      return sortDir === 'asc'
        ? String(av).localeCompare(String(bv), 'es')
        : String(bv).localeCompare(String(av), 'es');
    });
  }, [data, columns, sortKey, sortDir]);

  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * pageSize;
  const visibleRows = sorted.slice(startIdx, startIdx + pageSize);

  const handleSort = (key: string) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  const allVisibleSelected =
    selectable &&
    visibleRows.length > 0 &&
    visibleRows.every((r) => selectedIds?.has(r.id));

  return (
    <div className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-[#FFFFFF]">
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left">
          <thead className="sticky top-0 z-10 border-b border-[#E2E8F0] bg-[#F8FAFC]">
            <tr>
              {selectable && (
                <th className="w-9 px-4 py-3">
                  <input
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={() => onToggleSelectAll?.(visibleRows.map((r) => r.id))}
                    aria-label="Seleccionar filas visibles"
                    className="h-3.5 w-3.5 rounded border border-[#CBD5E1] bg-[#FFFFFF] accent-[#2563EB] cursor-pointer"
                  />
                </th>
              )}

              {columns.map((col) => {
                const alignCls =
                  col.align === 'right'
                    ? 'text-right'
                    : col.align === 'center'
                      ? 'text-center'
                      : 'text-left';

                return (
                  <th
                    key={col.key}
                    className={`px-5 py-3 text-[12.5px] font-medium text-[#64748B] whitespace-nowrap ${alignCls} ${
                      col.widthClass ?? ''
                    }`}
                  >
                    {col.sortable && col.sortAccessor ? (
                      <button
                        type="button"
                        onClick={() => handleSort(col.key)}
                        className={`inline-flex items-center gap-1 hover:text-[#0F172A] transition-colors ${
                          col.align === 'right' ? 'flex-row-reverse' : ''
                        }`}
                      >
                        <span>{col.header}</span>
                        {sortKey === col.key ? (
                          sortDir === 'asc' ? (
                            <ArrowUp className="h-3 w-3 text-[#2563EB]" strokeWidth={1.75} />
                          ) : (
                            <ArrowDown className="h-3 w-3 text-[#2563EB]" strokeWidth={1.75} />
                          )
                        ) : (
                          <ArrowUpDown className="h-3 w-3 text-[#94A3B8]" strokeWidth={1.5} />
                        )}
                      </button>
                    ) : (
                      col.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>

          <tbody className="divide-y divide-[#F1F5F9]">
            {visibleRows.length === 0 ? (
              <tr>
                <td
                  colSpan={columns.length + (selectable ? 1 : 0)}
                  className="px-6 py-12 text-center"
                >
                  <p className="text-[13.5px] font-semibold text-[#334155]">{emptyTitle}</p>
                  <p className="mt-1 text-[12.5px] text-[#64748B]">{emptyDescription}</p>
                </td>
              </tr>
            ) : (
              visibleRows.map((row) => {
                const isSelected = selectedRowId === row.id || selectedIds?.has(row.id);
                return (
                  <tr
                    key={row.id}
                    onClick={() => onRowClick?.(row)}
                    className={`transition-colors duration-100 ${
                      onRowClick ? 'cursor-pointer' : ''
                    } ${
                      isSelected
                        ? 'bg-blue-50/70'
                        : 'hover:bg-[#F8FAFC]'
                    }`}
                  >
                    {selectable && (
                      <td
                        className="w-9 px-3.5 py-3.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          checked={Boolean(selectedIds?.has(row.id))}
                          onChange={() => onToggleSelect?.(row.id)}
                          aria-label="Seleccionar fila"
                          className="h-3.5 w-3.5 rounded-[3px] border border-[#CBD5E1] bg-[#FFFFFF] accent-[#2563EB] cursor-pointer"
                        />
                      </td>
                    )}

                    {columns.map((col) => {
                      const alignCls =
                        col.align === 'right'
                          ? 'text-right'
                          : col.align === 'center'
                            ? 'text-center'
                            : 'text-left';

                      return (
                        <td
                          key={col.key}
                          className={`px-5 py-3.5 text-[13.5px] text-[#0F172A] align-middle ${alignCls} ${
                            col.widthClass ?? ''
                          }`}
                        >
                          {col.render(row)}
                        </td>
                      );
                    })}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#F1F5F9] bg-[#FFFFFF] px-5 py-3 text-[12px] text-[#64748B]">
          <span className="font-mono tabular-nums">
            {startIdx + 1}–{Math.min(startIdx + pageSize, sorted.length)} de {sorted.length}
          </span>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex h-7 items-center gap-1 rounded-[6px] border border-[#CBD5E1] bg-[#FFFFFF] px-2.5 text-[11.5px] font-medium text-[#334155] hover:bg-[#F1F5F9] disabled:opacity-40"
            >
              <ChevronLeft className="h-3 w-3" />
              Ant.
            </button>
            <span className="font-mono text-[11px] text-[#64748B] px-1">
              {safePage}/{totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex h-7 items-center gap-1 rounded-[6px] border border-[#CBD5E1] bg-[#FFFFFF] px-2.5 text-[11.5px] font-medium text-[#334155] hover:bg-[#F1F5F9] disabled:opacity-40"
            >
              Sig.
              <ChevronRight className="h-3 w-3" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
