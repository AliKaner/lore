import { owlLook } from "@/lib/owlAvatar";

// The face of a writer with no photo. It is the mascot's cousin, not the
// mascot: a round-headed owl portrait with its own ear tufts, eyes, belly and
// colours, chosen from `seed` (the account id) so every writer keeps one.
// Fills its box; the caller supplies the rounded frame.
export default function OwlAvatar({ seed, className = "h-full w-full" }: { seed: string; className?: string }) {
  const { palette: p, tuft, eyes, belly, extra } = owlLook(seed);
  const eyeAt = [38, 62] as const;
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true" focusable="false" className={className}>
      <rect width="100" height="100" fill={p.bg} />

      {/* body and wings */}
      <ellipse cx="50" cy="100" rx="40" ry="31" fill={p.body} />
      <ellipse cx="17" cy="86" rx="8" ry="17" fill={p.dark} transform="rotate(14 17 86)" />
      <ellipse cx="83" cy="86" rx="8" ry="17" fill={p.dark} transform="rotate(-14 83 86)" />
      <ellipse cx="50" cy="92" rx="17" ry="19" fill={p.face} />
      {belly === "chevrons" && (
        <g fill="none" stroke={p.dark} strokeOpacity="0.4" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M44 82 l6 4 l6 -4" />
          <path d="M44 90 l6 4 l6 -4" />
        </g>
      )}
      {belly === "dots" && (
        <g fill={p.dark} fillOpacity="0.35">
          <circle cx="45" cy="83" r="1.8" />
          <circle cx="55" cy="83" r="1.8" />
          <circle cx="50" cy="90" r="1.8" />
          <circle cx="44" cy="96" r="1.8" />
          <circle cx="56" cy="96" r="1.8" />
        </g>
      )}

      {/* ear tufts */}
      {tuft === "pointed" && (
        <g fill={p.dark}>
          <path d="M23 33 L20 9 L41 23 Z" strokeLinejoin="round" stroke={p.dark} strokeWidth="2" />
          <path d="M77 33 L80 9 L59 23 Z" strokeLinejoin="round" stroke={p.dark} strokeWidth="2" />
        </g>
      )}
      {tuft === "round" && (
        <g fill={p.dark}>
          <circle cx="27" cy="21" r="8" />
          <circle cx="73" cy="21" r="8" />
        </g>
      )}
      {tuft === "swept" && (
        <g fill={p.dark}>
          <path d="M21 36 Q14 12 40 19 Z" />
          <path d="M79 36 Q86 12 60 19 Z" />
        </g>
      )}

      {/* head */}
      <ellipse cx="50" cy="47" rx="33" ry="30" fill={p.body} />
      <circle cx="38" cy="47" r="16" fill={p.face} />
      <circle cx="62" cy="47" r="16" fill={p.face} />

      {/* eyes */}
      {eyes === "happy" ? (
        <g fill="none" stroke={p.eye} strokeWidth="3.4" strokeLinecap="round">
          {eyeAt.map((x) => (
            <path key={x} d={`M${x - 7} 49 Q${x} 39 ${x + 7} 49`} />
          ))}
        </g>
      ) : (
        eyeAt.map((x) => (
          <g key={x}>
            {eyes === "wide" ? (
              <>
                <circle cx={x} cy="47" r="9" fill="#fff" stroke={p.eye} strokeWidth="2" />
                <circle cx={x} cy="47" r="4.2" fill={p.eye} />
              </>
            ) : (
              <>
                <circle cx={x} cy="47" r="6.8" fill={p.eye} />
                <circle cx={x + 2.4} cy="44.4" r={eyes === "sparkle" ? 2.7 : 2} fill="#fff" />
                {eyes === "sparkle" && <circle cx={x - 2.2} cy="49.6" r="1.3" fill="#fff" />}
              </>
            )}
          </g>
        ))
      )}

      {/* beak */}
      <path d="M46 55 L54 55 L50 63 Z" fill={p.beak} stroke={p.beak} strokeWidth="1.6" strokeLinejoin="round" />

      {/* a little something extra */}
      {extra === "glasses" && (
        <g fill="none" stroke={p.eye} strokeWidth="1.8">
          <circle cx="38" cy="47" r="11" />
          <circle cx="62" cy="47" r="11" />
          <path d="M49 47 h2" strokeLinecap="round" />
        </g>
      )}
      {extra === "blush" && (
        <g fill="#ef7b86" fillOpacity="0.55">
          <ellipse cx="29" cy="58" rx="4.6" ry="2.8" />
          <ellipse cx="71" cy="58" rx="4.6" ry="2.8" />
        </g>
      )}
      {extra === "bow" && (
        <g fill={p.beak} stroke={p.dark} strokeWidth="1" strokeLinejoin="round">
          <path d="M50 78 L40 73 L40 83 Z" />
          <path d="M50 78 L60 73 L60 83 Z" />
          <circle cx="50" cy="78" r="2.6" />
        </g>
      )}
    </svg>
  );
}
