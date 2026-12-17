export type VideoIdea = {
  title: string;
  hook: string;
  format: string;
};

const FALLBACK_TOPIC = "seu canal";

export function normalizeIdeaTopic(topic: string): string {
  const normalized = topic.trim().replace(/\s+/g, " ");
  return normalized.length > 0 ? normalized : FALLBACK_TOPIC;
}

export function generateVideoIdeas(topic: string): VideoIdea[] {
  const base = normalizeIdeaTopic(topic);
  return [
    {
      title: `3 erros em ${base} que estão travando o seu canal`,
      hook: "Comece mostrando o erro mais comum já nos primeiros 3 segundos.",
      format: "Lista rápida (30–45s)",
    },
    {
      title: `${base} para iniciantes: o guia em 1 minuto`,
      hook: "Prometa o resultado completo em um minuto e entregue passo a passo.",
      format: "Tutorial rápido (45–60s)",
    },
    {
      title: `Pare de fazer isso em ${base}`,
      hook: "Abra com um mito comum do nicho e quebre a expectativa logo no início.",
      format: "Mito x verdade (30s)",
    },
    {
      title: `O que ninguém te conta sobre ${base}`,
      hook: "Use um bastidor ou detalhe pouco conhecido como gancho principal.",
      format: "Curiosidade (30–45s)",
    },
    {
      title: `Antes e depois: evolução em ${base}`,
      hook: "Mostre o resultado final primeiro e depois conte como chegou lá.",
      format: "Antes e depois (45s)",
    },
    {
      title: `5 ideias de vídeos sobre ${base} para testar hoje`,
      hook: "Numere as ideias na tela para prender quem está rolando o feed.",
      format: "Lista numerada (60s)",
    },
    {
      title: `Perguntas e respostas: ${base} sem enrolação`,
      hook: "Pegue a pergunta mais buscada do nicho e responda direto ao ponto.",
      format: "Pergunta e resposta (30s)",
    },
    {
      title: `Desafio de 7 dias de ${base}: dia 1`,
      hook: "Convide o público a acompanhar a sequência e comentar o próximo passo.",
      format: "Série curta (45s)",
    },
  ];
}

export function buildYouTubeSearchUrl(query: string): string {
  const search = query.trim();
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(search)}`;
}
