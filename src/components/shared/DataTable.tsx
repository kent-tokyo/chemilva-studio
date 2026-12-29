import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type RowSelectionState,
  type SortingState,
  type VisibilityState,
} from '@tanstack/react-table'
import { ArrowUpDown, Columns3 } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

export interface Column<T> {
  id: string
  label: string
  /** Text used for sorting and filtering. */
  value: (row: T) => string | number
  /** Further text the filter also matches. */
  search?: (row: T) => string
  cell?: (row: T) => ReactNode
  numeric?: boolean
  /** Always shown. */
  fixed?: boolean
  hidden?: boolean
  className?: string
}

export interface DataTableProps<T> {
  data: T[]
  columns: Column<T>[]
  rowId: (row: T) => string
  rowName: (row: T) => string
  rowActions?: (row: T) => ReactNode
  initialSort?: SortingState
}

type Meta = { label: string; className: string }

export function DataTable<T>({ data, columns, rowId, rowName, rowActions, initialSort = [] }: DataTableProps<T>) {
  const { t } = useTranslation()
  const [sorting, setSorting] = useState<SortingState>(initialSort)
  const [filter, setFilter] = useState('')
  const [visibility, setVisibility] = useState<VisibilityState>(() =>
    Object.fromEntries(columns.filter((c) => c.hidden).map((c) => [c.id, false])),
  )
  const [selection, setSelection] = useState<RowSelectionState>({})

  const defs = useMemo<ColumnDef<T>[]>(
    () => [
      {
        id: 'select',
        enableHiding: false,
        header: ({ table }) => (
          <Checkbox
            aria-label={t('table.selectAll')}
            checked={table.getIsAllPageRowsSelected() || (table.getIsSomePageRowsSelected() && 'indeterminate')}
            onCheckedChange={(value) => table.toggleAllPageRowsSelected(!!value)}
          />
        ),
        cell: ({ row }) => (
          <Checkbox
            aria-label={t('table.selectRow', { name: rowName(row.original) })}
            checked={row.getIsSelected()}
            onCheckedChange={(value) => row.toggleSelected(!!value)}
          />
        ),
      },
      ...columns.map<ColumnDef<T>>((c) => ({
        id: c.id,
        accessorFn: c.value,
        sortingFn: c.numeric ? 'basic' : 'alphanumeric',
        enableHiding: !c.fixed,
        meta: { label: c.label, className: `${c.numeric ? 'text-right tabular-nums' : ''} ${c.className ?? ''}` },
        header: ({ column }) => (
          <Button
            variant="ghost"
            size="sm"
            className={c.numeric ? '-mr-2' : '-ml-2'}
            onClick={() => column.toggleSorting()}
          >
            {c.label}
            <ArrowUpDown aria-hidden />
          </Button>
        ),
        cell: ({ row }) => (c.cell ? c.cell(row.original) : c.value(row.original)),
      })),
      ...(rowActions
        ? [{ id: 'actions', enableHiding: false, cell: ({ row }) => rowActions(row.original) } as ColumnDef<T>]
        : []),
    ],
    [columns, rowActions, rowName, t],
  )

  // TanStack Table manages its own memoization.
  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data,
    columns: defs,
    getRowId: rowId,
    state: { sorting, globalFilter: filter, columnVisibility: visibility, rowSelection: selection },
    onSortingChange: setSorting,
    onColumnVisibilityChange: setVisibility,
    onRowSelectionChange: setSelection,
    globalFilterFn: (row, _column, value: string) =>
      columns.some((c) =>
        `${c.value(row.original)} ${c.search?.(row.original) ?? ''}`.toLowerCase().includes(value.toLowerCase()),
      ),
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize: 20 } },
  })

  const meta = (def: ColumnDef<T>) => def.meta as Meta | undefined

  return (
    <div className="grid min-w-0 gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          className="max-w-xs"
          aria-label={t('table.filter')}
          placeholder={t('table.filter')}
          value={filter}
          onChange={(event) => {
            setFilter(event.target.value)
            table.setPageIndex(0)
          }}
        />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" className="ml-auto">
              <Columns3 aria-hidden />
              {t('table.columns')}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-auto">
            {table
              .getAllColumns()
              .filter((column) => column.getCanHide())
              .map((column) => (
                <DropdownMenuCheckboxItem
                  key={column.id}
                  checked={column.getIsVisible()}
                  onCheckedChange={(value) => column.toggleVisibility(!!value)}
                >
                  {meta(column.columnDef)?.label}
                </DropdownMenuCheckboxItem>
              ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <div className="min-w-0 rounded-lg border">
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((group) => (
              <TableRow key={group.id}>
                {group.headers.map((header) => (
                  <TableHead key={header.id} className={meta(header.column.columnDef)?.className}>
                    {flexRender(header.column.columnDef.header, header.getContext())}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {table.getRowModel().rows.map((row) => (
              <TableRow key={row.id} data-state={row.getIsSelected() ? 'selected' : undefined}>
                {row.getVisibleCells().map((cell) => (
                  <TableCell key={cell.id} className={meta(cell.column.columnDef)?.className}>
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </TableCell>
                ))}
              </TableRow>
            ))}
            {table.getRowModel().rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={defs.length} className="text-muted-foreground text-center">
                  {t('table.noMatch')}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <div className="text-muted-foreground flex flex-wrap items-center justify-between gap-2 text-sm">
        <span>
          {t('table.total', { count: table.getFilteredRowModel().rows.length })}
          {' · '}
          {t('table.selected', { count: table.getSelectedRowModel().rows.length })}
        </span>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" disabled={!table.getCanPreviousPage()} onClick={() => table.previousPage()}>
            {t('table.previous')}
          </Button>
          <Button variant="outline" size="sm" disabled={!table.getCanNextPage()} onClick={() => table.nextPage()}>
            {t('table.next')}
          </Button>
        </div>
      </div>
    </div>
  )
}
