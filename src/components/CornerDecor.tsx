export function CornerDecor() {
  return (
    <>
      {/* Top-left stylized Ludo Dice peeking in */}
      <svg
        aria-hidden="true"
        viewBox="0 0 180 130"
        className="pointer-events-none absolute top-0 left-0 h-28 w-40 opacity-55 select-none"
      >
        <defs>
          <linearGradient id="die-face-dark" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#26314D" />
            <stop offset="100%" stopColor="#141B2E" />
          </linearGradient>
          <linearGradient id="die-face-light" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#35456B" />
            <stop offset="100%" stopColor="#1B243D" />
          </linearGradient>
        </defs>

        {/* Back Die */}
        <g transform="translate(-14, -18) rotate(-18 45 45)">
          <rect
            x="10"
            y="10"
            width="68"
            height="68"
            rx="16"
            fill="url(#die-face-dark)"
            stroke="#475985"
            strokeWidth="2.5"
          />
          <circle cx="30" cy="30" r="5.5" fill="#7D92C4" />
          <circle cx="58" cy="30" r="5.5" fill="#7D92C4" />
          <circle cx="44" cy="44" r="5.5" fill="#7D92C4" />
          <circle cx="30" cy="58" r="5.5" fill="#7D92C4" />
          <circle cx="58" cy="58" r="5.5" fill="#7D92C4" />
        </g>

        {/* Front Die */}
        <g transform="translate(52, -26) rotate(14 45 45)">
          <rect
            x="10"
            y="10"
            width="64"
            height="64"
            rx="15"
            fill="url(#die-face-light)"
            stroke="#647BB2"
            strokeWidth="2.5"
          />
          <circle cx="28" cy="27" r="5" fill="#CBD5E1" />
          <circle cx="56" cy="27" r="5" fill="#CBD5E1" />
          <circle cx="28" cy="42" r="5" fill="#CBD5E1" />
          <circle cx="56" cy="42" r="5" fill="#CBD5E1" />
          <circle cx="28" cy="57" r="5" fill="#CBD5E1" />
          <circle cx="56" cy="57" r="5" fill="#CBD5E1" />
        </g>
      </svg>

      {/* Bottom-right colorful sculpted Ludo Pawns & White Die */}
      <svg
        aria-hidden="true"
        viewBox="0 0 280 110"
        className="pointer-events-none absolute right-0 bottom-0 h-26 w-64 opacity-95 select-none"
      >
        <defs>
          <linearGradient id="pawn-red" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#F87171" />
            <stop offset="100%" stopColor="#B91C1C" />
          </linearGradient>
          <linearGradient id="pawn-green" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#4ADE80" />
            <stop offset="100%" stopColor="#15803D" />
          </linearGradient>
          <linearGradient id="pawn-yellow" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#FCD34D" />
            <stop offset="100%" stopColor="#B45309" />
          </linearGradient>
          <linearGradient id="pawn-blue" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#60A5FA" />
            <stop offset="100%" stopColor="#1D4ED8" />
          </linearGradient>
        </defs>

        {/* Red Pawn */}
        <g transform="translate(52, 34) rotate(-14)">
          <ellipse cx="22" cy="70" rx="18" ry="6" fill="#000" fillOpacity="0.45" />
          <path
            d="M8,66 C8,46 15,36 22,28 C29,36 36,46 36,66 Z"
            fill="url(#pawn-red)"
            stroke="#FCA5A5"
            strokeWidth="2"
          />
          <circle cx="22" cy="19" r="11" fill="url(#pawn-red)" stroke="#FCA5A5" strokeWidth="2" />
          <circle cx="18.5" cy="15.5" r="3" fill="#FFF" fillOpacity="0.55" />
        </g>

        {/* Green Pawn */}
        <g transform="translate(106, 22) rotate(-4)">
          <ellipse cx="22" cy="72" rx="18" ry="6" fill="#000" fillOpacity="0.45" />
          <path
            d="M8,68 C8,48 15,38 22,30 C29,38 36,48 36,68 Z"
            fill="url(#pawn-green)"
            stroke="#86EFAC"
            strokeWidth="2"
          />
          <circle cx="22" cy="20" r="11" fill="url(#pawn-green)" stroke="#86EFAC" strokeWidth="2" />
          <circle cx="18.5" cy="16.5" r="3" fill="#FFF" fillOpacity="0.55" />
        </g>

        {/* Crisp Tilted White Gaming Die */}
        <g transform="translate(154, 42) rotate(12 24 24)">
          <rect
            x="0"
            y="0"
            width="46"
            height="46"
            rx="11"
            fill="#F8FAFC"
            stroke="#CBD5E1"
            strokeWidth="2"
          />
          <circle cx="13" cy="13" r="4" fill="#EF4444" />
          <circle cx="33" cy="13" r="4" fill="#EF4444" />
          <circle cx="13" cy="23" r="4" fill="#EF4444" />
          <circle cx="33" cy="23" r="4" fill="#EF4444" />
          <circle cx="13" cy="33" r="4" fill="#EF4444" />
          <circle cx="33" cy="33" r="4" fill="#EF4444" />
        </g>

        {/* Yellow Pawn */}
        <g transform="translate(202, 26) rotate(9)">
          <ellipse cx="22" cy="70" rx="18" ry="6" fill="#000" fillOpacity="0.45" />
          <path
            d="M8,66 C8,46 15,36 22,28 C29,36 36,46 36,66 Z"
            fill="url(#pawn-yellow)"
            stroke="#FDE68A"
            strokeWidth="2"
          />
          <circle cx="22" cy="19" r="11" fill="url(#pawn-yellow)" stroke="#FDE68A" strokeWidth="2" />
          <circle cx="18.5" cy="15.5" r="3" fill="#FFF" fillOpacity="0.6" />
        </g>

        {/* Blue Pawn */}
        <g transform="translate(240, 42) rotate(18)">
          <path
            d="M8,64 C8,45 15,35 22,27 C29,35 36,45 36,64 Z"
            fill="url(#pawn-blue)"
            stroke="#93C5FD"
            strokeWidth="2"
          />
          <circle cx="22" cy="18" r="10.5" fill="url(#pawn-blue)" stroke="#93C5FD" strokeWidth="2" />
          <circle cx="18.5" cy="14.5" r="2.8" fill="#FFF" fillOpacity="0.55" />
        </g>
      </svg>
    </>
  );
}
