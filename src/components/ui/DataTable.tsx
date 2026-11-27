import React, { useMemo, useState } from 'react';
import {
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Columns3,
  FileSpreadsheet,
  FileText,
  Printer,
  RefreshCw,
  Search,
} from 'lucide-react';
import { exportToExcel, exportToPDF, ExportColumn } from '../../lib/export';

export interface DataColumn<T> {
  key: string;
  header: string;
  align?: 'left' | 'right' | 'center';
  sortable?: boolean;
  defaultHidden?: boolean;
  sortValue?: (row: T) => string | number;
  exportValue?: (row: T) => string | number;
  render: (row: T) => React.ReactNode;
}

interface DataTableProps<T> {
  title: string;
  subtitle?: string;
  data: T[];
  columns: DataColumn<T>[];
  rowKey: (row: T) => string;
  loading?: boolean;
  error?: string | null;
  onRefresh?: () => void;
  canExport?: boolean;
  exportModule?: string;
  exportFilename?: string;
  printedBy?: string;
  searchPlaceholder?: string;
  searchMatcher?: (row: T, query: string) => boolean;
  filterSlot?: React.ReactNode;
  primaryAction?: React.ReactNode;
  emptyTitle?: string;
  emptyDescription?: string;
  onRowClick?: (row: T) => void;
}

