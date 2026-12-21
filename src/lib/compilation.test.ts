import { describe, expect, it } from "vitest";
import {
  applyTransitionToAll,
  buildTimeline,
  captionAt,
  clipsToSegments,
  createCompilationProject,
  deserializeCompilation,
  fitRect,
  formatCompilationDuration,
  formatDimensions,
  moveSegment,
  normalizationGain,
  removeSegment,
  reorderSegment,
  rmsFromSamples,
  selectSegmentsForTarget,
  serializeCompilation,
  suggestSegmentOrder,
  totalDuration,
  transitionFrame,
  validateCompilation,
  validateCompilationUpload,
  type CompilationSegment,
} from "./compilation";
import type { Clip } from "./clips";

function seg(partial: Partial<CompilationSegment>): CompilationSegment {
  return {
    id: partial.id ?? "s1",
    sourceId: "fonte-1",
    title: "Trecho",
    start: 0,
    end: 30,
    score: null,
    transition: "fade",
    gain: 1,
    captions: [],
    ...partial,
  };
}

describe("montagem da sequência", () => {
  const clips = [
    seg({ id: "a", start: 0, end: 40, score: 70 }),
    seg({ id: "b", start: 100, end: 140, score: 95 }),
    seg({ id: "c", start: 200, end: 230, score: 90 }),
    seg({ id: "d", start: 300, end: 360, score: 60 }),
  ];

  it("escolhe os mais fortes até caber no alvo, em ordem de nota", () => {
    const selected = selectSegmentsForTarget(clips, 75, "score", 0);
    expect(selected.map((s) => s.id)).toEqual(["b", "c"]);
  });

  it("devolve em ordem original quando pedido", () => {
    const selected = selectSegmentsForTarget(clips, 75, "original", 0);
    expect(selected.map((s) => s.id)).toEqual(["b", "c"]);
    const all = selectSegmentsForTarget(clips, null, "original", 0);
    expect(all.map((s) => s.id)).toEqual(["a", "b", "c", "d"]);
  });

  it("alvo livre inclui todos ordenados por nota", () => {
    const selected = selectSegmentsForTarget(clips, null, "score", 0);
    expect(selected.map((s) => s.id)).toEqual(["b", "c", "a", "d"]);
  });

  it("nunca fica vazio quando nenhum trecho cabe inteiro", () => {
    const selected = selectSegmentsForTarget(clips, 10, "score", 0);
    expect(selected.map((s) => s.id)).toEqual(["b"]);
  });

  it("linha do tempo desconta a sobreposição das transições", () => {
    const timeline = buildTimeline(clips.slice(0, 3), 0.5);
    expect(timeline[1]?.startAt).toBeCloseTo(39.5);
    expect(totalDuration(clips.slice(0, 3), 0.5)).toBeCloseTo(109);
    expect(totalDuration(applyTransitionToAll(clips.slice(0, 3), "cut"), 0.5)).toBe(110);
  });
});

describe("ordem de cortes prontos", () => {
  it("sem nota, mantém a ordem de envio sem inventar nota", () => {
    const input = [seg({ id: "x" }), seg({ id: "y" })];
    const suggestion = suggestSegmentOrder(input);
    expect(suggestion.basis).toBe("upload");
    expect(suggestion.segments.map((s) => s.id)).toEqual(["x", "y"]);
  });

  it("com nota, sugere os mais fortes primeiro", () => {
    const input = [seg({ id: "x", score: 50 }), seg({ id: "y", score: 99 })];
    const suggestion = suggestSegmentOrder(input);
    expect(suggestion.basis).toBe("score");
    expect(suggestion.segments.map((s) => s.id)).toEqual(["y", "x"]);
  });

  it("mover, reordenar e remover trechos", () => {
    const input = [seg({ id: "a" }), seg({ id: "b" }), seg({ id: "c" })];
    expect(moveSegment(input, "c", -1).map((s) => s.id)).toEqual(["a", "c", "b"]);
    expect(moveSegment(input, "a", -1)).toBe(input);
    expect(reorderSegment(input, 0, 2).map((s) => s.id)).toEqual(["b", "c", "a"]);
    expect(removeSegment(input, "b").map((s) => s.id)).toEqual(["a", "c"]);
  });
});

