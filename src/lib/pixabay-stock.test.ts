import { describe, expect, it, vi } from "vitest";
import {
  downloadStockMedia,
  mapPixabayPhotoHit,
  mapPixabayVideoHit,
  pickPixabayVideoFile,
  searchPixabayStock,
  stockFileName,
  type PixabayPhotoHit,
  type PixabayVideoHit,
  type StockMediaItem,
} from "./pixabay-stock";

const photoHit: PixabayPhotoHit = {
  id: 101,
  pageURL: "https://pixabay.com/photos/praia-101/",
  tags: "praia, mar, areia",
  previewURL: "https://cdn.pixabay.com/photo/preview.jpg",
  webformatURL: "https://cdn.pixabay.com/photo/webformat.jpg",
  webformatWidth: 640,
  webformatHeight: 360,
  largeImageURL: "https://cdn.pixabay.com/photo/large.jpg",
  imageWidth: 6000,
  imageHeight: 3375,
  user: "maria-fotos",
};

const videoHit: PixabayVideoHit = {
  id: 202,
  pageURL: "https://pixabay.com/videos/praia-202/",
  tags: "praia, ondas",
  duration: 24,
  picture_id: "123456",
  user: "joao-videos",
  videos: {
    large: {
      url: "https://cdn.pixabay.com/video/large.mp4",
      width: 3840,
      height: 2160,
    },
    medium: {
      url: "https://cdn.pixabay.com/video/medium.mp4",
      width: 1920,
      height: 1080,
    },
    small: {
      url: "https://cdn.pixabay.com/video/small.mp4",
      width: 1280,
      height: 720,
    },
  },
};

describe("mapPixabayPhotoHit (Passo 44)", () => {
  it("mapeia hit de foto para o formato interno de B-roll", () => {
    expect(mapPixabayPhotoHit(photoHit)).toEqual({
      id: "pixabay-photo-101",
      kind: "photo",
      title: "praia, mar, areia",
      thumbUrl: "https://cdn.pixabay.com/photo/webformat.jpg",
      downloadUrl: "https://cdn.pixabay.com/photo/large.jpg",
      pageUrl: "https://pixabay.com/photos/praia-101/",
      author: "maria-fotos",
      width: 6000,
      height: 3375,
      durationSeconds: null,
    });
  });

  it("sem largeImageURL baixa a webformat; sem nenhuma URL descarta", () => {
    expect(
      mapPixabayPhotoHit({ ...photoHit, largeImageURL: "" })
        ?.downloadUrl,
    ).toBe("https://cdn.pixabay.com/photo/webformat.jpg");
    expect(
      mapPixabayPhotoHit({
        id: 1,
        previewURL: "https://cdn.pixabay.com/photo/preview.jpg",
      }),
    ).toBeNull();
  });
});

describe("vídeo Pixabay (Passo 44)", () => {
  it("prefere large até 1080p e cai para medium quando large é 4K", () => {
    expect(pickPixabayVideoFile(videoHit)?.url).toBe(
      "https://cdn.pixabay.com/video/medium.mp4",
    );
    expect(
      pickPixabayVideoFile({
        ...videoHit,
        videos: {
          large: {
            url: "https://cdn.pixabay.com/video/large.mp4",
            width: 1920,
            height: 1080,
          },
          medium: { url: "https://cdn.pixabay.com/video/medium.mp4", width: 1920, height: 1080 },
        },
      })?.url,
    ).toBe("https://cdn.pixabay.com/video/large.mp4");
  });

  it("mapeia hit de vídeo com miniatura, autor, duração e dimensões", () => {
    expect(mapPixabayVideoHit(videoHit)).toEqual({
      id: "pixabay-video-202",
      kind: "video",
      title: "praia, ondas",
      thumbUrl: "https://i.vimeocdn.com/video/123456_295x166.jpg",
      downloadUrl: "https://cdn.pixabay.com/video/medium.mp4",
      pageUrl: "https://pixabay.com/videos/praia-202/",
      author: "joao-videos",
      width: 1920,
      height: 1080,
      durationSeconds: 24,
    });
    expect(mapPixabayVideoHit({ id: 2, videos: {} })).toBeNull();
  });
});

