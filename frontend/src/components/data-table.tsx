import { flexRender, getCoreRowModel, useReactTable, type ColumnDef } from '@tanstack/react-table'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { cn } from 'cn'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

export type DataTablePagination = {
  pageIndex: number
  pageSize: number
  pageCount: number
  totalRows?: number
  onPageChange: (pageIndex: number) => void
}

type DataTableProps<TData> = {
  columns: ColumnDef<TData, any>[]
  data: TData[]
  ariaLabel: string
  className?: string
  paginationClassName?: string
  emptyMessage?: string
  pagination?: DataTablePagination
}

export function DataTable<TData>({
  columns,
  data,
  ariaLabel,
  className,
  paginationClassName,
  emptyMessage = 'Tidak ada data.',
  pagination,
}: DataTableProps<TData>) {
  const table = useReactTable({
    data,
    columns,
    getCoreRowModel: getCoreRowModel(),
    ...(pagination ? {
      manualPagination: true,
      pageCount: pagination.pageCount,
      state: { pagination: { pageIndex: pagination.pageIndex, pageSize: pagination.pageSize } },
      onPaginationChange: (updater) => {
        const next = typeof updater === 'function'
          ? updater({ pageIndex: pagination.pageIndex, pageSize: pagination.pageSize })
          : updater
        pagination.onPageChange(next.pageIndex)
      },
    } : {}),
  })

  return (
    <div className="grid min-w-0 gap-3">
      <div className={cn('relative w-full overflow-x-auto', className)} role="region" aria-label={ariaLabel} tabIndex={0}>
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((headerGroup) => <TableRow key={headerGroup.id}>
              {headerGroup.headers.map((header) => <TableHead key={header.id}>
                {header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}
              </TableHead>)}
            </TableRow>)}
          </TableHeader>
          <TableBody>
            {table.getRowModel().rows.length ? table.getRowModel().rows.map((row) => <TableRow key={row.id}>
              {row.getVisibleCells().map((cell) => <TableCell key={cell.id}>
                {flexRender(cell.column.columnDef.cell, cell.getContext())}
              </TableCell>)}
            </TableRow>) : <TableRow>
              <TableCell colSpan={Math.max(columns.length, 1)} className="h-24 text-center text-muted-foreground">{emptyMessage}</TableCell>
            </TableRow>}
          </TableBody>
        </Table>
      </div>
      {pagination && pagination.pageCount > 0 && <div className={cn('flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground', paginationClassName)}>
        <span>
          Halaman {pagination.pageIndex + 1} dari {pagination.pageCount}
          {pagination.totalRows !== undefined ? ` · ${new Intl.NumberFormat('id-ID').format(pagination.totalRows)} data` : ''}
        </span>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" disabled={pagination.pageIndex <= 0} onClick={() => pagination.onPageChange(pagination.pageIndex - 1)}>
            <ChevronLeft size={15} />Sebelumnya
          </Button>
          <Button variant="outline" size="sm" disabled={pagination.pageIndex + 1 >= pagination.pageCount} onClick={() => pagination.onPageChange(pagination.pageIndex + 1)}>
            Berikutnya<ChevronRight size={15} />
          </Button>
        </div>
      </div>}
    </div>
  )
}
