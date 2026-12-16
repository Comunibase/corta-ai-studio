import { describe, expect, test } from "vitest";
import { CHUNK_SECONDS, MOTOR_CHUNK_SECONDS, SAMPLE_RATE } from "./audio";
import { AudioChunkAssembler } from "./audio-stream";
describe("passo 67: bloco do motor", () => {
  test("motor usa 30s e o restante segue em 15s", () => {
    expect(MOTOR_CHUNK_SECONDS).toBe(30);
    expect(CHUNK_SECONDS).toBe(15);
  });
  test("montador de 30s emite um bloco cheio", () => {
    const montador = new AudioChunkAssembler(MOTOR_CHUNK_SECONDS);
    const blocos = montador.push(new Float32Array(30 * SAMPLE_RATE), 0);
    expect(blocos).toHaveLength(1);
    expect(blocos[0]?.start).toBe(0);
    expect(blocos[0]?.end).toBe(30);
  });
});
