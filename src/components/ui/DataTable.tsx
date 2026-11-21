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
    <div className="overflow-hidden rounded-[6px] border border-white/[0.07] bg-[#12151B]">
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left">
          <thead className="sticky top-0 z-10 border-b border-white/[0.07] bg-[#0F1217]">
            <tr>
              {selectable && (
                <th className="w-9 px-3.5 py-2.5">
                  <input
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={() => onToggleSelectAll?.(visibleRows.map((r) => r.id))}
                    aria-label="Seleccionar filas visibles"
                    className="h-3.5 w-3.5 rounded-[2px] border border-white/20 bg-[#0B0D10] accent-[#FFFFFF] cursor-pointer"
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
                    className={`px-4 py-2.5 text-[10.5px] font-medium uppercase tracking-[0.06em] text-[#6B7280] whitespace-nowrap ${alignCls} ${
                      col.widthClass ?? ''
                    }`}
                  >
                    {col.sortable && col.sortAccessor ? (
                      <button
                        type="button"
                        onClick={() => handleSort(col.key)}
                        className={`inline-flex items-center gap-1 hover:text-[#FFFFFF] transition-colors ${
                          col.align === 'right' ? 'flex-row-reverse' : ''
                        }`}
                      >
                        <span>{col.header}</span>
                        {sortKey === col.key ? (
                          sortDir === 'asc' ? (
                            <ArrowUp className="h-3 w-3 text-[#FFFFFF]" strokeWidth={1.75} />
                          ) : (
                            <ArrowDown className="h-3 w-3 text-[#FFFFFF]" strokeWidth={1.75} />
                          )
                        ) : (
                          <ArrowUpDown className="h-3 w-3 text-[#4B5563]" strokeWidth={1.5} />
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

          <tbody className="divide-y divide-white/[0.05]">
            {visibleRows.length === 0 ? (
              <tr>
                <td
                  colSpan={columns.length + (selectable ? 1 : 0)}
                  className="px-6 py-12 text-center"
                >
                  <p className="text-[13px] font-medium text-[#D1D5DB]">{emptyTitle}</p>
                  <p className="mt-1 text-[12px] text-[#6B7280]">{emptyDescription}</p>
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
                        ? 'bg-white/[0.06]'
                        : 'hover:bg-white/[0.03]'
                    }`}
                  >
                    {selectable && (
                      <td
                        className="w-9 px-3.5 py-3"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          checked={Boolean(selectedIds?.has(row.id))}
                          onChange={() => onToggleSelect?.(row.id)}
                          aria-label="Seleccionar fila"
                          className="h-3.5 w-3.5 rounded-[2px] border border-white/20 bg-[#0B0D10] accent-[#FFFFFF] cursor-pointer"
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
                          className={`px-4 py-3 text-[12.5px] text-[#F5F5F5] align-middle ${alignCls} ${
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
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] px-4 py-2 text-[11px] text-[#9CA3AF]">
          <span className="font-mono tabular-nums">
            {startIdx + 1}–{Math.min(startIdx + pageSize, sorted.length)} de {sorted.length}
          </span>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex h-6 items-center gap-1 rounded-[4px] border border-white/[0.09] bg-white/[0.03] px-2 text-[11px] text-[#F5F5F5] hover:bg-white/[0.07] disabled:opacity-35"
            >
              <ChevronLeft className="h-3 w-3" />
              Ant.
            </button>
            <span className="font-mono text-[11px] text-[#9CA3AF] px-1">
              {safePage}/{totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex h-6 items-center gap-1 rounded-[4px] border border-white/[0.09] bg-white/[0.03] px-2 text-[11px] text-[#F5F5F5] hover:bg-white/[0.07] disabled:opacity-35"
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
