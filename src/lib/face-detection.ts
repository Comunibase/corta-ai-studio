// Seguir rosto — camada de detecção (Passo 3).
// Carrega o YuNet no navegador via ONNX Runtime Web (só o build WASM,
// sob demanda) e devolve os rostos de um quadro. Nada aqui toca em
// vídeo, amostragem ou UI: a amostragem vive em `face-tracking-run.ts`
// (Passo 4) e a interface em `ClipStudio.tsx` (Passo 5).
//
// Segurança de importação: este arquivo NÃO tem import estático de
// `onnxruntime-web` — nem de valor, nem de tipo. O pacote só é carregado
// dentro de `loadFaceDetector()`, por `await import("onnxruntime-web/wasm")`.
// Por isso é seguro importar este módulo no jsdom (testes) sem carregar
// WASM. O único import estático é o decode puro de `./face-tracking.ts`
// (Passo 2), que não depende de navegador nem de modelo.
// Modelo: `public/models/face_detection_yunet_2026may.onnx` (MIT).
// Pré-processamento validado no spike (Passo 0): RGB float32 0–255 em
// NCHW, sem dividir por 255 (`ImageData` do canvas já vem em 0–255).

import { decodeYuNetOutputs, type FaceDetection } from "./face-tracking";

// URL do modelo dentro de `public/` (servida na raiz do app, como
// `public/models/...` já é no Passo 1). O modelo é buscado como bytes e
// entregue à sessão — nunca como caminho de arquivo.
const FACE_MODEL_URL = "/models/face_detection_yunet_2026may.onnx";

// Prefixo onde o ORT Web busca os binários WASM (`public/ort/`): o
// loader `ort-wasm-simd-threaded.mjs` e o binário
// `ort-wasm-simd-threaded.wasm`. Ver `PASSO3-NOTA.md` para a lista exata.
const ORT_WASM_PATHS = "/ort/";

// Nome da entrada do grafo YuNet, confirmado no spike.
const YUNET_INPUT_NAME = "input";

const LOAD_ERROR_MESSAGE = "Não consegui carregar o detector de rosto neste navegador.";
const NOT_LOADED_ERROR_MESSAGE =
  "O detector de rosto ainda não foi carregado. Chame loadFaceDetector() antes de detectar rostos.";
const DISPOSED_ERROR_MESSAGE =
  "O detector de rosto já foi liberado. Carregue-o novamente antes de detectar rostos.";

// Tipo da sessão ORT — consulta de tipo apenas, sem import em tempo de
// execução. `ReturnType` pega a última sobrecarga de `create`, que
// devolve a interface da sessão (com `run`, `release` e `inputNames`).
type OrtSession = Awaited<
  ReturnType<(typeof import("onnxruntime-web/wasm"))["InferenceSession"]["create"]>
>;

export type LoadFaceDetectorOptions = {
  signal?: AbortSignal;
};

export type DetectFacesOptions = {
  signal?: AbortSignal;
};

// Quadro convertido para a entrada do YuNet: RGB float32 0–255 em NCHW
// (plano R, depois G, depois B), SEM dividir por 255. O alfa é descartado.
export type YuNetTensorInput = {
  data: Float32Array;
  width: number;
  height: number;
};

// Detector carregado: a sessão ORT já criada, pronta para detectar.
// O tamanho de entrada é dinâmico — o YuNet aceita qualquer largura e
// altura (`decodeYuNetOutputs` completa a entrada até múltiplo de 32) —
// por isso não há tamanho fixo aqui: `detect` aceita qualquer `ImageData`
// válido e devolve as caixas em pixels daquele quadro.
export type FaceDetector = {
  // Nome da entrada do modelo usada no `feeds` da sessão ("input").
  readonly inputName: string;
  // Detecta os rostos de um quadro. Lança `TypeError` com quadro inválido
  // e `DOMException` ("AbortError") quando o `signal` é cancelado.
  detect: (imageData: ImageData, options?: DetectFacesOptions) => Promise<FaceDetection[]>;
  // Libera a sessão ORT. Seguro chamar mais de uma vez.
  dispose: () => Promise<void>;
};

