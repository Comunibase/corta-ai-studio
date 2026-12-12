import { useEffect, useState } from "react";
import { Check, Copy, Loader2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { resolveUserApiKey } from "@/lib/api-keys";
import {
  POSTING_PLATFORMS,
  buildLocalPostingPackage,
  formatPostingEntryForCopy,
  generatePostingPackage,
  loadPostingPackage,
  normalizeHashtags,
  savePostingPackage,
  type PostingPackage as PostingPackageData,
  type PostingPackageEntry,
  type PostingPlatform,
} from "@/lib/posting-package";

/**
 * Passo 31 — pacote de postagem (Premium, sem bloquear uso).
 *
 * Botão no editor do corte que gera textos prontos para TikTok,
 * Instagram Reels e YouTube Shorts a partir da transcrição, do título
 * e do gancho do corte. Com a chave Gemini do usuário, a geração sai
 * direto do navegador (Passo 25); sem chave, monta um pacote local
 * honesto a partir do título, do gancho e das hashtags que o corte já
 * tem. Cada campo é editável, tem contador e botão de copiar, e o
 * pacote fica salvo junto do corte neste navegador para reabrir depois.
 */

function PremiumSeal() {
  return (
    <span className="rounded-full border border-amber-400/40 bg-amber-400/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-300">
      Premium
    </span>
  );
}

function PostingField({
  label,
  value,
  limit,
  limitLabel,
  rows,
  copied,
  onChange,
  onBlur,
  onCopy,
}: {
  label: string;
  value: string;
  limit: number;
  limitLabel: string;
  rows: number;
  copied: boolean;
  onChange: (value: string) => void;
  onBlur?: () => void;
  onCopy: () => void;
}) {
  const count = limitLabel === "hashtags" ? value.split(/[\s,]+/).filter(Boolean).length : value.length;
  const over = count > limit;
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-foreground">{label}</span>
        <span className="flex items-center gap-2">
          <span className={over ? "text-[11px] text-red-400" : "text-[11px] text-muted-foreground"}>
            {count}/{limit} {limitLabel}
          </span>
          <Button type="button" variant="ghost" size="sm" className="h-6 px-2 text-[11px]" onClick={onCopy}>
            {copied ? <Check className="mr-1 h-3 w-3" /> : <Copy className="mr-1 h-3 w-3" />}
            {copied ? "Copiado" : "Copiar"}
          </Button>
        </span>
      </div>
      <textarea
        value={value}
        rows={rows}
        onChange={(event) => onChange(event.target.value)}
        onBlur={onBlur}
        className="w-full resize-y rounded-md border border-border bg-background/60 px-2 py-1.5 text-sm text-foreground outline-none focus:border-primary/60"
      />
    </div>
  );
}

