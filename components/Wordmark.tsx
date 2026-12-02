// The wordmark's two o's, drawn as an owl's eyes: round "o" counters with
// a pupil each, and a pair of small ear-tufts above. Sized and positioned
// to sit mid-word like ordinary letters, not a separate pictorial icon.
function OwlEyes({ className = "" }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 92 62"
      className={`inline-block align-baseline ${className}`}
    >
      <path d="M12 16 L22 2 L30 15" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M62 15 L70 2 L80 16" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="24" cy="36" r="20" fill="none" stroke="currentColor" strokeWidth="3.4" />
      <circle cx="68" cy="36" r="20" fill="none" stroke="currentColor" strokeWidth="3.4" />
      <circle cx="29" cy="38" r="6.4" fill="var(--caramel)" />
      <circle cx="73" cy="38" r="6.4" fill="var(--caramel)" />
    </svg>
  );
}

export default function Wordmark({ className = "" }: { className?: string }) {
  return (
    <span className={`brand inline-flex items-baseline ${className}`}>
      B
      <OwlEyes className="mx-[0.005em] h-[0.37em] w-[0.55em] translate-y-[0.02em]" />
      ktions
      <span
        aria-hidden="true"
        className="ml-[0.14em] inline-block size-[0.17em] rotate-45 bg-caramel"
      />
    </span>
  );
}
