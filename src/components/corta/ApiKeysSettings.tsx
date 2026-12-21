import { useEffect, useState, type FormEvent } from "react";
import { CheckCircle2, ExternalLink, Eye, EyeOff, KeyRound, Trash2 } from "lucide-react";

import {
  maskApiKey,
  readApiKey,
  readApiKeyUseEnabled,
  saveApiKeyUseEnabled,
  removeApiKey,
  saveApiKey,
  type ApiKeyProvider,
} from "@/lib/api-keys";

type ProviderInfo = {
  provider: ApiKeyProvider;
  title: string;
  description: string;
  getKeyUrl: string;
  placeholder: string;  
  useToggleLabel?: string;
};

const PROVIDERS: ProviderInfo[] = [
  {
    provider: "gemini",
    title: "Gemini (Google AI Studio)",
    description:
      "Usada nos cortes inteligentes e ganchos, direto do seu aparelho para o Google, na sua conta.",
    getKeyUrl: "https://aistudio.google.com/apikey",
    placeholder: "Cole sua chave do Gemini",
    useToggleLabel: "Usar minha chave Gemini nos cortes e ganchos",
  },
  {
    provider: "groq",
    title: "Groq",
    description:
      "Usada na transcrição (Whisper). Com a sua chave Groq, o áudio é enviado direto do seu aparelho para a Groq, na sua conta.",
    getKeyUrl: "https://console.groq.com/keys",
    placeholder: "Cole sua chave da Groq",
    useToggleLabel: "Usar minha chave Groq na transcrição",
  },
  {
    provider: "pixabay",
    title: "Pixabay (banco de imagem e vídeo)",
    description:
      "Banco gratuito de fotos e vídeos para usar como B-roll no editor. A busca usa a sua chave direto do seu aparelho para a Pixabay. A chave gratuita aparece na página da API depois de entrar na sua conta Pixabay.",
    getKeyUrl: "https://pixabay.com/api/docs/",
    placeholder: "Cole sua chave da Pixabay",
  },
];

type Feedback = { kind: "error" | "success"; text: string };

