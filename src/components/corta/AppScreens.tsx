import { useState, type FormEvent } from "react";
import {
  KeyRound,
  Lightbulb,
  Monitor,
  Moon,
  Search,
  Sparkles,
  Sun,
  Youtube,
} from "lucide-react";
import { buildYouTubeSearchUrl, generateVideoIdeas, type VideoIdea } from "@/lib/ideas";
import type { ResolvedTheme, ThemePreference } from "@/lib/theme";

export function IdeasScreen({ onUseIdea }: { onUseIdea: () => void }) {
  const [topic, setTopic] = useState("");
  const [ideas, setIdeas] = useState<VideoIdea[]>(() => generateVideoIdeas(""));
  const [searchInput, setSearchInput] = useState("");
  const [preparedQuery, setPreparedQuery] = useState<string | null>(null);

  const handleGenerate = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setIdeas(generateVideoIdeas(topic));
  };

  const handleSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const query = searchInput.trim();
    setPreparedQuery(query.length > 0 ? query : null);
  };

  return (
    <section aria-label="Ideias" className="flex flex-col gap-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.3em] text-cyan-300">Ideias</p>
        <h2 className="mt-3 text-3xl font-black text-white sm:text-4xl">
          O que você vai gravar hoje?
        </h2>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-violet-100/70">
          Sugestões rápidas de vídeos e cortes a partir de um tema, e um campo para preparar
          a busca de ideias no YouTube.
        </p>
      </div>

      <form onSubmit={handleSearch} className="glass-card rounded-[28px] p-5 sm:p-6">
        <label htmlFor="idea-youtube-search" className="text-sm font-semibold text-white">
          Buscar ideias no YouTube
        </label>
        <div className="mt-3 flex flex-col gap-3 sm:flex-row">
          <input
            id="idea-youtube-search"
            type="search"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder="Ex.: cortes de futebol, receitas rápidas..."
            className="min-h-12 flex-1 rounded-2xl border border-white/10 bg-white/5 px-4 text-white outline-none placeholder:text-violet-200/50 focus:border-cyan-300/60"
          />
          <button
            type="submit"
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-violet-500 via-fuchsia-500 to-cyan-400 px-5 text-sm font-bold text-white shadow-lg shadow-violet-950/40"
          >
            <Search className="h-4 w-4" aria-hidden="true" />
            Buscar no YouTube
          </button>
        </div>
        {preparedQuery !== null ? (
          <div
            role="status"
            className="mt-4 rounded-2xl border border-cyan-300/30 bg-cyan-400/10 p-4 text-sm leading-6 text-violet-100"
          >
            <p>
              Busca preparada para “{preparedQuery}”. A busca real dentro do app chega no
              Passo 27 — por enquanto, nenhum resultado foi buscado aqui.
            </p>
            <a
              href={buildYouTubeSearchUrl(preparedQuery)}
              target="_blank"
              rel="noreferrer"
              className="mt-2 inline-flex items-center gap-2 font-semibold text-cyan-300 underline"
            >
              <Youtube className="h-4 w-4" aria-hidden="true" />
              Abrir esta busca no YouTube
            </a>
          </div>
        ) : null}
      </form>

      <form onSubmit={handleGenerate} className="glass-card rounded-[28px] p-5 sm:p-6">
        <label htmlFor="idea-topic" className="text-sm font-semibold text-white">
          Sobre o que é o seu canal?
        </label>
        <div className="mt-3 flex flex-col gap-3 sm:flex-row">
          <input
            id="idea-topic"
            type="text"
            value={topic}
            onChange={(event) => setTopic(event.target.value)}
            placeholder="Ex.: futebol, culinária, games..."
            className="min-h-12 flex-1 rounded-2xl border border-white/10 bg-white/5 px-4 text-white outline-none placeholder:text-violet-200/50 focus:border-cyan-300/60"
          />
          <button
            type="submit"
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-white/15 bg-white/10 px-5 text-sm font-bold text-white"
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            Gerar ideias
          </button>
        </div>
        <p className="mt-3 text-xs leading-5 text-violet-200/60">
          Ideias geradas localmente a partir do tema — sem chamar nenhuma API por enquanto.
        </p>
      </form>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {ideas.map((idea) => (
          <article key={idea.title} className="glass-card flex flex-col rounded-[24px] p-5">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-600 to-cyan-500 text-white">
              <Lightbulb className="h-5 w-5" aria-hidden="true" />
            </span>
            <h3 className="mt-4 text-base font-bold leading-6 text-white">{idea.title}</h3>
            <p className="mt-2 flex-1 text-sm leading-6 text-violet-100/70">{idea.hook}</p>
            <p className="mt-4 inline-flex w-fit rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs font-semibold text-cyan-200">
              {idea.format}
            </p>
            <button
              type="button"
              onClick={onUseIdea}
              className="mt-4 inline-flex min-h-11 items-center justify-center rounded-2xl bg-gradient-to-r from-violet-500 via-fuchsia-500 to-cyan-400 px-4 text-sm font-bold text-white"
            >
              Usar esta ideia
            </button>
          </article>
        ))}
      </div>
    </section>
  );
}

