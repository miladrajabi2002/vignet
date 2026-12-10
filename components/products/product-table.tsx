'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useLocale, useTranslations } from 'next-intl'
import { Eye, EyeOff, Loader2, MoreVertical, Package, Pencil, Store, Trash2 } from '@/components/ui/icons'
import { ActionSheet } from '@/components/ui/action-sheet'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { SelectAllCheckbox, SelectCheckbox, SelectableRow, SelectionBar, type SelectionAction } from '@/components/ui/selection-bar'
import { runEach, sendJson } from '@/lib/bulk-each'
import { useSelection } from '@/lib/hooks/use-selection'
import { notify } from '@/lib/notify'
import { Switch } from '@/components/ui/switch'
import { queueUndo } from '@/lib/undo-queue'
import { cn } from '@/lib/utils'
import { ProductImage } from '@/components/products/product-image'
import { DANGER_ICON_BUTTON } from '@/components/ui/button-styles'
import { panelName } from '@/lib/agent/parsers/digits'

export interface ProductRow {
  id: string
  name: string
  sku: string | null
  price: number | null
  comparePrice: number | null
  stock: number | null
  lowStockThreshold: number | null
  images: string[]
  active: boolean
  queryCount: number
  externalId: string | null
  category: { name: string } | null
}

const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹'
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩'

