import { useEffect, useRef, useState } from 'react';

interface DiceGlyphProps {
  value: number | null;
  rollKey?: number;
  preRolling?: boolean;
  accentHex?: string;
  size?: 'sm' | 'md' | 'lg';
}

const PIP_POSITIONS: Record<number, [number, number][]> = {
  1: [[50, 50]],
  2: [
    [28, 28],
    [72, 72],
  ],
  3: [
    [26, 26],
    [50, 50],
    [74, 74],
  ],
  4: [
    [28, 28],
    [72, 28],
    [28, 72],
    [72, 72],
  ],
  5: [
    [26, 26],
    [74, 26],
    [50, 50],
    [26, 74],
    [74, 74],
  ],
  6: [
    [28, 24],
    [72, 24],
    [28, 50],
    [72, 50],
    [28, 76],
    [72, 76],
  ],
};

// Target cube rotation so the rolled face points cleanly toward the viewer
const FACE_ROTATIONS: Record<number, { rx: number; ry: number }> = {
  1: { rx: 0, ry: 0 },
  2: { rx: 0, ry: -90 },
  3: { rx: -90, ry: 0 },
  4: { rx: 90, ry: 0 },
  5: { rx: 0, ry: 90 },
  6: { rx: 0, ry: 180 },
};

const SIZE_PX: Record<'sm' | 'md' | 'lg', number> = {
  sm: 36,
  md: 46,
  lg: 64,
};

function DieFaceSvg({
  face,
  accentHex,
  neutral,
}: {
  face: number;
  accentHex: string;
  neutral?: boolean;
}) {
  if (neutral) {
    return (
      <svg viewBox="0 0 100 100" className="h-[82%] w-[82%]" aria-hidden="true">
        <circle cx="50" cy="50" r="10.5" fill="#94A3B8" />
      </svg>
    );
  }

  const pips = PIP_POSITIONS[face] ?? PIP_POSITIONS[1];
  return (
    <svg viewBox="0 0 100 100" className="h-[84%] w-[84%]" aria-hidden="true">
      {pips.map(([cx, cy], idx) => (
        <circle
          key={idx}
          cx={cx}
          cy={cy}
          r={face === 1 ? 13.5 : 10}
          fill={face === 6 ? accentHex : '#0F172A'}
        />
      ))}
    </svg>
  );
}

/**
 * Hybrid 3D Cube / Crisp Resting Die:
 * - Renders a smooth 6-faced 3D CSS cube with toss arc while actively rolling (1.15s).
 * - Hands off seamlessly to an identical flat crisp die face at rest so browser
 *   preserve-3d flattening or backface culling can NEVER make a die vanish.
 */