describe("transições e formato", () => {
  it("fade dissolve o trecho que entra", () => {
    expect(transitionFrame("fade", 0, 1080).incoming.alpha).toBe(0);
    expect(transitionFrame("fade", 1, 1080).incoming.alpha).toBe(1);
    expect(transitionFrame("fade", 0.5, 1080).incoming.alpha).toBeCloseTo(0.5);
  });

  it("zoom de impacto começa ampliado e assenta", () => {
    expect(transitionFrame("zoom", 0, 1080).incoming.scale).toBeCloseTo(1.35);
    expect(transitionFrame("zoom", 1, 1080).incoming.scale).toBeCloseTo(1);
  });

  it("deslize empurra os trechos na largura do quadro", () => {
    const frame = transitionFrame("slide", 0.5, 1000);
    expect(frame.outgoing.offsetX).toBeCloseTo(-500);
    expect(frame.incoming.offsetX).toBeCloseTo(500);
  });

  it("corte seco troca de uma vez", () => {
    const frame = transitionFrame("cut", 0, 1080);
    expect(frame.incoming.alpha).toBe(1);
    expect(frame.outgoing.alpha).toBe(0);
  });

  it("dimensões dos formatos de saída", () => {
    expect(formatDimensions("9:16")).toEqual({ width: 1080, height: 1920 });
    expect(formatDimensions("16:9")).toEqual({ width: 1920, height: 1080 });
    expect(formatDimensions("1:1")).toEqual({ width: 1080, height: 1080 });
    expect(formatDimensions("9:16", 720)).toEqual({ width: 720, height: 1280 });
  });

  it("encaixe contain centraliza sem cortar; cover preenche", () => {
    const contain = fitRect(1920, 1080, 1080, 1920, "contain");
    expect(contain.width).toBe(1080);
    expect(contain.y).toBeGreaterThan(0);
    const cover = fitRect(1920, 1080, 1080, 1920, "cover");
    expect(cover.height).toBe(1920);
    expect(cover.x).toBeLessThan(0);
  });
});

describe("volume", () => {
  it("RMS de amostras", () => {
    expect(rmsFromSamples([0, 0, 0])).toBe(0);
    expect(rmsFromSamples([1, -1])).toBe(1);
    expect(rmsFromSamples([])).toBe(0);
  });

  it("ganho iguala trechos baixos e altos com limites", () => {
    expect(normalizationGain(0.09)).toBeCloseTo(2);
    expect(normalizationGain(0.36)).toBeCloseTo(0.5);
    expect(normalizationGain(0.001)).toBe(1);
    expect(normalizationGain(0.01)).toBe(4);
    expect(normalizationGain(2)).toBe(0.25);
  });
});

describe("modelo, validação e persistência", () => {
  it("converte cortes da IA com legendas relativas ao trecho", () => {
    const clip = {
      id: "c1",
      title: "Piada",
      hook: "Olha isso",
      start: 60,
      end: 90,
      score: 88,
      captions: [{ start: 62, end: 65, text: "oi" }],
    } as Clip;
    const [segment] = clipsToSegments([clip], "fonte-1", "zoom");
    expect(segment?.score).toBe(88);
    expect(segment?.captions).toEqual([{ start: 2, end: 5, text: "oi" }]);
  });

  it("serializa e relê o compilado", () => {
    const project = createCompilationProject({
      name: "Especial",
      segments: [seg({ id: "a", score: 90 })],
      sources: [{ id: "fonte-1", name: "show.mp4", size: 10, type: "video/mp4", duration: 600 }],
    });
    const restored = deserializeCompilation(serializeCompilation(project));
    expect(restored.ok).toBe(true);
    expect(restored.project?.segments[0]?.score).toBe(90);
  });

  it("recusa compilado sem trecho ou com fonte faltando", () => {
    expect(validateCompilation({ segments: [], sources: [] }).ok).toBe(false);
    expect(validateCompilation({ segments: [seg({})], sources: [] }).ok).toBe(false);
    expect(deserializeCompilation("{quebrado").ok).toBe(false);
  });

  it("valida limites atuais por arquivo em português", () => {
    expect(
      validateCompilationUpload({ name: "a.mp4", size: 10, type: "video/mp4", duration: 45 }),
    ).toBeNull();
    expect(
      validateCompilationUpload({ name: "a.mp4", size: 700 * 1024 * 1024, type: "video/mp4" }),
    ).toContain("600 MB");
    expect(validateCompilationUpload({ name: "a.txt", size: 10, type: "text/plain" })).toContain(
      "não é um arquivo de vídeo",
    );
  });

  it("legenda no instante do trecho e duração formatada", () => {
    const segment = seg({ captions: [{ start: 2, end: 4, text: "oi" }] });
    expect(captionAt(segment, 3)?.text).toBe("oi");
    expect(captionAt(segment, 9)).toBeNull();
    expect(formatCompilationDuration(605)).toBe("10:05");
    expect(formatCompilationDuration(3725)).toBe("1:02:05");
  });
});
