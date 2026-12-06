import Owl from "@/components/Owl";

export default function Wordmark({
  className = "",
  owlMode = "idle",
}: {
  className?: string;
  owlMode?: "idle" | "fly-in";
}) {
  return (
    <span className={`brand inline-flex items-baseline gap-[0.3em] ${className}`}>
      <span className="inline-flex items-baseline">
        Booktions
        <span
          aria-hidden="true"
          className="ml-[0.14em] inline-block size-[0.17em] rotate-45 bg-caramel"
        />
      </span>
      <Owl size="1.15em" mode={owlMode} className="relative top-[0.1em] self-center" />
    </span>
  );
}
