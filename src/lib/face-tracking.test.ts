import { describe, expect, it } from "vitest";
import {
  decodeYuNetOutputs,
  faceCenterToCropX,
  faceTrackToCropKeyframes,
  largestFacePerSample,
  nonMaxSuppression,
  smoothFaceTrack,
  type FaceDetection,
  type FaceSample,
  type YuNetOutputs,
} from "./face-tracking";

// Tensores sintéticos, construídos à mão — nenhum modelo é necessário.
// Para uma entrada `size x size`, cada stride tem uma grelha
// `floor(pad/stride) x floor(pad/stride)`; todos os valores começam em 0
// (score 0 = sem rosto) e só a âncora pedida recebe valores.
function syntheticOutputs(
  size: number,
  faces: {
    stride: 8 | 16 | 32;
    row: number;
    col: number;
    cls: number;
    obj: number;
    bbox: [number, number, number, number];
  }[],
): YuNetOutputs {
  const pad = Math.ceil(size / 32) * 32;
  const outputs: YuNetOutputs = {};
  for (const stride of [8, 16, 32] as const) {
    const cols = Math.floor(pad / stride);
    const rows = Math.floor(pad / stride);
    const anchors = rows * cols;
    outputs[`cls_${stride}`] = { data: new Float32Array(anchors) };
    outputs[`obj_${stride}`] = { data: new Float32Array(anchors) };
    outputs[`bbox_${stride}`] = { data: new Float32Array(anchors * 4) };
    outputs[`kps_${stride}`] = { data: new Float32Array(anchors * 10) };
  }
  for (const face of faces) {
    const cols = Math.floor(pad / face.stride);
    const idx = face.row * cols + face.col;
    (outputs[`cls_${face.stride}`]!.data as Float32Array)[idx] = face.cls;
    (outputs[`obj_${face.stride}`]!.data as Float32Array)[idx] = face.obj;
    const bbox = outputs[`bbox_${face.stride}`]!.data as Float32Array;
    bbox[idx * 4] = face.bbox[0];
    bbox[idx * 4 + 1] = face.bbox[1];
    bbox[idx * 4 + 2] = face.bbox[2];
    bbox[idx * 4 + 3] = face.bbox[3];
  }
  return outputs;
}

function detection(x: number, y: number, w: number, h: number, score: number): FaceDetection {
  return { x, y, w, h, cx: x + w / 2, cy: y + h / 2, score, landmarks: [] };
}

describe("decodeYuNetOutputs", () => {
  it("decodes one face with the correct box, centre and landmarks", () => {
    // Entrada 64x64, stride 32, âncora (r=1, c=1), offsets 0:
    // cx = 1*32 = 32, cy = 1*32 = 32, w = exp(0)*32 = 32, h = 32.
    const outputs = syntheticOutputs(64, [
      { stride: 32, row: 1, col: 1, cls: 0.81, obj: 0.81, bbox: [0, 0, 0, 0] },
    ]);
    const faces = decodeYuNetOutputs(outputs, 64, 64);
    expect(faces).toHaveLength(1);
    const face = faces[0]!;
    expect(face.x).toBeCloseTo(16);
    expect(face.y).toBeCloseTo(16);
    expect(face.w).toBeCloseTo(32);
    expect(face.h).toBeCloseTo(32);
    expect(face.cx).toBeCloseTo(32);
    expect(face.cy).toBeCloseTo(32);
    expect(face.landmarks).toHaveLength(5);
    expect(face.landmarks[0]).toEqual([32, 32]);
  });

  it("uses sqrt(cls * obj) for the score, not cls * obj", () => {
    // cls = 0,81 e obj = 0,81: sqrt(0,6561) = 0,81 — com cls*obj puro
    // o score seria 0,6561 e o rosto seria descartado pelo limiar 0,7.
    const outputs = syntheticOutputs(64, [
      { stride: 32, row: 1, col: 1, cls: 0.81, obj: 0.81, bbox: [0, 0, 0, 0] },
    ]);
    const faces = decodeYuNetOutputs(outputs, 64, 64);
    expect(faces).toHaveLength(1);
    expect(faces[0]!.score).toBeCloseTo(0.81);
    expect(faces[0]!.score).not.toBeCloseTo(0.6561);
  });

  it("discards scores below 0.7", () => {
    // sqrt(0,5 * 0,5) = 0,5 < 0,7.
    const outputs = syntheticOutputs(64, [
      { stride: 32, row: 1, col: 1, cls: 0.5, obj: 0.5, bbox: [0, 0, 0, 0] },
    ]);
    expect(decodeYuNetOutputs(outputs, 64, 64)).toHaveLength(0);
  });

  it("throws a clear error when a tensor size does not match its grid", () => {
    const outputs = syntheticOutputs(64, []);
    // Stride 32 numa entrada 64x64 tem 2x2 = 4 âncoras; truncar para 1.
    outputs["cls_32"] = { data: new Float32Array(1) };
    expect(() => decodeYuNetOutputs(outputs, 64, 64)).toThrow(/cls_32.*4 âncoras/);
  });

  it("throws when an output is missing", () => {
    const outputs = syntheticOutputs(64, []);
    delete outputs["kps_16"];
    expect(() => decodeYuNetOutputs(outputs, 64, 64)).toThrow(/stride 16/);
  });
});