export function PostingPackage({
  clipId,
  title,
  hook,
  reason,
  hashtags,
  transcript,
}: {
  clipId: string;
  title: string;
  hook: string;
  reason?: string;
  hashtags: string[];
  transcript: string;
}) {
  const [open, setOpen] = useState(false);
  const [pkg, setPkg] = useState<PostingPackageData | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState<PostingPlatform>("tiktok");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Reabre o pacote salvo junto do corte, sem depender de rede.
  useEffect(() => {
    setPkg(loadPostingPackage(window.localStorage, clipId));
    setNotice(null);
    setOpen(false);
  }, [clipId]);

  function persist(next: PostingPackageData) {
    setPkg(next);
    savePostingPackage(window.localStorage, clipId, next);
  }

  function updateEntry(platform: PostingPlatform, patch: Partial<PostingPackageEntry>) {
    if (!pkg) return;
    persist({ ...pkg, [platform]: { ...pkg[platform], ...patch } });
  }

  async function generate() {
    if (loading) return;
    setLoading(true);
    const source = { title, hook, reason, hashtags, transcript };
    try {
      const result = await generatePostingPackage({
        apiKey: resolveUserApiKey("gemini"),
        source,
      });
      persist(result.package);
      setNotice(
        result.notice ??
          "Pacote gerado com a sua chave Gemini. Você pode editar cada campo antes de copiar.",
      );
    } catch {
      persist(buildLocalPostingPackage(source));
      setNotice(
        "Algo deu errado ao gerar o pacote. Montamos um pacote local a partir do título, do gancho e das hashtags do corte para você não ficar sem texto.",
      );
    } finally {
      setLoading(false);
    }
  }

  async function copyText(text: string, key: string) {
    try {
      if (!navigator.clipboard?.writeText) throw new Error("sem área de transferência");
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((current) => (current === key ? null : current)), 2000);
    } catch {
      setNotice("Não foi possível copiar automaticamente. Selecione o texto do campo e copie manualmente.");
    }
  }

  const spec = POSTING_PLATFORMS.find((item) => item.id === active) ?? POSTING_PLATFORMS[0];
  const entry = pkg?.[active];

  return (
    <div className="rounded-xl border border-border bg-card/60 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => setOpen((value) => !value)}>
          <Sparkles className="mr-1.5 h-3.5 w-3.5" />
          Pacote de postagem
        </Button>
        <PremiumSeal />
        {pkg ? (
          <span className="text-[11px] text-muted-foreground">salvo neste navegador</span>
        ) : null}
      </div>
      {open ? (
        <div className="mt-3 space-y-3">
          <p className="text-xs text-muted-foreground">
            Textos prontos para TikTok, Instagram Reels e YouTube Shorts a partir deste corte.
            Com a sua chave Gemini, o texto fica mais trabalhado; sem chave, montamos um pacote
            local a partir do título, do gancho e das hashtags do corte.
          </p>
          <Button type="button" size="sm" onClick={() => void generate()} disabled={loading}>
            {loading ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : null}
            {loading ? "Gerando…" : pkg ? "Gerar de novo" : "Gerar pacote"}
          </Button>
          {notice ? (
            <p className="rounded-md border border-border bg-background/60 px-2 py-1.5 text-xs text-muted-foreground">
              {notice}
            </p>
          ) : null}
          {pkg && entry ? (
            <div className="space-y-3">
              <div role="tablist" aria-label="Plataformas" className="flex flex-wrap gap-1.5">
                {POSTING_PLATFORMS.map((item) => (
                  <Button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={active === item.id}
                    variant={active === item.id ? "default" : "outline"}
                    size="sm"
                    onClick={() => setActive(item.id)}
                  >
                    {item.label}
                  </Button>
                ))}
              </div>
              <PostingField
                label={spec.titleLabel}
                value={entry.title}
                limit={spec.titleLimit}
                limitLabel="caracteres"
                rows={2}
                copied={copiedKey === `${active}-title`}
                onChange={(value) => updateEntry(active, { title: value })}
                onCopy={() => void copyText(entry.title, `${active}-title`)}
              />
              <PostingField
                label="Descrição curta"
                value={entry.description}
                limit={spec.descriptionLimit}
                limitLabel="caracteres"
                rows={3}
                copied={copiedKey === `${active}-description`}
                onChange={(value) => updateEntry(active, { description: value })}
                onCopy={() => void copyText(entry.description, `${active}-description`)}
              />
              <PostingField
                label="Hashtags"
                value={entry.hashtags.join(" ")}
                limit={spec.hashtagLimit}
                limitLabel="hashtags"
                rows={2}
                copied={copiedKey === `${active}-hashtags`}
                onChange={(value) =>
                  updateEntry(active, { hashtags: value.split(/[\s,]+/).filter(Boolean) })
                }
                onBlur={() =>
                  updateEntry(active, {
                    hashtags: normalizeHashtags(entry.hashtags, spec.hashtagLimit),
                  })
                }
                onCopy={() => void copyText(entry.hashtags.join(" "), `${active}-hashtags`)}
              />
              <PostingField
                label="Primeira linha do comentário fixado"
                value={entry.pinnedComment}
                limit={spec.pinnedCommentLimit}
                limitLabel="caracteres"
                rows={2}
                copied={copiedKey === `${active}-pinned`}
                onChange={(value) => updateEntry(active, { pinnedComment: value })}
                onCopy={() => void copyText(entry.pinnedComment, `${active}-pinned`)}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void copyText(formatPostingEntryForCopy(entry), `${active}-all`)}
              >
                {copiedKey === `${active}-all` ? (
                  <Check className="mr-1.5 h-3.5 w-3.5" />
                ) : (
                  <Copy className="mr-1.5 h-3.5 w-3.5" />
                )}
                {copiedKey === `${active}-all` ? "Copiado" : `Copiar tudo (${spec.label})`}
              </Button>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              Toque em “Gerar pacote” para ver os textos de cada plataforma.
            </p>
          )}
        </div>
      ) : null}
    </div>
  );
}
