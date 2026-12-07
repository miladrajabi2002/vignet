import { cn } from '@/lib/utils'

/**
 * The project's one search glyph: a thin outline magnifier, lighter than the filled icon set's,
 * so it sits quietly in a field. Use it (or SearchFieldIcon) in every search field.
 */
export function SearchLine({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      aria-hidden="true"
      className={cn('h-4 w-4 shrink-0', className)}
    >
      <circle cx="10.75" cy="10.75" r="6.75" />
      <path d="M15.75 15.75 20 20" />
    </svg>
  )
}

/**
 * Leading icon for a search input that quietly turns into a spinner while a search is in flight.
 *
 * The slot is centred with flexbox rather than `-translate-y-1/2`: `animate-spin` owns `transform`,
 * so a translated spinner loses its centring and drops half its height the moment it starts.
 * The spinner also waits a beat before showing, so a fast search never flickers.
 */
export function SearchFieldIcon({ loading = false, className }: { loading?: boolean; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'pointer-events-none absolute inset-y-0 start-3 flex w-4 items-center justify-center text-[var(--text-muted)]',
        className,
      )}
    >
      <span className="relative h-4 w-4">
        <SearchLine
          className={cn(
            'absolute inset-0 h-4 w-4 transition-[opacity,transform] duration-press ease-out motion-reduce:transition-none',
            loading ? 'scale-75 opacity-0 delay-150' : 'scale-100 opacity-100',
          )}
        />
        <span
          className={cn(
            'absolute inset-0.5 transition-opacity duration-press ease-out motion-reduce:transition-none',
            loading ? 'opacity-100 delay-150' : 'opacity-0',
          )}
        >
          <span className="absolute inset-0 rounded-full border-[1.5px] border-current opacity-25" />
          <span
            className={cn(
              'absolute inset-0 rounded-full border-[1.5px] border-transparent border-t-current',
              loading && 'animate-spin [animation-duration:700ms] motion-reduce:animate-none',
            )}
          />
        </span>
      </span>
    </span>
  )
}
