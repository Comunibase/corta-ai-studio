/* Corta AI Studio — service worker mínimo (Passo 51).
 *
 * Regras de segurança (não afrouxar):
 * - Cache SOMENTE do casco estático: página offline, manifest e ícones
 *   pré-cacheados + assets estáticos same-origin (JS/CSS/fontes/imagens)
 *   já servidos com sucesso.
 * - NUNCA cachear: respostas de API, rotas de servidor, chaves, vídeos,
 *   requisições não-GET, cross-origin ou com Authorization.
 * - Navegação é network-first: o site novo sempre vence; o cache só entra
 *   quando a rede falha (fallback para a página offline em português).
 * - Cache versionado: ao subir CACHE_VERSION, a ativação apaga os caches
 *   antigos, para um service worker velho não travar atualização do site.
 */

const CACHE_VERSION = "v1";
const CACHE_NAME = "corta-ai-shell-" + CACHE_VERSION;
const OFFLINE_URL = "/offline.html";
const PRECACHE_URLS = [
  OFFLINE_URL,
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-maskable-192.png",
  "/icons/icon-maskable-512.png",
  "/icons/apple-touch-icon.png",
];

// Extensões de asset estático que podem entrar no cache do casco.
const STATIC_ASSET_PATTERN = /\.(?:js|mjs|css|woff2?|ttf|otf|png|jpe?g|webp|avif|svg|ico)$/i;
// Caminhos que jamais podem ser cacheados (API/servidor/dados).
const NEVER_CACHE_PATTERN = /^\/(?:api|_server|server|auth)(?:\/|$)/;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(names.filter((name) => name !== CACHE_NAME).map((name) => caches.delete(name))),
      )
      .then(() => self.clients.claim()),
  );
});

function isCacheableStaticAsset(request, url) {
  if (request.method !== "GET") return false;
  if (url.origin !== self.location.origin) return false;
  if (NEVER_CACHE_PATTERN.test(url.pathname)) return false;
  if (request.headers.has("authorization")) return false;
  // Vídeo/áudio nunca entra no cache (arquivos grandes e conteúdo do usuário).
  if (request.destination === "video" || request.destination === "audio") return false;
  return STATIC_ASSET_PATTERN.test(url.pathname);
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Navegação: network-first, sem guardar o HTML do app em cache.
  // Assim, uma publicação nova aparece na hora e ninguém fica preso
  // numa versão velha; offline, cai na página simples em português.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(async () => {
        const cache = await caches.open(CACHE_NAME);
        const offline = await cache.match(OFFLINE_URL);
        return offline || Response.error();
      }),
    );
    return;
  }

  // Todo o resto que não é asset estático same-origin passa direto
  // para a rede, sem tocar no cache (API, vídeos, chaves, uploads...).
  if (!isCacheableStaticAsset(request, url)) return;

  // Assets estáticos: cache-first com atualização em segundo plano.
  // Os arquivos do build têm hash no nome, então cache velho não
  // serve código velho: HTML novo pede nomes novos.
  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const cached = await cache.match(request);
      const network = fetch(request)
        .then((response) => {
          if (response.ok && response.type === "basic") {
            cache.put(request, response.clone());
          }
          return response;
        })
        .catch(() => cached);
      return cached || network;
    }),
  );
});
