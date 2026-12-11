import { describe, expect, it } from "vitest";
import { buildYouTubeSearchUrl, generateVideoIdeas, normalizeIdeaTopic } from "./ideas";

describe("normalizeIdeaTopic", () => {
  it("remove espaços extras das pontas e do meio", () => {
    expect(normalizeIdeaTopic("  futebol   society  ")).toBe("futebol society");
  });

  it("usa tema genérico quando está vazio", () => {
    expect(normalizeIdeaTopic("")).toBe("seu canal");
    expect(normalizeIdeaTopic("   ")).toBe("seu canal");
  });
});

describe("generateVideoIdeas", () => {
  it("gera oito ideias usando o tema informado", () => {
    const ideas = generateVideoIdeas("culinária rápida");
    expect(ideas).toHaveLength(8);
    for (const idea of ideas) {
      expect(idea.title).toContain("culinária rápida");
      expect(idea.hook.length).toBeGreaterThan(0);
      expect(idea.format.length).toBeGreaterThan(0);
    }
  });

  it("gera ideias genéricas sem tema", () => {
    const ideas = generateVideoIdeas("");
    expect(ideas[0]?.title).toContain("seu canal");
  });

  it("é determinística para o mesmo tema", () => {
    expect(generateVideoIdeas("games")).toEqual(generateVideoIdeas("games"));
  });
});

describe("buildYouTubeSearchUrl", () => {
  it("monta a URL de busca codificada", () => {
    expect(buildYouTubeSearchUrl("cortes de futebol")).toBe(
      "https://www.youtube.com/results?search_query=cortes%20de%20futebol",
    );
  });

  it("remove espaços das pontas antes de montar a URL", () => {
    expect(buildYouTubeSearchUrl("  música  ")).toBe(
      "https://www.youtube.com/results?search_query=m%C3%BAsica",
    );
  });
});
