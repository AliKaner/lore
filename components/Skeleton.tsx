import type { CSSProperties } from "react";

// Placeholders shaped like what is coming, so a page that waits for its data
// holds its layout instead of jumping. They keep `animate-pulse`, which is
// also how the page transition knows something is still loading.

export function Skeleton({ className = "", style }: { className?: string; style?: CSSProperties }) {
  return <div aria-hidden="true" style={style} className={`animate-pulse rounded-md bg-accent-soft/55 ${className}`} />;
}

const widths = ["w-full", "w-[92%]", "w-[78%]", "w-[85%]", "w-[60%]"];

export function SkeletonLines({ lines = 3, className = "" }: { lines?: number; className?: string }) {
  return (
    <div className={`flex flex-col gap-2.5 ${className}`}>
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} className={`h-3.5 ${widths[i % widths.length]}`} />
      ))}
    </div>
  );
}

// A busy region for assistive tech, with a visible label hidden.
export function Busy({ label, children, className = "" }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div role="status" aria-busy="true" aria-live="polite" className={className}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

// A book page: cover, title, facts, contents.
export function BookPageSkeleton() {
  return (
    <div className="grid gap-8 sm:grid-cols-[13rem_1fr] sm:gap-10">
      <Skeleton className="mx-auto aspect-[2/3] w-44 sm:w-52" />
      <div className="min-w-0 sm:pt-2">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="mt-4 h-12 w-3/4" />
        <div className="mt-6 flex gap-8">
          <Skeleton className="h-10 w-20" />
          <Skeleton className="h-10 w-24" />
          <Skeleton className="h-10 w-24" />
        </div>
        <div className="mt-6 flex gap-2">
          <Skeleton className="h-11 w-40 rounded-md" />
          <Skeleton className="h-11 w-24 rounded-full" />
        </div>
        <SkeletonLines lines={3} className="mt-8 max-w-xl" />
      </div>
      <div className="sm:col-span-2">
        <Skeleton className="h-7 w-32" />
        <div className="mt-4 flex flex-col gap-2">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-12 w-full rounded-xl" />
          ))}
        </div>
      </div>
    </div>
  );
}

// A shelf of books.
export function ShelfSkeleton({ count = 8 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 gap-6 sm:grid-cols-3 lg:grid-cols-4">
      {Array.from({ length: count }, (_, i) => (
        <div key={i}>
          <Skeleton className="aspect-[2/3] w-full" />
          <Skeleton className="mt-3 h-4 w-4/5" />
          <Skeleton className="mt-2 h-3 w-1/2" />
        </div>
      ))}
    </div>
  );
}

// A reading page: a title and paragraphs.
export function ReadingSkeleton() {
  return (
    <div className="mx-auto max-w-2xl">
      <Skeleton className="h-3 w-28" />
      <Skeleton className="mt-4 h-10 w-2/3" />
      <div className="mt-10 flex flex-col gap-6">
        {[5, 4, 5].map((lines, i) => (
          <SkeletonLines key={i} lines={lines} />
        ))}
      </div>
    </div>
  );
}

// Anything else: a heading and a list of rows.
export function ListSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div>
      <Skeleton className="h-9 w-56" />
      <Skeleton className="mt-3 h-4 w-80 max-w-full" />
      <div className="mt-8 flex flex-col gap-3">
        {Array.from({ length: rows }, (_, i) => (
          <Skeleton key={i} className="h-16 w-full rounded-xl" />
        ))}
      </div>
    </div>
  );
}
