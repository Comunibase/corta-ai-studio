import { useEffect, useState } from "react";
import { CheckCircle2, Cpu, Loader2, PlugZap, Trash2 } from "lucide-react";
import {
  apagarTokenMotorLocal,
  detectarMotorLocal,
  lerTokenMotorLocal,
  salvarTokenMotorLocal,
  type MotorLocalEstado,
} from "@/lib/motor-local";

const ROTULO_ESTADO: Record<MotorLocalEstado["status"], string> = {
  "nao-encontrado": "Não encontrado",
  "sem-pareamento": "Encontrado, falta parear",
  conectado: "Conectado",
};

/**
 * Cartão "Motor no seu computador" das Configurações.
 * O motor é opcional: sem ele, exportação e transcrição seguem no navegador.
 */
export function MotorLocalSettings() {
  const [estado, setEstado] = useState<MotorLocalEstado | null>(null);
  const [codigo, setCodigo] = useState("");
  const [testando, setTestando] = useState(false);
  const [temCodigoSalvo, setTemCodigoSalvo] = useState(false);

  useEffect(() => {
    let ativo = true;
    setTemCodigoSalvo(Boolean(lerTokenMotorLocal()));
    void detectarMotorLocal().then((resultado) => {
      if (ativo) setEstado(resultado);
    });
    return () => {
      ativo = false;
    };
  }, []);

  async function testarConexao() {
    setTestando(true);
    try {
      const digitado = codigo.trim();
      const resultado = await detectarMotorLocal(
        digitado ? { token: digitado } : {},
      );
      setEstado(resultado);
      if (resultado.status === "conectado" && digitado) {
        salvarTokenMotorLocal(digitado);
        setTemCodigoSalvo(true);
        setCodigo("");
      }
    } finally {
      setTestando(false);
    }
  }

  function esquecerCodigo() {
    apagarTokenMotorLocal();
    setTemCodigoSalvo(false);
    setCodigo("");
    void detectarMotorLocal({ token: "" }).then(setEstado);
  }

  const conectado = estado?.status === "conectado";

  return (
    <div className="rounded-2xl border border-border bg-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-500/15 text-violet-300">
            <Cpu className="h-5 w-5" />
          </span>
          <div>
            <h3 className="font-semibold">Motor no seu computador</h3>
            <p className="mt-1 max-w-xl text-sm text-muted-foreground">
              O motor é um programa opcional que roda no seu computador. Com ele
              conectado, a exportação do vídeo fica rápida e a transcrição
              acontece localmente, sem enviar o arquivo para a nuvem. Sem o
              motor, o Corta continua funcionando normalmente no navegador.
            </p>
          </div>
        </div>
        <span
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
            conectado
              ? "bg-emerald-500/15 text-emerald-300"
              : "bg-white/5 text-muted-foreground"
          }`}
        >
          {conectado ? <CheckCircle2 className="h-3.5 w-3.5" /> : null}
          {estado ? ROTULO_ESTADO[estado.status] : "Procurando o motor…"}
        </span>
      </div>

      {estado ? (
        <p className="mt-3 text-sm text-muted-foreground" role="status">
          {estado.mensagem}
        </p>
      ) : null}

      {estado && estado.status !== "nao-encontrado" ? (
        <dl className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
          <div className="rounded-xl bg-white/5 px-2 py-2">
            <dt className="text-muted-foreground">Versão</dt>
            <dd className="mt-0.5 font-medium">{estado.versao ?? "—"}</dd>
          </div>
          <div className="rounded-xl bg-white/5 px-2 py-2">
            <dt className="text-muted-foreground">Exportação (FFmpeg)</dt>
            <dd className="mt-0.5 font-medium">
              {estado.ffmpeg.disponivel
                ? (estado.ffmpeg.detalhe ?? "Disponível")
                : "Indisponível"}
            </dd>
          </div>
          <div className="rounded-xl bg-white/5 px-2 py-2">
            <dt className="text-muted-foreground">Transcrição (Whisper)</dt>
            <dd className="mt-0.5 font-medium">
              {estado.whisper.disponivel
                ? (estado.whisper.detalhe ?? "Disponível")
                : "Indisponível"}
            </dd>
          </div>
        </dl>
      ) : null}

      <div className="mt-4 flex flex-wrap items-end gap-2">
        <label className="min-w-56 flex-1 text-sm">
          <span className="mb-1 block font-medium">
            Código de pareamento
          </span>
          <input
            type="password"
            value={codigo}
            onChange={(event) => setCodigo(event.target.value)}
            placeholder={
              temCodigoSalvo
                ? "Código salvo neste navegador"
                : "Cole o código mostrado pelo motor"
            }
            autoComplete="off"
            className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm outline-none focus:border-violet-400"
          />
        </label>
        <button
          type="button"
          onClick={() => void testarConexao()}
          disabled={testando}
          className="inline-flex items-center gap-2 rounded-xl bg-violet-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-violet-500 disabled:opacity-60"
        >
          {testando ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <PlugZap className="h-4 w-4" />
          )}
          Testar conexão
        </button>
        {temCodigoSalvo ? (
          <button
            type="button"
            onClick={esquecerCodigo}
            className="inline-flex items-center gap-2 rounded-xl border border-border px-3 py-2 text-sm text-muted-foreground transition hover:text-foreground"
          >
            <Trash2 className="h-4 w-4" />
            Esquecer código
          </button>
        ) : null}
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        O código fica salvo só neste navegador e serve apenas para o site
        conversar com o motor no seu computador.
      </p>
    </div>
  );
}
