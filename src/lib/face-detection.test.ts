import { describe, expect, it } from "vitest";

import { detectFaces, disposeFaceDetector, imageDataToYuNetTensor } from "./face-detection";

// Estes testes NÃO carregam o ORT nem rodam inferência real: `loadFaceDetector`
// nunca é chamado aqui, e `face-detection.ts` não tem import estático de
// `onnxruntime-web` — importar o módulo no jsdom não carrega WASM.
// O que é testado: a conversão pura de pixels e a validação de entrada,
// que são o que pode ser verificado sem modelo e sem navegador.
//
// O jsdom não implementa `ImageData` (API de canvas), por isso os quadros
// de teste são montados como objetos simples com o mesmo formato (`width`,
// `height`, `data: Uint8ClampedArray`) — `validateImageData` aceita esse
// formato, e o construtor real não é necessário aqui.
function makeImageData(pixels: number[], width: number, height: number): ImageData {
  return { width, height, data: new Uint8ClampedArray(pixels) } as ImageData;
}

describe("imageDataToYuNetTensor", () => {
  it("converts RGBA pixels to RGB float32 NCHW without dividing by 255", () => {
    // Quadro 2x1: pixel vermelho e pixel verde.
    const imageData = makeImageData([255, 0, 0, 255, 0, 255, 0, 255], 2, 1);
    const tensor = imageDataToYuNetTensor(imageData);
    expect(tensor.width).toBe(2);
    expect(tensor.height).toBe(1);
    expect(tensor.data).toBeInstanceOf(Float32Array);
    expect(tensor.data.length).toBe(6);
    // Plano R: [255, 0]; plano G: [0, 255]; plano B: [0, 0].
    expect(Array.from(tensor.data)).toEqual([255, 0, 0, 255, 0, 0]);
    // Sem normalização: 255 continua 255, não vira 1.
    expect(tensor.data[0]).toBe(255);
  });

  it("keeps NCHW order across rows (R plane, then G, then B)", () => {
    // Quadro 2x2, um valor diferente por pixel no canal R.
    const imageData = makeImageData(
      [
        10, 0, 0, 255, 20, 0, 0, 255,
        30, 0, 0, 255, 40, 0, 0, 255,
      ],
      2,
      2,
    );
    const tensor = imageDataToYuNetTensor(imageData);
    expect(Array.from(tensor.data)).toEqual([10, 20, 30, 40, 0, 0, 0, 0, 0, 0, 0, 0]);
  });

  it("discards the alpha channel", () => {
    // Alfa 0 (transparente) não pode contaminar nenhum plano.
    const imageData = makeImageData([9, 8, 7, 0], 1, 1);
    const tensor = imageDataToYuNetTensor(imageData);
    expect(Array.from(tensor.data)).toEqual([9, 8, 7]);
  });

  it("rejects zero or negative dimensions", () => {
    const zeroWidth = { width: 0, height: 1, data: new Uint8ClampedArray(0) } as unknown as ImageData;
    expect(() => imageDataToYuNetTensor(zeroWidth)).toThrow(TypeError);
    const negativeHeight = { width: 1, height: -1, data: new Uint8ClampedArray(0) } as unknown as ImageData;
    expect(() => imageDataToYuNetTensor(negativeHeight)).toThrow(TypeError);
  });

  it("rejects pixel data whose length does not match width x height x 4", () => {
    // Um `ImageData` real não permite esse descompasso (o construtor
    // valida o tamanho), por isso o caso é montado como objeto simples.
    const mismatch = { width: 2, height: 2, data: new Uint8ClampedArray(4) } as unknown as ImageData;
    expect(() => imageDataToYuNetTensor(mismatch)).toThrow(/não batem com a largura e a altura/);
    const wrongType = { width: 1, height: 1, data: [255, 0, 0, 255] } as unknown as ImageData;
    expect(() => imageDataToYuNetTensor(wrongType)).toThrow(TypeError);
  });
});

describe("detectFaces without a loaded detector", () => {
  it("rejects a valid frame with a clear error when loadFaceDetector was not called", async () => {
    const imageData = makeImageData([255, 0, 0, 255], 1, 1);
    await expect(detectFaces(imageData)).rejects.toThrow("O detector de rosto ainda não foi carregado.");
  });

  it("validates the frame before checking whether the detector is loaded", async () => {
    const badFrame = { width: 0, height: 1, data: new Uint8ClampedArray(0) } as unknown as ImageData;
    await expect(detectFaces(badFrame)).rejects.toThrow(TypeError);
  });

  it("honors cancellation before checking the detector", async () => {
    const imageData = makeImageData([255, 0, 0, 255], 1, 1);
    const controller = new AbortController();
    controller.abort();
    await expect(detectFaces(imageData, { signal: controller.signal })).rejects.toMatchObject({
      name: "AbortError",
    });
  });
});

describe("disposeFaceDetector", () => {
  it("is safe to call twice without a loaded detector", async () => {
    await expect(disposeFaceDetector()).resolves.toBeUndefined();
    await expect(disposeFaceDetector()).resolves.toBeUndefined();
    // Depois do descarte, continua sem detector carregado.
    const imageData = makeImageData([255, 0, 0, 255], 1, 1);
    await expect(detectFaces(imageData)).rejects.toThrow("O detector de rosto ainda não foi carregado.");
  });
});