describe("nonMaxSuppression", () => {
  it("keeps one of two overlapping boxes (IoU > 0.3)", () => {
    const kept = nonMaxSuppression([
      detection(0, 0, 100, 100, 0.9),
      detection(10, 10, 100, 100, 0.8),
    ]);
    expect(kept).toHaveLength(1);
    expect(kept[0]!.score).toBe(0.9);
  });

  it("keeps two separate boxes", () => {
    const kept = nonMaxSuppression([
      detection(0, 0, 100, 100, 0.9),
      detection(200, 0, 100, 100, 0.8),
    ]);
    expect(kept).toHaveLength(2);
  });

  it("respects topK", () => {
    const kept = nonMaxSuppression(
      [detection(0, 0, 10, 10, 0.9), detection(100, 0, 10, 10, 0.8), detection(200, 0, 10, 10, 0.7)],
      0.3,
      2,
    );
    expect(kept).toHaveLength(2);
  });
});

describe("largestFacePerSample", () => {
  it("returns the widest face", () => {
    const largest = largestFacePerSample([
      detection(0, 0, 10, 10, 0.9),
      detection(0, 0, 30, 30, 0.8),
      detection(0, 0, 20, 20, 0.95),
    ]);
    expect(largest?.w).toBe(30);
  });

  it("returns undefined without faces", () => {
    expect(largestFacePerSample([])).toBeUndefined();
  });
});

describe("smoothFaceTrack", () => {
  it("removes a single-frame spike without jitter", () => {
    const samples: FaceSample[] = [50, 50, 80, 50, 50].map((cx, index) => ({
      t: index,
      found: true,
      cx,
      cy: 50,
      w: 20,
    }));
    const track = smoothFaceTrack(samples);
    expect(track).toHaveLength(5);
    for (const point of track) {
      expect(point.cx).toBeCloseTo(50);
    }
  });

  it("dampens a step instead of jumping with it", () => {
    const samples: FaceSample[] = [20, 20, 80, 80, 80].map((cx, index) => ({
      t: index,
      found: true,
      cx,
      cy: 50,
      w: 20,
    }));
    const track = smoothFaceTrack(samples);
    // Mediana (20, 20, 80, 80, 80) + exponencial 0,35/0,65:
    // 20, 20, 41, 54,65, 63,5 — subida gradual, sem pulo para 80.
    expect(track[2]!.cx).toBeCloseTo(41);
    expect(track[4]!.cx).toBeCloseTo(63.5, 1);
    expect(track[4]!.cx).toBeLessThan(80);
  });

  it("fills a missing sample with the last known position", () => {
    const samples: FaceSample[] = [
      { t: 0, found: true, cx: 30, cy: 50, w: 20 },
      { t: 1, found: false },
      { t: 2, found: true, cx: 34, cy: 50, w: 20 },
    ];
    const track = smoothFaceTrack(samples);
    expect(track).toHaveLength(3);
    expect(track[1]!.found).toBe(false);
    expect(track[1]!.cx).toBeGreaterThanOrEqual(30);
    expect(track[1]!.cx).toBeLessThanOrEqual(34);
  });

  it("returns an empty track when no sample has a face", () => {
    expect(
      smoothFaceTrack([
        { t: 0, found: false },
        { t: 1, found: false },
      ]),
    ).toEqual([]);
    expect(smoothFaceTrack([])).toEqual([]);
  });
});

describe("faceCenterToCropX", () => {
  it("maps the centre of the frame to the centre of the crop", () => {
    expect(faceCenterToCropX(50, 0.5)).toBeCloseTo(50);
  });

  it("clamps the left and right edges", () => {
    expect(faceCenterToCropX(0, 0.5)).toBe(0);
    expect(faceCenterToCropX(100, 0.5)).toBe(100);
  });

  it("returns 50 when there is nothing to crop (already vertical)", () => {
    expect(faceCenterToCropX(20, 1)).toBe(50);
    expect(faceCenterToCropX(80, 1.2)).toBe(50);
  });
});

describe("faceTrackToCropKeyframes", () => {
  it("decimates 180 samples of continuous movement to at most 20 keyframes, keeping first and last", () => {
    const samples: FaceSample[] = Array.from({ length: 180 }, (_, index) => ({
      t: index * 0.5,
      found: true,
      cx: 20 + (60 * index) / 179,
      cy: 50,
      w: 20,
    }));
    const points = smoothFaceTrack(samples);
    const keyframes = faceTrackToCropKeyframes(points, 0, 89.5, 0.5);
    expect(keyframes.length).toBeLessThanOrEqual(20);
    expect(keyframes.length).toBeGreaterThan(1);
    expect(keyframes[0]!.at).toBe(0);
    expect(keyframes[keyframes.length - 1]!.at).toBe(89.5);
    for (const frame of keyframes) {
      expect(frame.x).toBeGreaterThanOrEqual(0);
      expect(frame.x).toBeLessThanOrEqual(100);
      expect(frame.easing).toBe("linear");
    }
    const times = keyframes.map((frame) => frame.at);
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(new Set(times).size).toBe(times.length);
  });

  it("returns no keyframes without a face", () => {
    expect(faceTrackToCropKeyframes([], 0, 10, 0.5)).toEqual([]);
    const points = smoothFaceTrack([
      { t: 0, found: false },
      { t: 1, found: false },
    ]);
    expect(faceTrackToCropKeyframes(points, 0, 10, 0.5)).toEqual([]);
  });
});
