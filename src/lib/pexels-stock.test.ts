import { describe, expect, it, vi } from "vitest";

import {
  buildPexelsSearchUrls,
  downloadStockMedia,
  parsePexelsPhotos,
  parsePexelsVideos,
  pexelsErrorMessage,
  pickPexelsPhotoUrls,
  pickPexelsVideoFile,
  searchPexelsStock,
  type StockMediaItem,
} from "./pexels-stock";

const photoPayload = {
  photos: [
    {
      id: 101,
      width: 6000,
      height: 4000,
      url: "https://www.pexels.com/photo/101/",
      photographer: "Ana Exemplo",
      alt: "Praia ao entardecer",
      src: {
        original: "https://images.pexels.com/original.jpg",
        large2x: "https://images.pexels.com/large2x.jpg",
        large: "https://images.pexels.com/large.jpg",
        medium: "https://images.pexels.com/medium.jpg",
        small: "https://images.pexels.com/small.jpg",
      },
    },
    { id: 102, src: {} },
  ],
};

const videoPayload = {
  videos: [
    {
      id: 202,
      width: 3840,
      height: 2160,
      duration: 14,
      url: "https://www.pexels.com/video/202/",
      image: "https://images.pexels.com/video-202.jpg",
      user: { name: "Bruno Exemplo" },
      video_files: [
        { link: "https://videos.pexels.com/uhd.mp4", width: 3840, height: 2160, file_type: "video/mp4" },
        { link: "https://videos.pexels.com/hd.mp4", width: 1920, height: 1080, file_type: "video/mp4" },
        { link: "https://videos.pexels.com/sd.mp4", width: 1280, height: 720, file_type: "video/mp4" },
        { link: "https://videos.pexels.com/estranho.avi", width: 1920, height: 1080, file_type: "video/x-msvideo" },
      ],
    },
  ],
};

describe("buildPexelsSearchUrls", () => {
  it("monta as buscas de fotos e vídeos em português", () => {
    expect(buildPexelsSearchUrls(" praia paradisíaca ")).toEqual({
      photos: "https://api.pexels.com/v1/search?query=praia+paradis%C3%ADaca&per_page=12&locale=pt-BR",
      videos:
        "https://api.pexels.com/v1/videos/search?query=praia+paradis%C3%ADaca&per_page=12&locale=pt-BR",
    });
  });
});

describe("escolha da melhor variante", () => {
  it("foto prefere large2x e miniatura média", () => {
    expect(pickPexelsPhotoUrls(photoPayload.photos[0]?.src)).toEqual({
      downloadUrl: "https://images.pexels.com/large2x.jpg",
      thumbnailUrl: "https://images.pexels.com/medium.jpg",
    });
    expect(pickPexelsPhotoUrls({ original: "https://images.pexels.com/o.jpg" })).toEqual({
      downloadUrl: "https://images.pexels.com/o.jpg",
      thumbnailUrl: "https://images.pexels.com/o.jpg",
    });
    expect(pickPexelsPhotoUrls({})).toBeNull();
  });

  it("vídeo prefere a menor variante Full HD aceita pelo B-roll", () => {
    expect(pickPexelsVideoFile(videoPayload.videos[0]?.video_files)?.link).toBe(
      "https://videos.pexels.com/hd.mp4",
    );
    expect(
      pickPexelsVideoFile([
        { link: "a.mp4", width: 640, height: 360, file_type: "video/mp4" },
        { link: "b.mp4", width: 1280, height: 720, file_type: "video/mp4" },
      ])?.link,
    ).toBe("b.mp4");
    expect(pickPexelsVideoFile([{ link: "x.avi", width: 10, height: 10, file_type: "video/avi" }])).toBeNull();
  });
});

describe("parsing dos resultados", () => {
  it("foto vira item do banco e item sem arquivo é descartado", () => {
    const items = parsePexelsPhotos(photoPayload);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      id: "photo-101",
      kind: "photo",
      title: "Praia ao entardecer",
      author: "Ana Exemplo",
      fileName: "pexels-foto-101.jpg",
      mimeType: "image/jpeg",
      durationSeconds: null,
    });
  });

  it("vídeo vira item do banco com duração e autor", () => {
    const items = parsePexelsVideos(videoPayload);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      id: "video-202",
      kind: "video",
      author: "Bruno Exemplo",
      downloadUrl: "https://videos.pexels.com/hd.mp4",
      fileName: "pexels-video-202.mp4",
      mimeType: "video/mp4",
      durationSeconds: 14,
    });
  });

  it("resposta inesperada devolve lista vazia, sem lançar", () => {
    expect(parsePexelsPhotos(null)).toEqual([]);
    expect(parsePexelsVideos({ videos: "não" })).toEqual([]);
  });
});

