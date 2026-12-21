/**
 * SMC trophy cups for the tournament podium: gold (with a laurel wreath),
 * silver and bronze. Drawn in SVG so they stay sharp at any size.
 */

const TONES = {
  1: { light: "#ffe58a", mid: "#f4c430", dark: "#c8952e", deep: "#9a6b12" },
  2: { light: "#f4f5f7", mid: "#cfd3d8", dark: "#9fa5ad", deep: "#6f757d" },
  3: { light: "#f7c29a", mid: "#e08a4e", dark: "#b9652d", deep: "#8a4517" },
} as const;

export function Trophy({ place, className = "" }: { place: 1 | 2 | 3; className?: string }) {
  const c = TONES[place];
  const id = `smc-cup-${place}`;
  return (
    <svg viewBox="0 0 120 130" className={className} role="img" aria-label={`${place === 1 ? "Gold" : place === 2 ? "Silver" : "Bronze"} trophy`}>
      <defs>
        <linearGradient id={`${id}-body`} x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor={c.dark} />
          <stop offset="0.35" stopColor={c.light} />
          <stop offset="0.6" stopColor={c.mid} />
          <stop offset="1" stopColor={c.dark} />
        </linearGradient>
        <linearGradient id={`${id}-base`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#7a4a2a" />
          <stop offset="1" stopColor="#4a2a16" />
        </linearGradient>
      </defs>

      {place === 1 && (
        // Laurel wreath behind the gold cup
        <g fill="#3f9b4a">
          {[0, 1, 2, 3, 4].map((i) => (
            <g key={i}>
              <ellipse cx={22 - i * 1.5} cy={78 - i * 13} rx="5" ry="10" transform={`rotate(${-35 + i * 10} ${22 - i * 1.5} ${78 - i * 13})`} />
              <ellipse cx={98 + i * 1.5} cy={78 - i * 13} rx="5" ry="10" transform={`rotate(${35 - i * 10} ${98 + i * 1.5} ${78 - i * 13})`} />
            </g>
          ))}
        </g>
      )}

      {/* Handles */}
      <path d="M33 26 C12 26 12 58 38 62" fill="none" stroke={c.dark} strokeWidth="7" strokeLinecap="round" />
      <path d="M87 26 C108 26 108 58 82 62" fill="none" stroke={c.dark} strokeWidth="7" strokeLinecap="round" />
      {/* Cup */}
      <path d="M30 14 H90 V30 C90 56 76 72 60 74 C44 72 30 56 30 30 Z" fill={`url(#${id}-body)`} stroke={c.deep} strokeWidth="1.5" />
      <rect x="28" y="10" width="64" height="7" rx="3" fill={c.mid} stroke={c.deep} strokeWidth="1.5" />
      {/* Shine */}
      <path d="M40 22 C40 44 46 58 54 66" fill="none" stroke="#fff" strokeOpacity="0.55" strokeWidth="4" strokeLinecap="round" />
      {/* Chess king emblem */}
      <g fill={c.deep} opacity="0.85">
        <rect x="58.5" y="27" width="3" height="9" rx="1" />
        <rect x="55.5" y="30" width="9" height="3" rx="1" />
        <path d="M54 52 C53 46 55 41 60 38 C65 41 67 46 66 52 Z" />
        <rect x="52" y="52" width="16" height="4" rx="1.5" />
      </g>
      {/* Stem */}
      <path d="M54 74 H66 L64 92 H56 Z" fill={c.dark} stroke={c.deep} strokeWidth="1.5" />
      <rect x="46" y="91" width="28" height="6" rx="2" fill={c.mid} stroke={c.deep} strokeWidth="1.5" />
      {/* Base with plate */}
      <rect x="36" y="97" width="48" height="26" rx="4" fill={`url(#${id}-base)`} />
      <rect x="46" y="104" width="28" height="11" rx="2" fill={c.mid} stroke={c.deep} strokeWidth="1" />
      <text x="60" y="113" textAnchor="middle" fontSize="9" fontWeight="800" fill={c.deep} fontFamily="system-ui, sans-serif">
        {place === 1 ? "1st" : place === 2 ? "2nd" : "3rd"}
      </text>
    </svg>
  );
}