function ApiKeyCard({ info }: { info: ProviderInfo }) {
  const [draft, setDraft] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [savedMasked, setSavedMasked] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [confirmingRemove, setConfirmingRemove] = useState(false);
  const [useEnabled, setUseEnabled] = useState(true);
  const inputId = `api-key-${info.provider}`;
  const feedbackId = `${inputId}-feedback`;

  useEffect(() => {
    const saved = readApiKey(info.provider);
    setSavedMasked(saved ? maskApiKey(saved) : null);
    setUseEnabled(readApiKeyUseEnabled(info.provider));
  }, [info.provider]);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const result = saveApiKey(info.provider, draft);
    if (!result.ok) {
      setFeedback({ kind: "error", text: result.message });
      return;
    }
    setSavedMasked(maskApiKey(result.value));
    setDraft("");
    setShowKey(false);
    setConfirmingRemove(false);
    setFeedback({ kind: "success", text: "Chave salva neste navegador." });
  };

  const onRemove = () => {
    if (!removeApiKey(info.provider)) {
      setFeedback({
        kind: "error",
        text: "Não foi possível remover a chave deste navegador. Tente de novo.",
      });
      return;
    }
    setSavedMasked(null);
    setDraft("");
    setShowKey(false);
    setConfirmingRemove(false);
    setFeedback({ kind: "success", text: "Chave removida deste navegador." });
  };

  return (
    <article className="rounded-2xl border border-white/10 bg-white/5 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h4 className="text-sm font-bold text-white">{info.title}</h4>
        <a
          href={info.getKeyUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 text-xs font-semibold text-violet-200 underline-offset-4 hover:underline"
        >
          Pegar chave gratuita
          <ExternalLink className="h-3.5 w-3.5" aria-hidden />
        </a>
      </div>
      <p className="mt-1 text-xs leading-5 text-violet-100/70">{info.description}</p>
      <p aria-live="polite" className="mt-3 flex items-center gap-1.5 text-xs font-medium">
        {savedMasked ? (
          <>
            <CheckCircle2 className="h-4 w-4 text-emerald-400" aria-hidden />
            <span>Chave salva neste navegador ({savedMasked})</span>
          </>
        ) : (
          <span className="text-violet-100/70">Nenhuma chave salva</span>
        )}
      </p>
      <form onSubmit={onSubmit} className="mt-3">
        <label
          htmlFor={inputId}
          className="text-[11px] font-semibold uppercase tracking-[0.14em] text-violet-100/70"
        >
          Chave de API
        </label>
        <div className="mt-1.5 flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <input
              id={inputId}
              type={showKey ? "text" : "password"}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder={info.placeholder}
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              aria-invalid={feedback?.kind === "error" || undefined}
              aria-describedby={feedback ? feedbackId : undefined}
              className="w-full rounded-xl border border-white/10 bg-black/20 py-2.5 pl-3 text-white pr-11 text-sm outline-none placeholder:text-violet-100/40 focus:border-violet-300/60"
            />
            <button
              type="button"
              onClick={() => setShowKey((current) => !current)}
              aria-label={showKey ? "Ocultar chave" : "Mostrar chave"}
              title={showKey ? "Ocultar chave" : "Mostrar chave"}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-violet-100/70 transition hover:bg-white/10 hover:text-foreground"
            >
              {showKey ? (
                <EyeOff className="h-4 w-4" aria-hidden />
              ) : (
                <Eye className="h-4 w-4" aria-hidden />
              )}
            </button>
          </div>
          <button
            type="submit"
            className="rounded-xl bg-violet-500 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-violet-400"
          >
            Salvar
          </button>
        </div>
      </form>
      {info.useToggleLabel && (
      <label className="mt-3 flex items-start gap-2.5 text-xs leading-5">
        <input
          type="checkbox"
          checked={useEnabled}
          onChange={(event) => {
            setUseEnabled(event.target.checked);
            saveApiKeyUseEnabled(info.provider, event.target.checked);
          }}
          className="mt-0.5 h-4 w-4 shrink-0 accent-violet-500"
        />
        <span>
          {info.useToggleLabel}
          <span className="block text-muted-foreground">
            Desligado: usa o servidor, sem apagar a chave salva.
          </span>
        </span>
      </label>
      )}
      {feedback && (
        <p
          id={feedbackId}
          role={feedback.kind === "error" ? "alert" : "status"}
          className={`mt-2 text-xs leading-5 ${
            feedback.kind === "error" ? "text-red-300" : "text-emerald-300"
          }`}
        >
          {feedback.text}
        </p>
      )}
      {savedMasked && !confirmingRemove && (
        <button
          type="button"
          onClick={() => {
            setConfirmingRemove(true);
            setFeedback(null);
          }}
          className="mt-3 inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-semibold transition hover:bg-white/10"
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden />
          Remover
        </button>
      )}
      {savedMasked && confirmingRemove && (
        <div className="mt-3 rounded-xl border border-white/10 bg-black/20 p-3">
          <p className="text-xs leading-5">Remover a chave salva deste navegador?</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onRemove}
              className="rounded-lg bg-red-500/90 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-red-500"
            >
              Sim, remover
            </button>
            <button
              type="button"
              onClick={() => setConfirmingRemove(false)}
              className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-semibold transition hover:bg-white/10"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}
    </article>
  );
}

/**
 * Seção "Chaves de API" das Configurações (Passo 24): só a tela e o
 * armazenamento no navegador do usuário. O uso das chaves é o Passo 25.
 */
export function ApiKeysSettings() {
  return (
    <section aria-labelledby="api-keys-title" className="glass-card rounded-[28px] p-5 sm:p-6">
      <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-600 to-cyan-500 text-white">
        <KeyRound className="h-5 w-5" aria-hidden="true" />
      </span>
      <h3 id="api-keys-title" className="mt-4 text-lg font-bold text-white">
        Chaves de API
      </h3>
      <p className="mt-1 max-w-2xl text-sm leading-6 text-violet-100/70">
        As chaves ficam guardadas só neste navegador e são usadas direto do seu aparelho. Elas nunca
        são enviadas para o nosso servidor, e você pode remover quando quiser.
      </p>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        {PROVIDERS.map((info) => (
          <ApiKeyCard key={info.provider} info={info} />
        ))}
      </div>
    </section>
  );
}