export function DiceGlyph({
  value,
  rollKey = 0,
  preRolling = false,
  accentHex = '#3B82F6',
  size = 'sm',
}: DiceGlyphProps) {
  const px = SIZE_PX[size];
  const half = px / 2;
  const radius = size === 'lg' ? 12 : size === 'md' ? 9 : 7;

  const [rotation, setRotation] = useState<{ rx: number; ry: number }>({ rx: -24, ry: 28 });
  const [isTossing, setIsTossing] = useState(false);

  const prevRollKeyRef = useRef<number>(0);
  const tossTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (tossTimerRef.current) clearTimeout(tossTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!value || rollKey <= 0 || rollKey === prevRollKeyRef.current) {
      return;
    }

    prevRollKeyRef.current = rollKey;
    const base = FACE_ROTATIONS[value] ?? FACE_ROTATIONS[1];

    // Start from a fresh slight tilt, then smoothly tumble 1 full revolution onto the exact face
    setRotation({ rx: -24, ry: 28 });
    setIsTossing(true);

    if (tossTimerRef.current) clearTimeout(tossTimerRef.current);
    tossTimerRef.current = setTimeout(() => {
      setIsTossing(false);
      tossTimerRef.current = null;
    }, 1180);

    let innerRaf = 0;
    const outerRaf = requestAnimationFrame(() => {
      innerRaf = requestAnimationFrame(() => {
        setRotation({
          rx: 360 + base.rx,
          ry: 360 + base.ry,
        });
      });
    });

    return () => {
      cancelAnimationFrame(outerRaf);
      if (innerRaf) cancelAnimationFrame(innerRaf);
    };
  }, [value, rollKey]);

  const show3DCube = isTossing || preRolling;

  const faceStyleBase = {
    borderRadius: `${radius}px`,
    border: `1.5px solid ${value ? accentHex : 'rgba(148,163,184,0.4)'}`,
    boxShadow: 'inset 0 2px 4px rgba(255,255,255,0.92), inset 0 -3px 6px rgba(15,23,42,0.14)',
  };

  if (!show3DCube) {
    return (
      <div
        className="relative flex shrink-0 items-center justify-center"
        style={{ width: `${px + 6}px`, height: `${px + 6}px` }}
      >
        {size === 'lg' && (
          <div className="pointer-events-none absolute -bottom-2 h-3 w-[78%] rounded-full bg-black/45 blur-[4px]" />
        )}
        <div
          className="flex items-center justify-center bg-gradient-to-br from-white via-slate-50 to-slate-200 shadow-[0_4px_12px_rgba(0,0,0,0.35)]"
          style={{
            width: `${px}px`,
            height: `${px}px`,
            ...faceStyleBase,
          }}
        >
          <DieFaceSvg face={value ?? 1} accentHex={accentHex} neutral={value === null} />
        </div>
      </div>
    );
  }

  const faces: Array<{ num: number; transform: string; neutral?: boolean }> = [
    { num: 1, transform: `rotateY(0deg) translateZ(${half}px)`, neutral: value === null },
    { num: 2, transform: `rotateY(90deg) translateZ(${half}px)` },
    { num: 3, transform: `rotateX(90deg) translateZ(${half}px)` },
    { num: 4, transform: `rotateX(-90deg) translateZ(${half}px)` },
    { num: 5, transform: `rotateY(-90deg) translateZ(${half}px)` },
    { num: 6, transform: `rotateY(180deg) translateZ(${half}px)` },
  ];

  return (
    <div
      className="relative flex shrink-0 items-center justify-center"
      style={{
        width: `${px + 6}px`,
        height: `${px + 6}px`,
        perspective: `${px * 6}px`,
      }}
    >
      {size === 'lg' && (
        <div
          className={`pointer-events-none absolute -bottom-2 h-3 w-[78%] rounded-full bg-black/50 blur-[4px] ${
            isTossing ? 'animate-dice-shadow' : ''
          }`}
        />
      )}

      <div
        className={isTossing ? 'animate-dice-toss' : ''}
        style={{
          width: `${px}px`,
          height: `${px}px`,
          transformStyle: 'preserve-3d',
        }}
      >
        <div
          className={preRolling && !isTossing ? 'animate-dice-prespin' : ''}
          style={{
            position: 'relative',
            width: '100%',
            height: '100%',
            transformStyle: 'preserve-3d',
            transform: `rotateX(${rotation.rx}deg) rotateY(${rotation.ry}deg)`,
            transition: isTossing
              ? 'transform 1150ms cubic-bezier(0.14, 0.9, 0.22, 1)'
              : 'none',
            willChange: 'transform',
          }}
        >
          {faces.map((f) => (
            <div
              key={f.num}
              className="flex items-center justify-center bg-gradient-to-br from-white via-slate-50 to-slate-200"
              style={{
                position: 'absolute',
                inset: 0,
                backfaceVisibility: 'hidden',
                WebkitBackfaceVisibility: 'hidden',
                ...faceStyleBase,
                transform: f.transform,
              }}
            >
              <DieFaceSvg face={f.num} accentHex={accentHex} neutral={f.neutral} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
