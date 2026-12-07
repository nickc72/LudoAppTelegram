export function CornerDecor() {
  return (
    <>
      {/* Top-left subtle monochrome board tiles peeking in, mirroring Matcho's corner cards */}
      <svg
        aria-hidden="true"
        viewBox="0 0 180 120"
        className="pointer-events-none absolute top-0 left-0 w-40 h-28 opacity-45 select-none"
      >
        <g transform="rotate(-14 30 30)">
          <rect
            x="-18"
            y="-28"
            width="86"
            height="86"
            rx="16"
            fill="#1D2338"
            stroke="#364163"
            strokeWidth="2.5"
          />
          <circle cx="25" cy="15" r="9" fill="#323C5E" />
        </g>
        <g transform="rotate(11 96 18)">
          <rect
            x="48"
            y="-36"
            width="88"
            height="88"
            rx="16"
            fill="#252D46"
            stroke="#46537C"
            strokeWidth="2.5"
          />
          <circle cx="76" cy="-4" r="6" fill="#4B5884" />
          <circle cx="108" cy="20" r="6" fill="#4B5884" />
        </g>
      </svg>

      {/* Bottom-right four colorful Ludo tiles fanned playfully at the bottom edge */}
      <svg
        aria-hidden="true"
        viewBox="0 0 280 96"
        className="pointer-events-none absolute bottom-0 right-0 w-64 h-24 opacity-90 select-none"
      >
        <g transform="translate(30, 34) rotate(-18)">
          <rect width="58" height="72" rx="14" fill="#DC2626" stroke="#FCA5A5" strokeWidth="2.5" />
          <text
            x="29"
            y="40"
            textAnchor="middle"
            fill="#FFFFFF"
            fontSize="22"
            fontWeight="800"
            fontFamily="Outfit, sans-serif"
          >
            ◆
          </text>
        </g>
        <g transform="translate(86, 22) rotate(-7)">
          <rect width="58" height="72" rx="14" fill="#16A34A" stroke="#86EFAC" strokeWidth="2.5" />
          <text
            x="29"
            y="40"
            textAnchor="middle"
            fill="#FFFFFF"
            fontSize="22"
            fontWeight="800"
            fontFamily="Outfit, sans-serif"
          >
            ♣
          </text>
        </g>
        <g transform="translate(144, 16) rotate(6)">
          <rect width="58" height="72" rx="14" fill="#2563EB" stroke="#93C5FD" strokeWidth="2.5" />
          <text
            x="29"
            y="40"
            textAnchor="middle"
            fill="#FFFFFF"
            fontSize="22"
            fontWeight="800"
            fontFamily="Outfit, sans-serif"
          >
            ▲
          </text>
        </g>
        <g transform="translate(202, 24) rotate(17)">
          <rect width="58" height="72" rx="14" fill="#D97706" stroke="#FDE68A" strokeWidth="2.5" />
          <text
            x="29"
            y="40"
            textAnchor="middle"
            fill="#FFFFFF"
            fontSize="22"
            fontWeight="800"
            fontFamily="Outfit, sans-serif"
          >
            ★
          </text>
        </g>
      </svg>
    </>
  );
}
