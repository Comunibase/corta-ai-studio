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
 */
export function Logo({ variant = "full", size = 32, className }: LogoProps) {
  return (
    <img
      src={LOGO_SRC[variant]}
      alt="Corta AI Studio"
      className={className}
      style={{ height: size, width: "auto" }}
    />
  );
}

export default Logo;
