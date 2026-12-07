import Owl from "@/components/Owl";

// The logo: the owl perched in its slot, then "B", the amber glasses standing
// in for the "oo", and "ktions". `owl` says where the mascot is:
//   shown    – perched in the slot (the default everywhere);
//   away     – out flying: the slot is closed;
//   opening  – the slot is open and waiting for the owl to land;
//   landing  – the owl has just arrived and settles.
export type OwlState = "shown" | "away" | "opening" | "landing";

export default function Wordmark({
  className = "",
  owl = "shown",
}: {
  className?: string;
  owl?: OwlState;
}) {
  const closed = owl === "away";
  return (
    <span role="img" aria-label="Booktions" className={`brand inline-flex shrink-0 items-center whitespace-nowrap ${className}`}>
      <span
        data-owl-slot
        aria-hidden="true"
        className={`relative -my-[0.3em] inline-block h-[1.68em] shrink-0 -translate-y-[0.06em] transition-[width,margin] duration-[350ms] ease-out ${
          closed ? "mr-0 w-0" : "mr-[0.26em] w-[1.2em]"
        } ${owl === "away" || owl === "opening" ? "opacity-0" : ""} ${owl === "landing" ? "owl-land" : ""}`}
      >
        <Owl className="absolute inset-0 size-full" />
      </span>
      <span aria-hidden="true" className="inline-flex items-baseline">
        B
        <svg
          viewBox="0 0 124 58"
          className="mx-[0.02em] inline-block h-[0.44em] w-[0.94em]"
          style={{ verticalAlign: "-0.02em" }}
          focusable="false"
        >
          <g fill="none" stroke="var(--caramel)" strokeWidth={8.4}>
            <circle cx={29} cy={29} r={24.7} />
            <circle cx={95} cy={29} r={24.7} />
            <path d="M52.6 24 Q62 15.5 71.4 24" strokeWidth={6.4} strokeLinecap="round" />
          </g>
        </svg>
        ktions
      </span>
    </span>
  );
}
