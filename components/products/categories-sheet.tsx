'use client'

import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { useLocale, useTranslations } from 'next-intl'
import { Check, ChevronDown, FolderTree, Loader2, Pencil, Plus, Search, Trash2, X } from '@/components/ui/icons'
import { SideSheet } from '@/components/ui/side-sheet'
import { MaterialSelect } from '@/components/ui/material-select'
import { DeleteCategoryDialog } from '@/components/products/delete-category-dialog'
import { cn } from '@/lib/utils'
import { panelName } from '@/lib/agent/parsers/digits'

export interface CategoryNode {
  id: string
  name: string
  parentId: string | null
  products: number
}

const ICON_BTN =
  'grid size-10 shrink-0 place-items-center rounded-control text-[var(--text-secondary)] transition-colors duration-press hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]'

const COPY = {
  fa: {
    sheetTitle: 'دسته‌بندی محصولات',
    sheetSubtitle: 'ایجنت با دسته‌ها محصول درست را سریع‌تر پیدا و پیشنهاد می‌کند.',
    newPlaceholder: 'نام دستهٔ جدید، مثلاً کفش مردانه',
    under: 'زیرمجموعهٔ',
    clearParent: 'برداشتن دستهٔ والد',
    addSub: 'افزودن زیرمجموعه',
    search: 'جستجوی دسته',
    noMatch: 'دسته‌ای با این نام نیست.',
    emptyTitle: 'هنوز دسته‌ای نساخته‌اید',
    emptyBody: 'اولین دسته را بالا بنویسید. بعداً می‌توانید زیرمجموعه هم بسازید.',
    blocked: 'پلن فعلی اجازهٔ ساخت دسته را نمی‌دهد.',
    added: 'اضافه شد',
  },
  en: {
    sheetTitle: 'Product categories',
    sheetSubtitle: 'Categories help the assistant find and suggest the right product faster.',
    newPlaceholder: 'New category name, e.g. Men’s shoes',
    under: 'Inside',
    clearParent: 'Remove parent',
    addSub: 'Add subcategory',
    search: 'Search categories',
    noMatch: 'No category with that name.',
    emptyTitle: 'No categories yet',
    emptyBody: 'Type the first one above. You can nest subcategories later.',
    blocked: 'Your plan does not allow new categories.',
    added: 'Added',
  },
} as const

/**
 * «مدیریت دسته‌ها» on the products page: a drawer on desktop and a page
 * sheet on phones, instead of a page of its own. Everything happens in
 * place: a composer at the top adds categories one after another (Enter
 * keeps the cursor there), each row adds a subcategory, renames or moves
 * itself inline, and deletes through the impact dialog over the sheet.
 */
export function CategoriesSheetButton({
  categories,
  label,
  initialOpen = false,
}: {
  categories: CategoryNode[]
  label: string
  initialOpen?: boolean
}) {
  const [open, setOpen] = useState(initialOpen)

  function close() {
    setOpen(false)
    // /products/categories lands here with ?categories=1; drop it so a reload
    // does not open the sheet again.
    const url = new URL(window.location.href)
    if (url.searchParams.has('categories')) {
      url.searchParams.delete('categories')
      window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash)
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={label}
        title={label}
        aria-haspopup="dialog"
        className="spatial-press inline-flex min-h-11 w-11 items-center justify-center gap-2 rounded-btn border border-[var(--border-default)] bg-white px-0 text-sm font-semibold text-[var(--text-primary)] shadow-[var(--shadow-xs)] transition-colors hover:border-[var(--border-hover)] hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] sm:w-auto sm:px-4"
      >
        <FolderTree className="h-4 w-4" />
        <span className="hidden sm:inline">{label}</span>
      </button>
      <AnimatePresence>{open && <CategoriesSheet categories={categories} onClose={close} />}</AnimatePresence>
    </>
  )
}