describe("pexelsErrorMessage", () => {
  it("mapeia erros para mensagens em português sem expor a chave", () => {
    expect(pexelsErrorMessage(401)).toContain("Chave da Pexels inválida");
    expect(pexelsErrorMessage(403)).toContain("Chave da Pexels inválida");
    expect(pexelsErrorMessage(429)).toContain("Limite de buscas");
    expect(pexelsErrorMessage(503)).toContain("indisponível");
    expect(pexelsErrorMessage(null)).toContain("Confira sua conexão");
  });
});

function jsonResponse(payload: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(),
    json: async () => payload,
    blob: async () => new Blob([], { type: "application/json" }),
  } as Response;
}

describe("searchPexelsStock (provedor mockado)", () => {
  it("busca fotos e vídeos com a chave só no cabeçalho para a Pexels", async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => { void init; return
      jsonResponse(String(url).includes("/videos/") ? videoPayload : photoPayload); });
    const items = await searchPexelsStock("praia", "chave-secreta-123", fetchImpl as typeof fetch);
    expect(items.map((item) => item.kind)).toEqual(["video", "photo"]);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    for (const [url, init] of fetchImpl.mock.calls) {
      expect(String(url)).toContain("https://api.pexels.com/v1/");
      expect(String(url)).not.toContain("chave-secreta-123");
      expect(init).toEqual({ headers: { Authorization: "chave-secreta-123" } });
    }
  });

  it("se um lado falhar, mostra o outro; se os dois falharem, erro em português", async () => {
    const partial = vi.fn(async (url: string | URL | Request) =>
      String(url).includes("/videos/") ? jsonResponse({}, 429) : jsonResponse(photoPayload),
    );
    await expect(searchPexelsStock("praia", "chave", partial as typeof fetch)).resolves.toHaveLength(1);
    const invalid = vi.fn(async () => jsonResponse({}, 401));
    await expect(searchPexelsStock("praia", "chave", invalid as typeof fetch)).rejects.toThrow(
      "Chave da Pexels inválida",
    );
    const offline = vi.fn(async () => {
      throw new Error("network");
    });
    await expect(searchPexelsStock("praia", "chave", offline as typeof fetch)).rejects.toThrow(
      "Confira sua conexão",
    );
  });

  it("sem chave ou sem termo, não chama a Pexels", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(photoPayload));
    await expect(searchPexelsStock("  ", "chave", fetchImpl as typeof fetch)).resolves.toEqual([]);
    await expect(searchPexelsStock("praia", "  ", fetchImpl as typeof fetch)).rejects.toThrow(
      "Cadastre sua chave da Pexels",
    );
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe("downloadStockMedia (provedor mockado)", () => {
  const item = parsePexelsPhotos(photoPayload)[0] as StockMediaItem;

  it("baixa para Blob sem enviar a chave", async () => {
    const fetchImpl = vi.fn(async () =>
      ({
        ok: true,
        status: 200,
        headers: new Headers({ "content-length": "3" }),
        blob: async () => new Blob(["jpg"], { type: "image/jpeg" }),
      }) as Response,
    );
    const file = await downloadStockMedia(item, fetchImpl as typeof fetch);
    expect(file.name).toBe("pexels-foto-101.jpg");
    expect(file.type).toBe("image/jpeg");
    expect(file.size).toBe(3);
    expect(fetchImpl).toHaveBeenCalledWith(item.downloadUrl);
  });

  it("recusa arquivo maior que o limite do B-roll com mensagem em português", async () => {
    const fetchImpl = vi.fn(async () =>
      ({
        ok: true,
        status: 200,
        headers: new Headers({ "content-length": String(101 * 1024 * 1024) }),
        blob: async () => new Blob([], { type: "image/jpeg" }),
      }) as Response,
    );
    await expect(downloadStockMedia(item, fetchImpl as typeof fetch)).rejects.toThrow(
      "grande demais para B-roll",
    );
  });
});