describe("searchPixabayStock (Passo 44)", () => {
  it("busca fotos e vídeos na Pixabay com a chave e vídeos primeiro", async () => {
    const urls: string[] = [];
    const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      urls.push(url);
      const hits = url.includes("/api/videos/") ? [videoHit] : [photoHit];
      return new Response(JSON.stringify({ totalHits: 1, hits }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as unknown as typeof fetch;

    const items = await searchPixabayStock({
      apiKey: "chave-teste",
      query: "praia",
      perPage: 12,
      fetchImpl,
    });

    expect(items.map((item) => item.id)).toEqual([
      "pixabay-video-202",
      "pixabay-photo-101",
    ]);
    expect(urls).toHaveLength(2);
    expect(urls[0]).toContain("https://pixabay.com/api/?");
    expect(urls[0]).toContain("key=chave-teste");
    expect(urls[0]).toContain("q=praia");
    expect(urls[0]).toContain("image_type=photo");
    expect(urls[0]).toContain("per_page=12");
    expect(urls[1]).toContain("https://pixabay.com/api/videos/?");
    expect(urls[1]).toContain("key=chave-teste");
  });

  it("erros em português: chave inválida, limite e rede", async () => {
    const fetchStatus = (status: number) =>
      vi.fn(async () => new Response("", { status })) as unknown as typeof fetch;
    await expect(
      searchPixabayStock({
        apiKey: "errada",
        query: "praia",
        fetchImpl: fetchStatus(400),
      }),
    ).rejects.toThrow("Chave da Pixabay inválida");
    await expect(
      searchPixabayStock({
        apiKey: "chave-teste",
        query: "praia",
        fetchImpl: fetchStatus(429),
      }),
    ).rejects.toThrow("100 buscas por minuto");
    const fetchOffline = vi.fn(async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch;
    await expect(
      searchPixabayStock({
        apiKey: "chave-teste",
        query: "praia",
        fetchImpl: fetchOffline,
      }),
    ).rejects.toThrow("Não foi possível falar com a Pixabay");
  });

  it("sem chave ou sem termo não chama a API", async () => {
    const fetchImpl = vi.fn() as unknown as typeof fetch;
    await expect(
      searchPixabayStock({ apiKey: "", query: "praia", fetchImpl }),
    ).rejects.toThrow("Cadastre sua chave da Pixabay");
    await expect(
      searchPixabayStock({ apiKey: "chave-teste", query: "  ", fetchImpl }),
    ).rejects.toThrow("Digite o que você procura");
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe("downloadStockMedia (Passo 44)", () => {
  const item: StockMediaItem = {
    id: "pixabay-photo-101",
    kind: "photo",
    title: "praia",
    thumbUrl: "https://cdn.pixabay.com/photo/webformat.jpg",
    downloadUrl: "https://cdn.pixabay.com/photo/large.jpg",
    pageUrl: "https://pixabay.com/photos/praia-101/",
    author: "maria-fotos",
    width: 6000,
    height: 3375,
    durationSeconds: null,
  };

  it("baixa para File local com nome do item", async () => {
    expect(stockFileName(item)).toBe("pixabay-photo-101.jpg");
    const fetchImpl = vi.fn(
      async () =>
        new Response(new Blob(["imagem"]), { headers: { "Content-Type": "image/jpeg" },
          status: 200,
        }),
    ) as unknown as typeof fetch;
    const file = await downloadStockMedia(item, fetchImpl);
    expect(file.name).toBe("pixabay-photo-101.jpg");
    expect(file.type).toBe("image/jpeg");
    expect(file.size).toBeGreaterThan(0);
  });

  it("erro de download vira mensagem em português", async () => {
    const fetchImpl = vi.fn(
      async () => new Response("", { status: 404 }),
    ) as unknown as typeof fetch;
    await expect(downloadStockMedia(item, fetchImpl)).rejects.toThrow(
      "Não foi possível baixar esse item do banco (erro 404)",
    );
  });
});