function CategoriesSheet({ categories, onClose }: { categories: CategoryNode[]; onClose: () => void }) {
  const t = useTranslations('products.categories')
  const fa = useLocale() !== 'en'
  const c = COPY[fa ? 'fa' : 'en']
  const router = useRouter()
  const reduceMotion = useReducedMotion()
  const nf = useMemo(() => new Intl.NumberFormat(fa ? 'fa-IR' : 'en-US'), [fa])

  const [name, setName] = useState('')
  const [parentId, setParentId] = useState('')
  const [adding, setAdding] = useState(false)
  const [addError, setAddError] = useState<string | null>(null)
  const [flash, setFlash] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set())
  const [editingId, setEditingId] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<CategoryNode | null>(null)
  const composerRef = useRef<HTMLInputElement>(null)

  const byId = useMemo(() => new Map(categories.map((category) => [category.id, category])), [categories])
  const byParent = useMemo(() => {
    const map = new Map<string | null, CategoryNode[]>()
    for (const category of categories) {
      // An orphan (parent deleted elsewhere) shows at the top level.
      const key = category.parentId && byId.has(category.parentId) ? category.parentId : null
      const siblings = map.get(key) ?? []
      siblings.push(category)
      map.set(key, siblings)
    }
    return map
  }, [byId, categories])

  // Rows in tree order with their depth; a search shows matches with their ancestors.
  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase()
    const keep = new Set<string>()
    if (needle) {
      for (const category of categories) {
        if (!category.name.toLowerCase().includes(needle)) continue
        let cursor: CategoryNode | undefined = category
        const seen = new Set<string>()
        while (cursor && !seen.has(cursor.id)) {
          seen.add(cursor.id)
          keep.add(cursor.id)
          cursor = cursor.parentId ? byId.get(cursor.parentId) : undefined
        }
      }
    }
    const out: { category: CategoryNode; depth: number; hasChildren: boolean }[] = []
    const visit = (parent: string | null, depth: number, ancestors: Set<string>) => {
      for (const category of byParent.get(parent) ?? []) {
        if (ancestors.has(category.id)) continue
        if (needle && !keep.has(category.id)) continue
        const children = byParent.get(category.id) ?? []
        out.push({ category, depth, hasChildren: children.length > 0 })
        if (needle || !collapsed.has(category.id)) visit(category.id, depth + 1, new Set(ancestors).add(category.id))
      }
    }
    visit(null, 0, new Set())
    return out
  }, [byId, byParent, categories, collapsed, query])

  useEffect(() => {
    if (!flash) return
    const timer = window.setTimeout(() => setFlash(null), 1600)
    return () => window.clearTimeout(timer)
  }, [flash])

  async function add(event?: FormEvent) {
    event?.preventDefault()
    const trimmed = name.trim()
    if (!trimmed || adding) return
    setAdding(true)
    setAddError(null)
    try {
      const response = await fetch('/api/products/categories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: trimmed, parentId: parentId || null }),
      })
      if (response.status === 402) throw new Error('blocked')
      if (!response.ok) throw new Error('failed')
      const data = (await response.json().catch(() => null)) as { category?: { id?: string } } | null
      setName('')
      if (parentId) setCollapsed((current) => { const next = new Set(current); next.delete(parentId); return next })
      setFlash(data?.category?.id ?? null)
      router.refresh()
      composerRef.current?.focus()
    } catch (error) {
      setAddError(error instanceof Error && error.message === 'blocked' ? c.blocked : t('saveFailed'))
    } finally {
      setAdding(false)
    }
  }

  function startSubcategory(category: CategoryNode) {
    setParentId(category.id)
    setEditingId(null)
    composerRef.current?.focus()
    composerRef.current?.scrollIntoView({ block: 'nearest', behavior: reduceMotion ? 'auto' : 'smooth' })
  }

  function toggle(id: string) {
    setCollapsed((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const parent = parentId ? byId.get(parentId) : undefined

  return (
    <SideSheet
      title={c.sheetTitle}
      subtitle={c.sheetSubtitle}
      closeLabel={t('cancel')}
      onClose={onClose}
      icon={(
        <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-control bg-[var(--bg-muted)] text-[var(--text-primary)]">
          <FolderTree className="h-[18px] w-[18px]" />
        </span>
      )}
      badge={categories.length > 0 ? (
        <span className="rounded-full bg-[var(--bg-muted)] px-2 py-px text-xs font-semibold tabular-nums text-[var(--text-secondary)]">
          {nf.format(categories.length)}
        </span>
      ) : undefined}
      className="md:w-[min(34rem,calc(100vw-1.5rem))]"
    >
      <div className="space-y-4">
        {/* Composer: always first, so adding a run of categories is type, Enter, type. */}
        <form onSubmit={add} className="rounded-card border border-[var(--border-default)] bg-[var(--bg-elevated)] p-1.5 shadow-[var(--elev-1)] transition-shadow duration-press focus-within:border-[var(--border-hover)] focus-within:shadow-[var(--elev-2)]">
          <AnimatePresence initial={false}>
            {parent && (
              <motion.div
                initial={reduceMotion ? false : { height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.2 }}
                className="overflow-hidden"
              >
                <div className="flex items-center gap-1.5 px-2 pb-1 pt-1.5 text-xs text-[var(--text-secondary)]">
                  <span>{c.under}</span>
                  <span className="inline-flex max-w-[60%] items-center gap-1 rounded-full bg-[var(--bg-muted)] py-0.5 pe-1 ps-2.5 font-semibold text-[var(--text-primary)]">
                    <span className="truncate">{parent.name}</span>
                    <button type="button" onClick={() => setParentId('')} aria-label={c.clearParent} className="grid size-5 place-items-center rounded-full hover:bg-black/10">
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
          <div className="flex items-center gap-1.5">
            <input
              ref={composerRef}
              data-sheet-initial-focus
              value={name}
              onChange={(event) => { setName(event.target.value); if (addError) setAddError(null) }}
              placeholder={c.newPlaceholder}
              aria-label={t('name')}
              maxLength={120}
              className="min-h-11 min-w-0 flex-1 rounded-control bg-transparent px-3 text-[15px] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)]"
            />
            <button
              type="submit"
              disabled={adding || !name.trim()}
              className="spatial-press inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-control bg-[var(--text-primary)] px-4 text-sm font-bold text-[var(--bg-base)] transition-opacity duration-press disabled:opacity-40"
            >
              {adding ? <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" /> : <Plus className="h-4 w-4" />}
              {t('add')}
            </button>
          </div>
        </form>
        {addError && <p role="alert" className="-mt-2 px-1 text-sm text-red-600">{addError}</p>}

        {categories.length > 8 && (
          <label className="relative block">
            <Search aria-hidden className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={c.search}
              aria-label={c.search}
              className="min-h-11 w-full rounded-control border border-[var(--border-subtle)] bg-[var(--bg-muted)] pe-3 ps-9 text-sm text-[var(--text-primary)] outline-none transition-colors duration-press placeholder:text-[var(--text-muted)] focus:border-[var(--border-hover)] focus:bg-white"
            />
          </label>
        )}

        {categories.length === 0 ? (
          <div className="flex flex-col items-center rounded-card border border-dashed border-[var(--border-default)] px-6 py-10 text-center">
            <span aria-hidden className="grid size-12 place-items-center rounded-full bg-[var(--bg-muted)] text-[var(--text-secondary)]">
              <FolderTree className="h-5 w-5" />
            </span>
            <p className="mt-3 text-[15px] font-bold text-[var(--text-primary)]">{c.emptyTitle}</p>
            <p className="mt-1 max-w-xs text-sm leading-6 text-[var(--text-muted)]">{c.emptyBody}</p>
          </div>
        ) : rows.length === 0 ? (
          <p className="py-8 text-center text-sm text-[var(--text-muted)]">{c.noMatch}</p>
        ) : (
          <ul role="tree" aria-label={c.sheetTitle} className="overflow-hidden rounded-card border border-[var(--border-subtle)] bg-[var(--bg-elevated)] shadow-[var(--elev-1)]">
            {rows.map(({ category, depth, hasChildren }, index) => (
              <CategoryRow
                key={category.id}
                category={category}
                depth={depth}
                first={index === 0}
                hasChildren={hasChildren}
                expanded={hasChildren && (query.trim() !== '' || !collapsed.has(category.id))}
                highlighted={flash === category.id}
                editing={editingId === category.id}
                categories={categories}
                byParent={byParent}
                addSubLabel={c.addSub}
                addedLabel={c.added}
                onToggle={() => toggle(category.id)}
                onAddSub={() => startSubcategory(category)}
                onEdit={() => setEditingId(category.id)}
                onEditDone={(saved) => { setEditingId(null); if (saved) router.refresh() }}
                onDelete={() => setDeleting(category)}
              />
            ))}
          </ul>
        )}
      </div>

      <AnimatePresence>
        {deleting && (
          <DeleteCategoryDialog
            category={deleting}
            categories={categories}
            onCancel={() => setDeleting(null)}
            onDeleted={() => {
              if (parentId === deleting.id) setParentId('')
              setDeleting(null)
              router.refresh()
            }}
          />
        )}
      </AnimatePresence>
    </SideSheet>
  )
}

function CategoryRow({
  category,
  depth,
  first,
  hasChildren,
  expanded,
  highlighted,
  editing,
  categories,
  byParent,
  addSubLabel,
  addedLabel,
  onToggle,
  onAddSub,
  onEdit,
  onEditDone,
  onDelete,
}: {
  category: CategoryNode
  depth: number
  first: boolean
  hasChildren: boolean
  expanded: boolean
  highlighted: boolean
  editing: boolean
  categories: CategoryNode[]
  byParent: Map<string | null, CategoryNode[]>
  addSubLabel: string
  addedLabel: string
  onToggle: () => void
  onAddSub: () => void
  onEdit: () => void
  onEditDone: (saved: boolean) => void
  onDelete: () => void
}) {
  const t = useTranslations('products.categories')
  const locale = useLocale()
  const indent = Math.min(depth, 4) * 20

  return (
    <li
      role="treeitem"
      aria-level={depth + 1}
      aria-expanded={hasChildren ? expanded : undefined}
      aria-selected={false}
      className={cn('relative', !first && 'border-t border-[var(--border-subtle)]')}
    >
      <div
        className={cn(
          'group flex min-h-14 items-center gap-1 pe-1.5 transition-colors duration-enter',
          highlighted ? 'bg-amber-50' : 'hover:bg-[var(--bg-hover)]',
        )}
        style={{ paddingInlineStart: 6 + indent }}
      >
        {/* Indent guide: a hairline that ties a child to its parent. */}
        {depth > 0 && <span aria-hidden className="absolute inset-y-0 w-px bg-[var(--border-subtle)]" style={{ insetInlineStart: 6 + indent - 10 }} />}
        {hasChildren ? (
          <button type="button" onClick={onToggle} aria-label={expanded ? t('collapse') : t('expand')} className={ICON_BTN}>
            <ChevronDown className={cn('h-4 w-4 transition-transform duration-press', !expanded && '-rotate-90 rtl:rotate-90')} />
          </button>
        ) : (
          <span aria-hidden className="grid size-10 shrink-0 place-items-center">
            <span className="size-1.5 rounded-full bg-[var(--border-hover)]" />
          </span>
        )}

        <div className="min-w-0 flex-1 py-2">
          <p className="truncate text-[15px] font-semibold leading-6 text-[var(--text-primary)]">{panelName(category.name, locale)}</p>
          <p className="text-xs leading-4 text-[var(--text-muted)]">
            {highlighted ? (
              <span className="inline-flex items-center gap-1 font-semibold text-amber-700"><Check className="h-3 w-3" />{addedLabel}</span>
            ) : (
              t('count', { count: category.products })
            )}
          </p>
        </div>

        {/* Desktop: the row's tools appear on hover or focus; phones keep them in view. */}
        <div className="flex shrink-0 items-center md:opacity-0 md:transition-opacity md:duration-press md:group-hover:opacity-100 md:group-focus-within:opacity-100">
          <button type="button" onClick={onAddSub} aria-label={addSubLabel} title={addSubLabel} className={ICON_BTN}>
            <Plus className="h-4 w-4" />
          </button>
          <button type="button" onClick={onEdit} aria-label={t('edit')} title={t('edit')} aria-expanded={editing} className={ICON_BTN}>
            <Pencil className="h-4 w-4" />
          </button>
          <button type="button" onClick={onDelete} aria-label={t('delete')} title={t('delete')} className={cn(ICON_BTN, 'hover:bg-red-50 hover:text-red-600')}>
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      <AnimatePresence initial={false}>
        {editing && (
          <InlineEditor
            category={category}
            categories={categories}
            byParent={byParent}
            onDone={onEditDone}
          />
        )}
      </AnimatePresence>
    </li>
  )
}

function InlineEditor({
  category,
  categories,
  byParent,
  onDone,
}: {
  category: CategoryNode
  categories: CategoryNode[]
  byParent: Map<string | null, CategoryNode[]>
  onDone: (saved: boolean) => void
}) {
  const t = useTranslations('products.categories')
  const locale = useLocale()
  const reduceMotion = useReducedMotion()
  const [name, setName] = useState(category.name)
  const [parentId, setParentId] = useState(category.parentId ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    inputRef.current?.focus()
    inputRef.current?.select()
  }, [])

  // A category cannot move under itself or one of its own subcategories.
  const unavailable = useMemo(() => {
    const ids = new Set<string>()
    const visit = (id: string) => {
      if (ids.has(id)) return
      ids.add(id)
      for (const child of byParent.get(id) ?? []) visit(child.id)
    }
    visit(category.id)
    return ids
  }, [byParent, category.id])

  const changed = name.trim() !== category.name || (parentId || null) !== (category.parentId ?? null)

  async function save(event?: FormEvent) {
    event?.preventDefault()
    const trimmed = name.trim()
    if (!trimmed || busy) return
    if (!changed) { onDone(false); return }
    setBusy(true)
    setError(null)
    try {
      const response = await fetch(`/api/products/categories/${category.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: trimmed, parentId: parentId || null }),
      })
      if (!response.ok) throw new Error('save-failed')
      onDone(true)
    } catch {
      setError(t('saveFailed'))
      setBusy(false)
    }
  }

  return (
    <motion.div
      initial={reduceMotion ? false : { height: 0, opacity: 0 }}
      animate={{ height: 'auto', opacity: 1 }}
      exit={{ height: 0, opacity: 0 }}
      transition={{ duration: 0.22 }}
      className="overflow-hidden"
    >
      <form
        onSubmit={save}
        onKeyDown={(event) => {
          if (event.key !== 'Escape') return
          // Escape closes the editor, not the whole sheet.
          event.preventDefault()
          event.stopPropagation()
          onDone(false)
        }}
        className="space-y-3 border-t border-[var(--border-subtle)] bg-[var(--bg-muted)] px-3 py-3"
      >
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-[var(--text-secondary)]">{t('name')}</span>
            <input ref={inputRef} value={name} onChange={(event) => setName(event.target.value)} maxLength={120} className="input min-h-11 w-full bg-white" />
          </label>
          <div>
            <span className="mb-1 block text-xs font-semibold text-[var(--text-secondary)]">{t('parent')}</span>
            <MaterialSelect
              ariaLabel={t('parent')}
              value={parentId}
              onValueChange={setParentId}
              options={[
                { value: '', label: t('noParent') },
                ...categories.filter((item) => !unavailable.has(item.id)).map((item) => ({ value: item.id, label: panelName(item.name, locale) })),
              ]}
            />
          </div>
        </div>
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        <div className="flex items-center justify-end gap-2">
          <button type="button" onClick={() => onDone(false)} disabled={busy} className="min-h-10 rounded-control px-4 text-sm font-semibold text-[var(--text-secondary)] hover:bg-black/5 disabled:opacity-50">
            {t('cancel')}
          </button>
          <button type="submit" disabled={busy || !name.trim()} className="spatial-press inline-flex min-h-10 items-center gap-1.5 rounded-control bg-[var(--text-primary)] px-4 text-sm font-bold text-[var(--bg-base)] disabled:opacity-40">
            {busy && <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" />}
            {t('save')}
          </button>
        </div>
      </form>
    </motion.div>
  )
}
