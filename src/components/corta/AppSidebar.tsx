import { Clapperboard, FolderOpen, Home, Lightbulb, Settings } from "lucide-react";
import { Logo } from "@/components/corta/Logo";
import type { ResolvedTheme } from "@/lib/theme";

export type AppSection = "inicio" | "projetos" | "compilado" | "ideias" | "configuracoes";

type NavItem = {
  id: AppSection;
  label: string;
  icon: typeof Home;
  premium?: boolean;
};

const NAV_ITEMS: NavItem[] = [
  { id: "inicio", label: "Início", icon: Home },
  { id: "projetos", label: "Projetos", icon: FolderOpen },
  { id: "compilado", label: "Compilado", icon: Clapperboard, premium: true },
  { id: "ideias", label: "Ideias", icon: Lightbulb },
  { id: "configuracoes", label: "Configurações", icon: Settings },
];

export function AppSidebar({
  activeSection,
  onNavigate,
  resolvedTheme,
}: {
  activeSection: AppSection;
  onNavigate: (section: AppSection) => void;
  resolvedTheme: ResolvedTheme;
}) {
  const isDark = resolvedTheme === "dark";
  return (
    <>
      <aside
        className={`studio-sidebar fixed inset-y-0 left-0 z-40 hidden w-[264px] flex-col lg:flex ${
          isDark ? "bg-[#141033] text-white" : "bg-white text-[#1A1246]"
        }`}
        aria-label="Barra lateral"
      >
        <div className="px-6 pb-2 pt-7">
          <Logo />
        </div>
        <nav className="mt-8 flex flex-col gap-2 px-3" aria-label="Seções principais">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = item.id === activeSection;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                aria-current={isActive ? "page" : undefined}
                className={`flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-left text-sm font-medium transition ${
                  isActive
                    ? "bg-gradient-to-r from-violet-600 to-cyan-500 text-white shadow-lg shadow-violet-950/40"
                    : isDark
                      ? "text-violet-100/80 hover:bg-white/5 hover:text-white"
                      : "text-[#1A1246]/70 hover:bg-[#1A1246]/5 hover:text-[#1A1246]"
                }`}
              >
                <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span className="max-w-full break-words text-center leading-tight">{item.label}</span>
                {item.premium && (
                  <span className="rounded-full bg-gradient-to-r from-amber-400 to-violet-600 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-white">
                    Premium
                  </span>
                )}
              </button>
            );
          })}
        </nav>
        <p
          className={`mt-auto px-6 pb-8 text-xs leading-5 ${
            isDark ? "text-violet-200/60" : "text-[#1A1246]/60"
          }`}
        >
          {isDark ? "Tema escuro ativo" : "Tema claro ativo"} · Envie um link do YouTube e
          transforme os melhores trechos em cortes prontos para publicar.
        </p>
      </aside>
      <nav
        aria-label="Navegação principal"
        className={`fixed inset-x-0 bottom-0 z-50 grid w-full max-w-full grid-cols-5 overflow-x-clip border-t px-1 pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_24px_rgba(0,0,0,0.35)] backdrop-blur lg:hidden ${
          isDark ? "border-white/10 bg-[#141033]" : "border-[#1A1246]/10 bg-white"
        }`}
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = item.id === activeSection;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              aria-current={isActive ? "page" : undefined}
              className={`flex min-h-[64px] min-w-0 flex-col items-center justify-center gap-1 px-0.5 py-3 text-[10px] leading-tight font-medium ${
                isActive
                  ? isDark
                    ? "text-cyan-300"
                    : "text-violet-700"
                  : isDark
                    ? "text-violet-100/70"
                    : "text-[#1A1246]/60"
              }`}
            >
              <span
                className={`h-1 w-6 rounded-full ${
                  isActive ? "bg-gradient-to-r from-violet-500 to-cyan-400" : "bg-transparent"
                }`}
                aria-hidden="true"
              />
              <Icon className="h-5 w-5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
              <span className="max-w-full break-words text-center leading-tight">{item.label}</span>
              {item.premium && (
                <span className="rounded-full bg-gradient-to-r from-amber-400 to-violet-600 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-white">
                  Premium
                </span>
              )}
            </button>
          );
        })}
      </nav>
    </>
  );
}