// Sessão em cache (uma só por página) e a promessa de carregamento em
// curso, para duas chamadas simultâneas não baixarem o modelo duas vezes.
let cachedDetector: FaceDetector | undefined;
let loadingPromise: Promise<FaceDetector> | undefined;
// Geração do carregamento: `disposeFaceDetector()` a incrementa, para um
// carregamento que terminar depois do descarte não voltar para o cache.
let loadGeneration = 0;

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
}

// `crossOriginIsolated` só existe com os headers COOP + COEP; sem eles o
// WASM com threads cai para 1 thread. O `typeof` protege Node/jsdom, onde
// o global não existe.
function isCrossOriginIsolated(): boolean {
  return typeof crossOriginIsolated !== "undefined" && crossOriginIsolated;
}

function validateImageData(imageData: ImageData): void {
  if (
    !imageData ||
    !Number.isInteger(imageData.width) ||
    !Number.isInteger(imageData.height) ||
    imageData.width <= 0 ||
    imageData.height <= 0
  ) {
    throw new TypeError("Quadro inválido para a detecção de rosto: largura e altura devem ser maiores que zero.");
  }
  if (!(imageData.data instanceof Uint8ClampedArray) || imageData.data.length !== 4 * imageData.width * imageData.height) {
    throw new TypeError("Quadro inválido para a detecção de rosto: os pixels não batem com a largura e a altura.");
  }
}

// RGBA do canvas -> RGB float32 NCHW 0–255, sem dividir por 255.
// O canal alfa é descartado; o YuNet espera RGB (equivale ao
// `blobFromImage` com `swapRB`, sem normalização — ver spike, §4.1).
// Função pura: testável sem ORT, sem modelo e sem navegador.
export function imageDataToYuNetTensor(imageData: ImageData): YuNetTensorInput {
  validateImageData(imageData);
  const { width, height, data } = imageData;
  const pixels = width * height;
  const out = new Float32Array(3 * pixels);
  for (let i = 0; i < pixels; i++) {
    out[i] = data[i * 4]!; // R
    out[pixels + i] = data[i * 4 + 1]!; // G
    out[2 * pixels + i] = data[i * 4 + 2]!; // B (alfa descartado)
  }
  return { data: out, width, height };
}

async function runDetection(
  ort: typeof import("onnxruntime-web/wasm"),
  session: OrtSession,
  inputName: string,
  imageData: ImageData,
  signal?: AbortSignal,
): Promise<FaceDetection[]> {
  throwIfAborted(signal);
  const tensorInput = imageDataToYuNetTensor(imageData);
  const tensor = new ort.Tensor("float32", tensorInput.data, [1, 3, tensorInput.height, tensorInput.width]);
  const feeds = { [inputName]: tensor };
  const results = await session.run(feeds);
  throwIfAborted(signal);
  // O decode puro espera tensores `{ data: ArrayLike<number> }`; as saídas
  // do YuNet são todas float32 — qualquer outro tipo aqui é erro, não
  // silêncio (um tensor com tipo errado decodificaria lixo).
  const outputs: Record<string, { data: ArrayLike<number> }> = {};
  for (const [name, value] of Object.entries(results)) {
    if (!(value.data instanceof Float32Array)) {
      throw new Error(`Saída do YuNet com tipo inesperado (${name}).`);
    }
    outputs[name] = { data: value.data };
  }
  return decodeYuNetOutputs(outputs, tensorInput.width, tensorInput.height);
}