export function DataTable<T>({
  title,
  subtitle,
  data,
  columns,
  rowKey,
  loading = false,
  error = null,
  onRefresh,
  canExport = false,
  exportModule = 'reports',
  exportFilename = 'STAR_Export',
  printedBy = 'Pengguna STAR',
  searchPlaceholder = 'Cari data...',
  searchMatcher,
  filterSlot,
  primaryAction,
  emptyTitle = 'Belum ada data tercatat',
  emptyDescription = 'Tambahkan data baru atau sesuaikan filter pencarian Anda.',
  onRowClick,
}: DataTableProps<T>) {
  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [showColMenu, setShowColMenu] = useState(false);
  const [hiddenCols, setHiddenCols] = useState<Set<string>>(
    () => new Set(columns.filter((c) => c.defaultHidden).map((c) => c.key))
  );

  const visibleColumns = useMemo(
    () => columns.filter((c) => !hiddenCols.has(c.key)),
    [columns, hiddenCols]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return data;
    return data.filter((row) => {
      if (searchMatcher) return searchMatcher(row, q);
      return columns.some((c) => {
        const val = c.exportValue ? c.exportValue(row) : c.sortValue ? c.sortValue(row) : '';
        return String(val).toLowerCase().includes(q);
      });
    });
  }, [data, search, columns, searchMatcher]);

  const sorted = useMemo(() => {
    if (!sortKey) return filtered;
    const col = columns.find((c) => c.key === sortKey);
    if (!col) return filtered;
    const copy = [...filtered];
    copy.sort((a, b) => {
      const va = col.sortValue ? col.sortValue(a) : col.exportValue ? col.exportValue(a) : '';
      const vb = col.sortValue ? col.sortValue(b) : col.exportValue ? col.exportValue(b) : '';
      if (typeof va === 'number' && typeof vb === 'number') {
        return sortDir === 'asc' ? va - vb : vb - va;
      }
      return sortDir === 'asc'
        ? String(va).localeCompare(String(vb), 'id')
        : String(vb).localeCompare(String(va), 'id');
    });
    return copy;
  }, [filtered, sortKey, sortDir, columns]);

  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginated = sorted.slice((safePage - 1) * pageSize, safePage * pageSize);

  const toggleSort = (key: string) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  const toggleCol = (key: string) => {
    setHiddenCols((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else if (visibleColumns.length > 1) next.add(key);
      return next;
    });
  };

  const buildExportCols = (): ExportColumn<T>[] =>
    visibleColumns
      .filter((c) => c.exportValue || c.sortValue)
      .map((c) => ({
        header: c.header,
        accessor: (row) => (c.exportValue ? c.exportValue(row) : c.sortValue ? c.sortValue(row) : ''),
      }));

  return (
    <div className="bg-white border border-slate-200 rounded-xl">
      {/* Header & Actions */}
      <div className="px-5 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-[#142B4A] font-display">{title}</h2>
          {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2 no-print">
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Muat Ulang</span>
            </button>
          )}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowColMenu((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
            >
              <Columns3 className="w-3.5 h-3.5" />
              <span>Kolom</span>
            </button>
            {showColMenu && (
              <div className="absolute right-0 mt-1 w-52 bg-white border border-slate-200 rounded-lg shadow-lg p-2 z-30">
                <p className="text-[11px] font-medium text-slate-500 px-2 py-1">Tampilkan Kolom</p>
                {columns.map((c) => (
                  <label
                    key={c.key}
                    className="flex items-center gap-2 px-2 py-1.5 text-xs text-slate-700 hover:bg-slate-50 rounded cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={!hiddenCols.has(c.key)}
                      onChange={() => toggleCol(c.key)}
                      className="rounded border-slate-300 text-[#1755CE]"
                    />
                    <span className="truncate">{c.header}</span>
                  </label>
                ))}
              </div>
            )}
          </div>
          {canExport && (
            <>
              <button
                type="button"
                onClick={() =>
                  exportToExcel({
                    filename: exportFilename,
                    sheetName: title,
                    columns: buildExportCols(),
                    rows: sorted,
                    module: exportModule,
                  })
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-[#16A34A]" />
                <span>Excel</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  exportToPDF({
                    filename: exportFilename,
                    title,
                    printedBy,
                    columns: buildExportCols(),
                    rows: sorted,
                    module: exportModule,
                  })
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
              >
                <FileText className="w-3.5 h-3.5 text-[#DC2626]" />
                <span>PDF</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Cetak</span>
              </button>
            </>
          )}
          {primaryAction}
        </div>
      </div>

      {/* Search & Filters */}
      <div className="px-5 py-3 border-b border-slate-100 bg-[#F5F7FA]/60 flex flex-col md:flex-row md:items-center gap-3 no-print">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder={searchPlaceholder}
            className="w-full pl-9 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#1755CE] text-[#142B4A]"
          />
        </div>
        {filterSlot && <div className="flex flex-wrap items-center gap-2">{filterSlot}</div>}
        <div className="md:ml-auto text-xs text-slate-500 tabular-nums">
          {sorted.length} entri
        </div>
      </div>

      {/* Error State */}
      {error && (
        <div className="p-6 text-center">
          <p className="text-sm font-medium text-[#DC2626]">{error}</p>
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              className="mt-3 px-4 py-1.5 text-xs font-medium bg-[#1755CE] text-white rounded-lg hover:bg-blue-700"
            >
              Muat Ulang
            </button>
          )}
        </div>
      )}

      {/* Loading Skeleton */}
      {!error && loading && data.length === 0 && (
        <div className="p-5 space-y-2.5">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-9 bg-slate-100 rounded animate-pulse" />
          ))}
        </div>
      )}

      {/* Empty State */}
      {!error && !loading && sorted.length === 0 && (
        <div className="py-12 px-6 text-center">
          <p className="text-sm font-semibold text-[#142B4A]">{emptyTitle}</p>
          <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">{emptyDescription}</p>
        </div>
      )}

      {/* Table */}
      {!error && sorted.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-[#F5F7FA]">
                {visibleColumns.map((c) => (
                  <th
                    key={c.key}
                    className={`px-4 py-2.5 text-[11px] font-semibold text-slate-600 whitespace-nowrap ${
                      c.align === 'right' ? 'text-right' : c.align === 'center' ? 'text-center' : 'text-left'
                    }`}
                  >
                    {c.sortable ? (
                      <button
                        type="button"
                        onClick={() => toggleSort(c.key)}
                        className="inline-flex items-center gap-1 hover:text-[#142B4A]"
                      >
                        <span>{c.header}</span>
                        <ArrowUpDown className="w-3 h-3 text-slate-400" />
                      </button>
                    ) : (
                      c.header
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs text-[#142B4A]">
              {paginated.map((row) => (
                <tr
                  key={rowKey(row)}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={`hover:bg-slate-50/90 transition-colors ${onRowClick ? 'cursor-pointer' : ''}`}
                >
                  {visibleColumns.map((c) => (
                    <td
                      key={c.key}
                      className={`px-4 py-2.5 ${
                        c.align === 'right'
                          ? 'text-right tabular-nums'
                          : c.align === 'center'
                            ? 'text-center'
                            : 'text-left'
                      }`}
                    >
                      {c.render(row)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Pagination */}
      {sorted.length > 0 && (
        <div className="px-5 py-3 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-slate-600 no-print">
          <div className="flex items-center gap-2">
            <span>Baris per halaman:</span>
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              className="border border-slate-200 rounded px-2 py-1 bg-white text-xs"
            >
              <option value={10}>10</option>
              <option value={15}>15</option>
              <option value={25}>25</option>
              <option value={50}>50</option>
            </select>
            <span className="tabular-nums">
              Menampilkan {(safePage - 1) * pageSize + 1}–{Math.min(safePage * pageSize, sorted.length)} dari {sorted.length}
            </span>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="p-1.5 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40"
              aria-label="Halaman sebelumnya"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-3 tabular-nums font-medium">
              Hal {safePage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="p-1.5 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40"
              aria-label="Halaman berikutnya"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
