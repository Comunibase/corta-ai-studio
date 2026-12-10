import { useId } from "react";

import { cn } from "@/lib/utils";

export type LogoVariant = "full" | "mark" | "mono";

type LogoProps = {
  variant?: LogoVariant;
  /** Altura da marca em pixels. A largura segue a proporção 9:16. */
  size?: number;
  className?: string;
};

/** Pontos da diagonal que divide a moldura e do triângulo de play. */
const UPPER_POINTS = "5,5 85,5 85,125 5,30";
const LOWER_POINTS = "5,30 85,125 85,155 5,155";
const PLAY_POINTS = "44,38 44,66 66,52";

/**
 * Marca do Corta AI Studio: moldura vertical 9:16 em gradiente
 * violeta → magenta, cortada por uma diagonal branca (metade superior
 * sólida, metade inferior apenas contorno) e com um triângulo de play
 * branco no centro da metade superior.
 */
function LogoMark({ size, mono }: { size: number; mono: boolean }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const gradientId = `corta-gradient-${uid}`;
  const upperId = `corta-upper-${uid}`;
  const lowerId = `corta-lower-${uid}`;
  const maskId = `corta-mask-${uid}`;
  const paint = mono ? "currentColor" : `url(#${gradientId})`;

  return (
    <svg
      width={(size * 9) / 16}
      height={size}
      viewBox="0 0 90 160"
      className="shrink-0"
      aria-hidden="true"
    >
      <defs>
        {!mono && (
          <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#7C3AED" />
            <stop offset="1" stopColor="#C026D3" />
          </linearGradient>
        )}
        <clipPath id={upperId}>
          <polygon points={UPPER_POINTS} />
        </clipPath>
        <clipPath id={lowerId}>
          <polygon points={LOWER_POINTS} />
        </clipPath>
        {mono && (
          <mask id={maskId}>
            <polygon points={UPPER_POINTS} fill="#fff" />
            <polygon points={PLAY_POINTS} fill="#000" />
          </mask>
        )}
      </defs>
      <rect
        x="5"
        y="5"
        width="80"
        height="150"
        rx="18"
        fill={paint}
        clipPath={`url(#${upperId})`}
        mask={mono ? `url(#${maskId})` : undefined}
      />
      <rect
        x="5"
        y="5"
        width="80"
        height="150"
        rx="18"
        fill="none"
        stroke={paint}
        strokeWidth="6"
        clipPath={`url(#${lowerId})`}
      />
      <line
        x1="5"
        y1="30"
        x2="85"
        y2="125"
        stroke={mono ? "currentColor" : "#fff"}
        strokeWidth="6"
        strokeLinecap="round"
      />
      {!mono && <polygon points={PLAY_POINTS} fill="#fff" />}
    </svg>
  );
}

export function Logo({ variant = "full", size = 32, className }: LogoProps) {
  if (variant === "mark" || variant === "mono") {
    return (
      <span
        className={cn("inline-flex", className)}
        role="img"
        aria-label="Corta AI Studio"
      >
        <LogoMark size={size} mono={variant === "mono"} />
      </span>
    );
  }

  return (
    <span
      className={cn("inline-flex items-center gap-2.5", className)}
      role="img"
      aria-label="Corta AI Studio"
    >
      <LogoMark size={size} mono={false} />
      <span className="flex flex-col leading-none">
        <span
          className="font-extrabold tracking-tight"
          style={{ fontSize: size * 0.5 }}
        >
          Corta
          <span className="bg-gradient-to-r from-[#7C3AED] to-[#C026D3] bg-clip-text text-transparent">
            AI
          </span>
        </span>
        <span
          className="mt-1 font-semibold uppercase tracking-[0.32em] opacity-60"
          style={{ fontSize: size * 0.24 }}
        >
          Studio
        </span>
      </span>
    </span>
  );
}
