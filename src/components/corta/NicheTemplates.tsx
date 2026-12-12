import { useEffect, useState } from "react";
import { Check, ChevronDown, LayoutTemplate, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { Clip, TimedWord } from "@/lib/clips";
import {
  applyNicheTemplateToClip,
  CUSTOM_NICHE_TEMPLATES_STORAGE_KEY,
  describeNicheTemplate,
  NICHE_TEMPLATES,
  nicheTemplateFromClip,
  parseCustomNicheTemplates,
  removeCustomNicheTemplate,
  serializeCustomNicheTemplates,
  upsertCustomNicheTemplate,
  type NicheTemplate,
} from "@/lib/niche-templates";

/**
 * Passo 33 — modelos prontos por nicho (Premium, sem bloquear o uso).
 *
 * Galeria no editor com Podcast, Loja/Vendas, Igreja, Humor, Educação e
 * Notícias: cada cartão explica em português simples o que o modelo faz
 * (preset de legenda, modo de vídeo, gancho, trecho gancho e remoção de
 * silêncio — só o que o editor já tem). Aplicar pede confirmação inline
 * resumindo o que muda, neste corte ou em todos, sem apagar título, texto
 * do gancho nem tempos. "Salvar meu modelo" guarda as configurações
 * atuais do corte no navegador, para reutilizar em outros projetos.
 */
function PremiumSeal() {
  return (
    <span className="rounded-full border border-amber-400/40 bg-amber-400/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-300">
      Premium
    </span>
  );
}

function loadCustomTemplates(): NicheTemplate[] {
  try {
    return parseCustomNicheTemplates(
      window.localStorage.getItem(CUSTOM_NICHE_TEMPLATES_STORAGE_KEY),
    );
  } catch {
    return [];
  }
}

function storeCustomTemplates(templates: NicheTemplate[]) {
  try {
    window.localStorage.setItem(
      CUSTOM_NICHE_TEMPLATES_STORAGE_KEY,
      serializeCustomNicheTemplates(templates),
    );
  } catch {
    // Sem armazenamento disponível, o modelo vale só nesta sessão.
  }
}

export function NicheTemplates({
  clip,
  words,
  clipCount,
  onChange,
  onApplyToAll,
}: {
  clip: Clip;
  words: TimedWord[];
  clipCount: number;
  onChange: (clip: Clip) => void;
  onApplyToAll?: ((template: NicheTemplate) => void) | undefined;
}) {
  const [open, setOpen] = useState(false);
  const [customTemplates, setCustomTemplates] = useState<NicheTemplate[]>([]);
  const [pending, setPending] = useState<NicheTemplate | null>(null);
  const [applyToAll, setApplyToAll] = useState(false);
  const [appliedId, setAppliedId] = useState<string | null>(null);
  // Seleção visual imediata ao clicar no modelo; persiste com o editor aberto neste corte.
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [customName, setCustomName] = useState("");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedName, setSavedName] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<NicheTemplate | null>(
    null,
  );

  useEffect(() => {
    setCustomTemplates(loadCustomTemplates());
  }, []);

  useEffect(() => {
    setPending(null);
    setApplyToAll(false);
    setAppliedId(null);
    setPendingDelete(null);
    setSelectedId(null);
  }, [clip.id]);

  const confirmApply = () => {
    if (!pending) return;
    if (applyToAll && clipCount > 1 && onApplyToAll) {
      onApplyToAll(pending);
    } else {
      onChange(applyNicheTemplateToClip(clip, pending, words));
    }
    setAppliedId(pending.id);
    setSelectedId(pending.id);
    setPending(null);
    setApplyToAll(false);
  };

  const saveCustom = () => {
    const id = `custom-${Date.now().toString(36)}-${Math.random()
      .toString(36)
      .slice(2, 8)}`;
    const template = nicheTemplateFromClip(clip, customName, id);
    if (!template) {
      setSaveError("Dê um nome ao seu modelo antes de salvar.");
      setSavedName(null);
      return;
    }
    const next = upsertCustomNicheTemplate(customTemplates, template);
    setCustomTemplates(next);
    storeCustomTemplates(next);
    setCustomName("");
    setSaveError(null);
    setSavedName(template.name);
  };

  const confirmDelete = () => {
    if (!pendingDelete) return;
    const next = removeCustomNicheTemplate(customTemplates, pendingDelete.id);
    setCustomTemplates(next);
    storeCustomTemplates(next);
    setPendingDelete(null);
  };

  const selectedTemplate = [...NICHE_TEMPLATES, ...customTemplates].find((template) => template.id === selectedId);

  const renderCard = (template: NicheTemplate) => (
    <div
      key={template.id}
      onClick={() => setSelectedId(template.id)}
      className={selectedId === template.id ? "flex cursor-pointer flex-col gap-2 rounded-xl border-2 border-transparent bg-gradient-to-br from-primary/30 via-card/80 to-fuchsia-500/25 p-3 shadow-lg ring-2 ring-primary transition" : "flex cursor-pointer flex-col gap-2 rounded-xl border border-border/60 bg-card/60 p-3 transition hover:border-primary/50"}
    >
      <div className="flex items-center gap-2">
        <p className="text-sm font-semibold">{template.name}</p>
        <PremiumSeal />
        {selectedId === template.id ? (<span className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-primary to-fuchsia-500 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white"><Check className="h-3 w-3" />Selecionado</span>) : null}
        {template.custom ? (
          <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
            Meu modelo
          </span>
        ) : null}
      </div>
      <p className="flex-1 text-xs leading-relaxed text-muted-foreground">
        {template.description}
      </p>
      <ul className="space-y-0.5 text-[11px] text-muted-foreground">
        {describeNicheTemplate(template).map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          size="sm"
          className="flex-1"
          aria-pressed={selectedId === template.id}
          onClick={() => {
            setSelectedId(template.id);
            setPending(template);
            setApplyToAll(false);
            setAppliedId(null);
            setPendingDelete(null);
          }}
        >
          {appliedId === template.id ? (
            <>
              <Check className="mr-1.5 h-3.5 w-3.5" /> Aplicado
            </>
          ) : (
            "Aplicar modelo"
          )}
        </Button>
        {template.custom ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            aria-label={`Excluir o modelo ${template.name}`}
            onClick={(event) => {
            event.stopPropagation();
            if (selectedId === template.id) setSelectedId(null);
            setPendingDelete(template);
              setPending(null);
            }}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        ) : null}
      </div>
    </div>
  );

  return (
    <div className="rounded-2xl border border-border/60 bg-card/40">
      <button
        type="button"
        className="flex w-full items-center gap-2 px-4 py-3 text-left"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <LayoutTemplate className="h-4 w-4 text-primary" />
        <span className="text-sm font-semibold">Modelos prontos por nicho</span>
        {selectedTemplate ? (<span className="inline-flex max-w-full items-center gap-1 truncate rounded-full bg-gradient-to-r from-primary to-fuchsia-500 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white"><Check className="h-3 w-3 shrink-0" />Selecionado: {selectedTemplate.name}</span>) : null}
        <PremiumSeal />
        <ChevronDown
          className={`ml-auto h-4 w-4 text-muted-foreground transition-transform ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>
      {open ? (
        <div className="space-y-4 px-4 pb-4">
          <p className="text-xs leading-relaxed text-muted-foreground">
            Um clique ajusta legenda, vídeo, gancho e silêncio do jeito que
            cada tipo de conteúdo pede. O título, o texto do gancho e os
            tempos de cada corte ficam como estão.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            {NICHE_TEMPLATES.map(renderCard)}
          </div>
          {customTemplates.length > 0 ? (
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Meus modelos salvos
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                {customTemplates.map(renderCard)}
              </div>
            </div>
          ) : null}
          {pending ? (
            <div className="space-y-3 rounded-xl border border-primary/40 bg-primary/5 p-3">
              <p className="text-sm font-semibold">
                Aplicar o modelo {pending.name}?
              </p>
              <ul className="space-y-0.5 text-xs text-muted-foreground">
                {describeNicheTemplate(pending).map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
              <p className="text-xs text-muted-foreground">
                Título, texto do gancho e tempos de cada corte não mudam.
              </p>
              {clipCount > 1 && onApplyToAll ? (
                <label className="flex cursor-pointer items-center gap-2 text-xs font-medium">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-primary"
                    checked={applyToAll}
                    onChange={(event) => setApplyToAll(event.target.checked)}
                  />
                  Aplicar em todos os {clipCount} cortes
                </label>
              ) : null}
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" onClick={confirmApply}>
                  {applyToAll && clipCount > 1
                    ? "Confirmar e aplicar em todos"
                    : "Confirmar e aplicar neste corte"}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => { setPending(null); setSelectedId(null); }}
                >
                  Cancelar
                </Button>
              </div>
            </div>
          ) : null}
          {pendingDelete ? (
            <div className="space-y-3 rounded-xl border border-destructive/40 bg-destructive/5 p-3">
              <p className="text-sm font-semibold">
                Excluir o modelo {pendingDelete.name}?
              </p>
              <p className="text-xs text-muted-foreground">
                Ele sai dos modelos salvos neste navegador. Os cortes já
                ajustados com ele não mudam.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" onClick={confirmDelete}>
                  Confirmar exclusão
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setPendingDelete(null)}
                >
                  Cancelar
                </Button>
              </div>
            </div>
          ) : null}
          <div className="space-y-2 rounded-xl border border-border/60 bg-card/60 p-3">
            <p className="text-sm font-semibold">Salvar meu modelo</p>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Guarda a legenda, o modo de vídeo, o gancho, o trecho gancho e
              a remoção de silêncio deste corte, para usar em outros projetos
              neste navegador.
            </p>
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={customName}
                maxLength={60}
                placeholder="Nome do meu modelo"
                aria-label="Nome do meu modelo"
                className="min-w-0 flex-1 rounded-md border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
                onChange={(event) => {
                  setCustomName(event.target.value);
                  setSaveError(null);
                  setSavedName(null);
                }}
              />
              <Button type="button" size="sm" onClick={saveCustom}>
                Salvar meu modelo
              </Button>
            </div>
            {saveError ? (
              <p className="text-xs font-medium text-destructive">{saveError}</p>
            ) : null}
            {savedName ? (
              <p className="flex items-center gap-1.5 text-xs font-medium text-emerald-400">
                <Check className="h-3.5 w-3.5" /> Modelo {savedName} salvo.
              </p>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