/** "۱٬۸۵۰٬۰۰۰" / "1,850,000" → 1850000. Empty → null. Anything else → undefined. */
function parseAmount(raw: string): number | null | undefined {
  const ascii = raw
    .replace(/[۰-۹]/g, (digit) => String(PERSIAN_DIGITS.indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String(ARABIC_DIGITS.indexOf(digit)))
    .replace(/[\s,٬،]/g, '')
  if (!ascii) return null
  if (!/^\d+$/.test(ascii)) return undefined
  return Number(ascii)
}

/**
 * Products as a table: the view for running a catalog. Price and stock are
 * edited in the row, visibility is one switch, and the customer-question
 * column shows what people actually ask about.
 */
export function ProductTable({
  products,
  lowStockThreshold,
  storeSynced,
}: {
  products: ProductRow[]
  /** Workspace default; a product can override it. 0 turns the warning off. */
  lowStockThreshold: number
  /** A connected store owns price and stock of the products it syncs. */
  storeSynced: boolean
}) {
  const t = useTranslations('products')
  const locale = useLocale()
  const fa = locale !== 'en'
  const router = useRouter()
  const [rows, setRows] = useState(products)
  const [deleteTarget, setDeleteTarget] = useState<ProductRow | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [failedId, setFailedId] = useState<string | null>(null)
  const nf = new Intl.NumberFormat(fa ? 'fa-IR' : 'en-US')
  const maxQueries = Math.max(1, ...rows.map((row) => row.queryCount))

  useEffect(() => setRows(products), [products])

  // ── Multi-select: hover checkbox on the image (desktop), long-press (phone).
  const rowIds = useMemo(() => rows.map((row) => row.id), [rows])
  const selection = useSelection(rowIds)
  const [bulkBusy, setBulkBusy] = useState<'show' | 'hide' | 'delete' | null>(null)
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false)

  async function bulkVisibility(active: boolean) {
    // Only rows that actually change; undo then flips exactly those back.
    const ids = rows.filter((row) => selection.isSelected(row.id) && row.active !== active).map((row) => row.id)
    if (!ids.length) {
      selection.clear()
      return
    }
    setBulkBusy(active ? 'show' : 'hide')
    setRows((current) => current.map((row) => (ids.includes(row.id) ? { ...row, active } : row)))
    const { ok, failed } = await runEach(ids, (id) => sendJson(`/api/products/${id}`, 'PATCH', { active }))
    setBulkBusy(null)
    selection.clear()
    router.refresh()
    if (failed.length) notify.error(fa ? `${nf.format(failed.length)} محصول تغییر نکرد.` : `${failed.length} products did not change.`)
    if (ok.length) {
      notify.undo({
        title: fa
          ? `${nf.format(ok.length)} محصول ${active ? 'نمایش داده می‌شود' : 'پنهان شد'}`
          : `${ok.length} products ${active ? 'shown' : 'hidden'}`,
        onUndo: async () => {
          await runEach(ok, (id) => sendJson(`/api/products/${id}`, 'PATCH', { active: !active }))
          router.refresh()
        },
      })
    }
  }

  async function bulkDelete() {
    const ids = selection.ids
    setBulkBusy('delete')
    try {
      const res = await fetch('/api/products/bulk', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids }),
      })
      if (!res.ok) throw new Error('DELETE_FAILED')
      const body = (await res.json().catch(() => ({}))) as { ids?: string[] }
      setBulkDeleteOpen(false)
      selection.clear()
      router.refresh()
      if (body.ids?.length) queueUndo('product', body.ids, fa ? 'محصول' : 'products')
    } catch {
      notify.error(t('deleteFailed'))
    } finally {
      setBulkBusy(null)
    }
  }

  const bulkActions: SelectionAction[] = [
    { key: 'show', label: fa ? 'نمایش' : 'Show', icon: <Eye aria-hidden />, busy: bulkBusy === 'show', disabled: bulkBusy !== null, onSelect: () => void bulkVisibility(true) },
    { key: 'hide', label: fa ? 'پنهان' : 'Hide', icon: <EyeOff aria-hidden />, busy: bulkBusy === 'hide', disabled: bulkBusy !== null, onSelect: () => void bulkVisibility(false) },
    { key: 'delete', label: fa ? 'حذف' : 'Delete', icon: <Trash2 aria-hidden />, tone: 'danger', disabled: bulkBusy !== null, onSelect: () => setBulkDeleteOpen(true) },
  ]

  async function patch(id: string, data: Partial<Pick<ProductRow, 'price' | 'stock' | 'active'>>) {
    const before = rows
    setFailedId(null)
    setRows((current) => current.map((row) => (row.id === id ? { ...row, ...data } : row)))
    try {
      const res = await fetch(`/api/products/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      })
      if (!res.ok) throw new Error('PATCH_FAILED')
      // Tab counts and the low-stock figure are server-rendered.
      router.refresh()
    } catch {
      setRows(before)
      setFailedId(id)
    }
  }

  async function confirmDelete() {
    if (!deleteTarget || deleting) return
    setDeleting(true)
    setDeleteError(null)
    const target = deleteTarget
    try {
      const res = await fetch(`/api/products/${target.id}`, { method: 'DELETE' })
      if (!res.ok) throw new Error('DELETE_FAILED')
      setDeleteTarget(null)
      router.refresh()
      queueUndo('product', [target.id], fa ? 'محصول' : 'product')
    } catch {
      setDeleteError(t('deleteFailed'))
    } finally {
      setDeleting(false)
    }
  }

  return (
    <>
      <div className="ui-ptable rounded-card border border-[var(--border-subtle)] bg-white shadow-[var(--elev-1)]">
        <div className="ui-ptable-row ui-ptable-head border-b border-[var(--border-subtle)] px-3 py-2.5 text-[12px] font-medium text-[var(--text-muted)] sm:px-4">
          <span className="flex items-center gap-3">
            <SelectAllCheckbox
              selection={selection}
              label={fa ? 'انتخاب همهٔ محصولات این صفحه' : 'Select every product on this page'}
              className={selection.size > 0 ? 'max-md:h-6 max-md:w-6 max-md:rounded-full' : 'max-md:hidden'}
            />
            <span className="w-11" />
          </span>
          <span>{fa ? 'محصول' : 'Product'}</span>
          <span>{fa ? 'قیمت (تومان)' : 'Price (Toman)'}</span>
          <span>{fa ? 'موجودی' : 'Stock'}</span>
          <span className="ui-ptable-ask">{fa ? 'پرسش مشتری' : 'Customer questions'}</span>
          <span className="text-center">{fa ? 'نمایش' : 'Visible'}</span>
          <span />
        </div>

        <ul className="divide-y divide-[var(--border-subtle)]">
          {rows.map((product) => {
            const level = product.lowStockThreshold ?? lowStockThreshold
            const out = product.stock !== null && product.stock <= 0
            const low = !out && product.stock !== null && level > 0 && product.stock <= level
            const locked = storeSynced && Boolean(product.externalId)
            const lockedTitle = fa ? 'قیمت و موجودی این محصول از فروشگاه همگام می‌شود.' : 'Price and stock of this product sync from the store.'
            return (
              <SelectableRow as="li" selection={selection} id={product.id} key={product.id} className={cn('ui-ptable-row px-3 py-2 sm:px-4', !product.active && 'bg-[var(--bg-base)]')}>
                <span className="flex items-center gap-3">
                <SelectCheckbox
                  selection={selection}
                  id={product.id}
                  label={fa ? `انتخاب ${product.name}` : `Select ${panelName(product.name, locale)}`}
                />
                <span className={cn('grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-xl bg-[var(--bg-muted)] text-[var(--text-muted)]', !product.active && 'opacity-60')}>
                  {product.images[0] ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <ProductImage src={product.images[0]} alt="" width={88} height={88} loading="lazy" decoding="async" className="h-full w-full object-cover" />
                  ) : (
                    <Package className="h-5 w-5" aria-hidden="true" />
                  )}
                </span>
                </span>

                <div className="ui-ptable-name min-w-0">
                  <Link
                    href={`/products/${product.id}`}
                    title={panelName(product.name, locale)}
                    dir="auto"
                    className={cn('ui-name block truncate text-[13px] font-bold hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]', product.active ? 'text-[var(--text-primary)]' : 'text-[var(--text-secondary)]')}
                  >
                    {panelName(product.name, locale)}
                  </Link>
                  <p className="flex min-w-0 items-center gap-1.5 truncate text-[12px] text-[var(--text-muted)]">
                    {locked && <Store className="h-3 w-3 shrink-0" aria-label={fa ? 'همگام با فروشگاه' : 'Synced from the store'} />}
                    <span className="truncate">{product.category ? panelName(product.category.name, locale) : (fa ? 'بدون دسته' : 'No category')}</span>
                    {failedId === product.id && <span role="alert" className="shrink-0 text-[var(--red)]">· {fa ? 'ذخیره نشد' : 'Not saved'}</span>}
                  </p>
                </div>

                <div data-select-ignore className="ui-ptable-price min-w-0">
                  <InlineNumber
                    value={product.price}
                    display={product.price != null ? nf.format(product.price) : '—'}
                    muted={product.price == null}
                    label={fa ? `قیمت ${product.name}` : `Price of ${panelName(product.name, locale)}`}
                    disabled={locked}
                    disabledTitle={lockedTitle}
                    suffix={product.comparePrice != null && product.price != null && product.comparePrice > product.price ? (
                      <span className="ui-ptable-compare shrink-0 text-[12px] text-[var(--text-muted)] line-through">{nf.format(product.comparePrice)}</span>
                    ) : null}
                    onSave={(value) => patch(product.id, { price: value })}
                  />
                </div>

                <div data-select-ignore className="ui-ptable-stock min-w-0">
                  <InlineNumber
                    value={product.stock}
                    display={product.stock === null ? t('unlimited') : out ? t('outOfStock') : (fa ? `${nf.format(product.stock)} عدد` : `${product.stock} units`)}
                    tone={out ? 'danger' : low ? 'warn' : undefined}
                    muted={product.stock === null}
                    label={fa ? `موجودی ${product.name}` : `Stock of ${panelName(product.name, locale)}`}
                    hint={fa ? 'خالی یعنی نامحدود' : 'Empty = unlimited'}
                    disabled={locked}
                    disabledTitle={lockedTitle}
                    onSave={(value) => patch(product.id, { stock: value })}
                  />
                </div>

                <div className="ui-ptable-ask flex min-w-0 items-center gap-2" title={product.queryCount > 0 ? t('queries', { count: nf.format(product.queryCount) }) : t('noQueries')}>
                  <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-black/[0.06]" aria-hidden="true">
                    <span className="block h-full rounded-full bg-[var(--text-primary)]" style={{ width: `${Math.round((product.queryCount / maxQueries) * 100)}%` }} />
                  </span>
                  <span className="w-7 shrink-0 text-end text-[12px] tabular-nums text-[var(--text-secondary)]">{nf.format(product.queryCount)}</span>
                </div>

                <div data-select-ignore className="ui-ptable-switch flex justify-center">
                  <Switch
                    checked={product.active}
                    onChange={(value) => void patch(product.id, { active: value })}
                    aria-label={fa ? `نمایش ${product.name} به مشتری` : `Show ${panelName(product.name, locale)} to customers`}
                    title={fa ? 'نمایش به مشتری' : 'Show to customers'}
                  />
                </div>

                <RowMenu
                  fa={fa}
                  title={panelName(product.name, locale)}
                  editHref={`/products/${product.id}/edit`}
                  editLabel={t('edit')}
                  deleteLabel={t('delete')}
                  onDelete={() => {
                    setDeleteError(null)
                    setDeleteTarget(product)
                  }}
                />
              </SelectableRow>
            )
          })}
        </ul>
      </div>

      <SelectionBar selection={selection} actions={bulkActions} fa={fa} noun={fa ? 'محصول' : 'selected'} />
      <ConfirmDialog
        open={bulkDeleteOpen}
        title={fa ? `حذف ${nf.format(selection.size)} محصول؟` : `Delete ${selection.size} products?`}
        description={fa ? 'این محصولات از کاتالوگ و پاسخ‌های ایجنت حذف می‌شوند.' : 'They leave the catalog and the agent’s answers.'}
        undoNote={fa ? 'تا چند ثانیه بعد از حذف، «بازگردانی» همه را برمی‌گرداند.' : 'For a few seconds after deleting, Undo brings them all back.'}
        confirmLabel={bulkBusy === 'delete' ? (fa ? 'در حال حذف…' : 'Deleting…') : fa ? `حذف ${nf.format(selection.size)} محصول` : `Delete ${selection.size}`}
        cancelLabel={fa ? 'انصراف' : 'Cancel'}
        busy={bulkBusy === 'delete'}
        onConfirm={() => void bulkDelete()}
        onClose={() => {
          if (bulkBusy !== 'delete') setBulkDeleteOpen(false)
        }}
      />
      <ConfirmDialog
        open={deleteTarget !== null}
        title={t('deleteTitle')}
        description={deleteTarget ? t('deleteDescription', { name: deleteTarget.name }) : ''}
        confirmLabel={deleting ? t('deleting') : t('deleteConfirm')}
        cancelLabel={t('deleteCancel')}
        tone="danger"
        busy={deleting}
        error={deleteError}
        onConfirm={() => void confirmDelete()}
        onClose={() => {
          if (!deleting) setDeleteTarget(null)
        }}
      />
    </>
  )
}

/** A figure that turns into a field on click. Enter or leaving saves, Esc cancels. */
function InlineNumber({
  value,
  display,
  label,
  hint,
  tone,
  muted = false,
  disabled = false,
  disabledTitle,
  suffix,
  onSave,
}: {
  value: number | null
  display: string
  label: string
  hint?: string
  tone?: 'warn' | 'danger'
  muted?: boolean
  disabled?: boolean
  disabledTitle?: string
  suffix?: React.ReactNode
  onSave: (value: number | null) => Promise<void>
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [invalid, setInvalid] = useState(false)
  const [saving, setSaving] = useState(false)
  const cancelled = useRef(false)

  function open() {
    cancelled.current = false
    setDraft(value == null ? '' : String(value))
    setInvalid(false)
    setEditing(true)
  }

  async function commit() {
    if (cancelled.current) return
    const parsed = parseAmount(draft)
    if (parsed === undefined) {
      setInvalid(true)
      return
    }
    setEditing(false)
    if (parsed === value) return
    setSaving(true)
    try {
      await onSave(parsed)
    } finally {
      setSaving(false)
    }
  }

  if (editing) {
    return (
      <input
        autoFocus
        inputMode="numeric"
        dir="ltr"
        value={draft}
        aria-label={label}
        aria-invalid={invalid}
        placeholder={hint}
        onChange={(event) => {
          setDraft(event.target.value)
          setInvalid(false)
        }}
        onBlur={() => void commit()}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            void commit()
          } else if (event.key === 'Escape') {
            cancelled.current = true
            setEditing(false)
          }
        }}
        className={cn('input h-10 min-h-10 w-full max-w-[9rem] px-2.5 text-end text-base tabular-nums sm:text-[13px]', invalid && '!border-[var(--red)]')}
      />
    )
  }

  const text = (
    <span className={cn(
      'truncate text-[13px] tabular-nums',
      tone === 'danger' ? 'font-bold text-[var(--red)]' : tone === 'warn' ? 'font-bold text-amber-700' : muted ? 'text-[var(--text-muted)]' : 'font-medium text-[var(--text-primary)]',
    )}>
      {display}
    </span>
  )

  if (disabled) {
    return <span className="flex min-h-10 min-w-0 items-center gap-2 px-2" title={disabledTitle}>{text}{suffix}</span>
  }

  return (
    <button
      type="button"
      onClick={open}
      aria-label={`${label}: ${display}`}
      className="group/cell flex min-h-10 w-full min-w-0 items-center gap-2 rounded-control border border-transparent px-2 text-start transition-colors hover:border-[var(--border-default)] hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
    >
      {text}
      {suffix}
      {saving
        ? <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[var(--text-muted)] motion-reduce:animate-none" aria-hidden="true" />
        : <Pencil className="h-3 w-3 shrink-0 text-[var(--text-muted)] opacity-0 transition-opacity group-hover/cell:opacity-100 group-focus-visible/cell:opacity-100" aria-hidden="true" />}
    </button>
  )
}

function RowMenu({
  fa,
  editHref,
  editLabel,
  deleteLabel,
  onDelete,
  title,
}: {
  fa: boolean
  editHref: string
  editLabel: string
  deleteLabel: string
  onDelete: () => void
  /** The product's name, shown at the top of the phone sheet. */
  title?: string
}) {
  const [open, setOpen] = useState(false)
  const moreRef = useRef<HTMLButtonElement>(null)
  const router = useRouter()
  const iconButton = 'grid h-10 w-10 place-items-center rounded-control text-[var(--text-muted)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]'
  return (
    <div data-select-ignore className="ui-ptable-menu">
      {/* Wide tables: the two actions as plain icons, no menu to open first. */}
      <div className="ui-ptable-actions">
        <Link href={editHref} aria-label={editLabel} title={editLabel} className={cn(iconButton, 'hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]')}>
          <Pencil className="h-4 w-4" aria-hidden="true" />
        </Link>
        <button type="button" onClick={onDelete} aria-label={deleteLabel} title={deleteLabel} className={cn(DANGER_ICON_BUTTON, 'rounded-control')}>
          <Trash2 className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      {/* Phones: the row is tight, so the same two actions sit behind ⋮ — an
          action sheet on a phone, an anchored menu on a narrow desktop table. */}
      <div className="ui-ptable-more relative">
        <button
          ref={moreRef}
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-label={fa ? 'کارهای دیگر' : 'More actions'}
          className="grid h-10 w-10 place-items-center rounded-control text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
        >
          <MoreVertical className="h-4 w-4" aria-hidden="true" />
        </button>
        <ActionSheet
          open={open}
          onClose={() => setOpen(false)}
          anchorRef={moreRef}
          title={title}
          cancelLabel={fa ? 'لغو' : 'Cancel'}
          actions={[
            { key: 'edit', label: editLabel, icon: <Pencil aria-hidden="true" />, onSelect: () => router.push(editHref) },
            { key: 'delete', label: deleteLabel, icon: <Trash2 aria-hidden="true" />, tone: 'danger', separated: true, onSelect: onDelete },
          ]}
        />
      </div>
    </div>
  )
}