async function createFaceDetector(signal?: AbortSignal): Promise<FaceDetector> {
  throwIfAborted(signal);
  let ort: typeof import("onnxruntime-web/wasm");
  let modelBytes: Uint8Array;
  try {
    // Import dinâmico, só o build WASM — nunca o `all`. O `wasmPaths`
    // e o `numThreads` têm de ser configurados ANTES de criar a sessão,
    // porque é na criação que o backend WASM é inicializado.
    ort = await import("onnxruntime-web/wasm");
    ort.env.wasm.wasmPaths = ORT_WASM_PATHS;
    // Sem isolamento cross-origin o WASM com threads não pode usar
    // `SharedArrayBuffer` e cai para 1 thread; fixar 1 evita tentar
    // criar workers que não funcionam. Com isolamento, 2 threads.
    ort.env.wasm.numThreads = isCrossOriginIsolated() ? 2 : 1;
    throwIfAborted(signal);
    const response = await fetch(FACE_MODEL_URL, signal ? { signal } : undefined);
    if (!response.ok) throw new Error(LOAD_ERROR_MESSAGE);
    modelBytes = new Uint8Array(await response.arrayBuffer());
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new Error(LOAD_ERROR_MESSAGE);
  }
  throwIfAborted(signal);
  let session: OrtSession;
  try {
    session = await ort.InferenceSession.create(modelBytes, {
      executionProviders: ["wasm"],
      graphOptimizationLevel: "all",
    });
  } catch {
    throw new Error(LOAD_ERROR_MESSAGE);
  }
  if (signal?.aborted) {
    // A sessão foi criada, mas o chamador já desistiu: liberar antes de
    // devolver, para não vazar a sessão.
    await session.release().catch(() => undefined);
    throwIfAborted(signal);
  }
  const inputName = session.inputNames[0] ?? YUNET_INPUT_NAME;
  let disposed = false;
  const detector: FaceDetector = {
    inputName,
    detect: async (imageData, options = {}) => {
      if (disposed) throw new Error(DISPOSED_ERROR_MESSAGE);
      return runDetection(ort, session, inputName, imageData, options.signal);
    },
    dispose: async () => {
      if (disposed) return;
      disposed = true;
      if (cachedDetector === detector) cachedDetector = undefined;
      loadingPromise = undefined;
      await session.release();
    },
  };
  return detector;
}

// Carrega o detector (modelo + sessão ORT) na primeira chamada e devolve
// o mesmo detector nas chamadas seguintes. Chamadas simultâneas dividem
// o mesmo carregamento. Lança `Error` com mensagem em português quando o
// modelo ou a sessão não carregam, e `DOMException` ("AbortError") quando
// o `signal` é cancelado.
export function loadFaceDetector(options: LoadFaceDetectorOptions = {}): Promise<FaceDetector> {
  if (cachedDetector) return Promise.resolve(cachedDetector);
  if (loadingPromise) return loadingPromise;
  const generation = loadGeneration;
  loadingPromise = createFaceDetector(options.signal)
    .then(async (detector) => {
      if (generation !== loadGeneration) {
        // `disposeFaceDetector()` foi chamado durante o carregamento:
        // liberar a sessão recém-criada em vez de guardá-la no cache.
        await detector.dispose();
        throw new Error("O detector de rosto foi liberado durante o carregamento.");
      }
      cachedDetector = detector;
      return detector;
    })
    .catch((error: unknown) => {
      // Falha libera a promessa, para uma próxima chamada tentar de novo.
      loadingPromise = undefined;
      throw error;
    });
  return loadingPromise;
}

// Detecta os rostos de um quadro usando o detector já carregado.
// Lança `Error` quando `loadFaceDetector()` ainda não foi chamado,
// `TypeError` com quadro inválido e `DOMException` ("AbortError") quando
// o `signal` é cancelado. Não carrega o modelo sozinho: quem chama decide
// quando pagar o custo do carregamento.
export async function detectFaces(imageData: ImageData, options: DetectFacesOptions = {}): Promise<FaceDetection[]> {
  throwIfAborted(options.signal);
  validateImageData(imageData);
  const detector = cachedDetector;
  if (!detector) throw new Error(NOT_LOADED_ERROR_MESSAGE);
  return detector.detect(imageData, options);
}

// Libera a sessão ORT e limpa o cache. Seguro chamar mais de uma vez e
// seguro chamar durante um carregamento em curso (nesse caso a sessão
// recém-criada é liberada assim que o carregamento termina, em vez de
// ficar no cache). Depois disto, `loadFaceDetector()` carrega tudo de novo.
export async function disposeFaceDetector(): Promise<void> {
  loadGeneration += 1;
  const detector = cachedDetector;
  cachedDetector = undefined;
  loadingPromise = undefined;
  if (detector) await detector.dispose();
}
