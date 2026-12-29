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
import { ArrowUpDown, Columns3, FolderPlus, MoreHorizontal } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { useStudio } from '@/app/context'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import type { Project } from '@/lib/db/db'
import { openSample, selectProject } from '@/lib/db/repo'

type ColumnMeta = { label: string; className: string }

const columnClass = (column: ColumnDef<Project>) => (column.meta as ColumnMeta | undefined)?.className

export function HomePage() {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const { workspace, projects, active, createProject, renameProject } = useStudio()
  const [sorting, setSorting] = useState<SortingState>([{ id: 'updatedAt', desc: true }])
  const [filter, setFilter] = useState('')
  const [visibility, setVisibility] = useState<VisibilityState>({ createdAt: false })
  const [selection, setSelection] = useState<RowSelectionState>({})

  const columns = useMemo<ColumnDef<Project>[]>(() => {
    const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeStyle: 'short' })
    const sortable = (label: string) =>
      function Header({ column }: { column: { toggleSorting: () => void } }) {
        return (
          <Button variant="ghost" size="sm" className="-ml-2" onClick={() => column.toggleSorting()}>
            {label}
            <ArrowUpDown aria-hidden />
          </Button>
        )
      }
    const dated = (key: 'createdAt' | 'updatedAt', label: string): ColumnDef<Project> => ({
      accessorKey: key,
      header: sortable(label),
      // The date gives way to the name on a phone.
      meta: { label, className: 'max-sm:hidden' },
      cell: ({ row }) => <span className="tabular-nums">{date.format(new Date(row.original[key]))}</span>,
    })
    return [
      {
        id: 'select',
        enableHiding: false,
        header: ({ table }) => (
          <Checkbox
            aria-label={t('home.selectAll')}
            checked={table.getIsAllPageRowsSelected() || (table.getIsSomePageRowsSelected() && 'indeterminate')}
            onCheckedChange={(value) => table.toggleAllPageRowsSelected(!!value)}
          />
        ),
        cell: ({ row }) => (
          <Checkbox
            aria-label={t('home.selectRow', { name: row.original.name })}
            checked={row.getIsSelected()}
            onCheckedChange={(value) => row.toggleSelected(!!value)}
          />
        ),
      },
      {
        accessorKey: 'name',
        enableHiding: false,
        header: sortable(t('project.name')),
        cell: ({ row }) => (
          <div className="flex min-w-40 flex-wrap items-center gap-2 whitespace-normal">
            <Button
              variant="link"
              className="h-auto min-w-0 shrink justify-start p-0 text-left break-all whitespace-normal"
              onClick={() => void selectProject(workspace, row.original.id).catch(() => undefined)}
            >
              {row.original.name}
            </Button>
            {row.original.id === active?.id && <Badge variant="secondary">{t('home.current')}</Badge>}
          </div>
        ),
      },
      dated('updatedAt', t('home.updated')),
      dated('createdAt', t('home.created')),
      {
        id: 'actions',
        enableHiding: false,
        cell: ({ row }) => (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" aria-label={t('home.rowMenu', { name: row.original.name })}>
                <MoreHorizontal aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-auto">
              <DropdownMenuItem onSelect={() => void selectProject(workspace, row.original.id).catch(() => undefined)}>
                {t('home.select')}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => renameProject(row.original)}>{t('project.rename')}</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ),
      },
    ]
  }, [t, i18n.language, workspace, active?.id, renameProject])

  // TanStack Table manages its own memoization.
  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data: projects,
    columns,
    getRowId: (row) => row.id,
    state: { sorting, globalFilter: filter, columnVisibility: visibility, rowSelection: selection },
    onSortingChange: setSorting,
    onColumnVisibilityChange: setVisibility,
    onRowSelectionChange: setSelection,
    globalFilterFn: (row, _column, value: string) => row.original.name.toLowerCase().includes(value.toLowerCase()),
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize: 20 } },
  })

  if (projects.length === 0) {
    return (
      <Empty>
        <EmptyHeader>
          <h1>
            <EmptyTitle>{t('home.emptyTitle')}</EmptyTitle>
          </h1>
          <EmptyDescription>{t('home.emptyText')}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent className="flex-row flex-wrap justify-center">
          <Button onClick={createProject}>
            <FolderPlus aria-hidden />
            {t('project.create')}
          </Button>
          <Button variant="outline" onClick={() => void navigate('/settings#backup')}>
            {t('home.restore')}
          </Button>
          {workspace === 'real' && (
            <Button variant="ghost" onClick={() => void openSample(t('sample.name')).catch(() => undefined)}>
              {t('home.sample')}
            </Button>
          )}
        </EmptyContent>
      </Empty>
    )
  }

  return (
    <section className="grid min-w-0 gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">{t('home.title')}</h1>
        <Button onClick={createProject}>
          <FolderPlus aria-hidden />
          {t('project.create')}
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          className="max-w-xs"
          aria-label={t('home.filter')}
          placeholder={t('home.filter')}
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
              {t('home.columns')}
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
                  {(column.columnDef.meta as ColumnMeta).label}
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
                  <TableHead key={header.id} className={columnClass(header.column.columnDef)}>{flexRender(header.column.columnDef.header, header.getContext())}</TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {table.getRowModel().rows.map((row) => (
              <TableRow key={row.id} data-state={row.getIsSelected() ? 'selected' : undefined}>
                {row.getVisibleCells().map((cell) => (
                  <TableCell key={cell.id} className={columnClass(cell.column.columnDef)}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</TableCell>
                ))}
              </TableRow>
            ))}
            {table.getRowModel().rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={columns.length} className="text-muted-foreground text-center">
                  {t('home.noMatch')}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <div className="text-muted-foreground flex flex-wrap items-center justify-between gap-2 text-sm">
        <span>
          {t('home.total', { count: table.getFilteredRowModel().rows.length })}
          {' · '}
          {t('home.selected', { count: table.getSelectedRowModel().rows.length })}
        </span>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" disabled={!table.getCanPreviousPage()} onClick={() => table.previousPage()}>
            {t('home.previous')}
          </Button>
          <Button variant="outline" size="sm" disabled={!table.getCanNextPage()} onClick={() => table.nextPage()}>
            {t('home.next')}
          </Button>
        </div>
      </div>
    </section>
  )
}
