export type LogoVariant = "full" | "mark" | "mono";

const LOGO_SRC: Record<LogoVariant, string> = {
  full: "/logo-full.png",
  mark: "/logo-mark.png",
  mono: "/logo-mark.png",
};

type LogoProps = {
  variant?: LogoVariant;
  /** Altura da logo em pixels. A largura segue a proporção da imagem. */
  size?: number;
  className?: string;
};

/**
 * Logo do Corta AI Studio com as imagens reais da marca em `public/`.
 * `full` é a logo completa (marca + wordmark); `mark` e `mono` usam a
 * marca "C" sozinha.
 *
 * No tema escuro, o filtro levanta brilho/contraste e adiciona um brilho
 * violeta suave para a logo não parecer camuflada nem com um retângulo
 * aparente atrás (halo escuro semitransparente dos PNGs transparentes).
 */
export function Logo({ variant = "full", size = 40, className }: LogoProps) {
  return (
    <img
      src={LOGO_SRC[variant]}
      alt="Corta AI Studio"
      className={`${className ?? ""} dark:[filter:brightness(1.15)_contrast(1.05)_drop-shadow(0_0_12px_rgba(139,92,246,0.45))]`.trim()}
      style={{ height: size, width: "auto" }}
    />
  );
}

export default Logo;