const THEME_OPTIONS: Array<{
  id: ThemePreference;
  label: string;
  description: string;
  icon: typeof Moon;
}> = [
  { id: "dark", label: "Escura", description: "Visual escuro da marca", icon: Moon },
  { id: "light", label: "Clara", description: "Visual claro e leve", icon: Sun },
  { id: "system", label: "Sistema", description: "Segue o ajuste do aparelho", icon: Monitor },
];

export function SettingsScreen({
  themePreference,
  resolvedTheme,
  onThemeChange,
}: {
  themePreference: ThemePreference;
  resolvedTheme: ResolvedTheme;
  onThemeChange: (preference: ThemePreference) => void;
}) {
  return (
    <section aria-label="Configurações" className="flex flex-col gap-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.3em] text-cyan-300">
          Configurações
        </p>
        <h2 className="mt-3 text-3xl font-black text-white sm:text-4xl">Ajustes do app</h2>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-violet-100/70">
          Escolha como o Corta AI se apresenta para você. A preferência fica salva neste
          navegador.
        </p>
      </div>

      <div className="glass-card rounded-[28px] p-5 sm:p-6">
        <h3 className="text-lg font-bold text-white">Tema</h3>
        <p className="mt-1 text-sm leading-6 text-violet-100/70">
          Escura é o padrão atual; Sistema segue o modo claro/escuro do seu aparelho.
        </p>
        <div role="radiogroup" aria-label="Tema" className="mt-4 grid gap-3 sm:grid-cols-3">
          {THEME_OPTIONS.map((option) => {
            const Icon = option.icon;
            const isSelected = option.id === themePreference;
            return (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={isSelected}
                onClick={() => onThemeChange(option.id)}
                className={`flex flex-col items-start gap-2 rounded-2xl border p-4 text-left transition ${
                  isSelected
                    ? "border-cyan-300/70 bg-gradient-to-br from-violet-600/30 to-cyan-500/20 text-white"
                    : "border-white/10 bg-white/5 text-violet-100 hover:bg-white/10"
                }`}
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
                <span className="text-sm font-bold">{option.label}</span>
                <span className="text-xs leading-5 opacity-70">{option.description}</span>
              </button>
            );
          })}
        </div>
        <p role="status" className="mt-4 text-sm leading-6 text-violet-100/80">
          Tema aplicado agora: {resolvedTheme === "dark" ? "escuro" : "claro"}
          {themePreference === "system" ? " (seguindo o sistema)" : ""}. O editor e a prévia do
          vídeo continuam escuros por dentro.
        </p>
      </div>

      <div className="glass-card rounded-[28px] p-5 sm:p-6">
        <span className="inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-600 to-cyan-500 text-white">
          <KeyRound className="h-5 w-5" aria-hidden="true" />
        </span>
        <h3 className="mt-4 text-lg font-bold text-white">Chaves de API</h3>
        <p className="mt-1 max-w-2xl text-sm leading-6 text-violet-100/70">
          Espaço reservado para o Passo 24: aqui você vai cadastrar suas chaves com segurança.
          Nenhum campo de chave por enquanto.
        </p>
        <button
          type="button"
          disabled
          className="mt-4 inline-flex min-h-11 cursor-not-allowed items-center rounded-2xl border border-white/10 bg-white/5 px-4 text-sm font-bold text-violet-200/60"
        >
          Em breve
        </button>
      </div>
    </section>
  );
}
