"""Benchmark sintetico da transcricao local (passo 67).
Fala sintetica espeak-ng, mesma maquina: antes=15s beam5; depois=30s beam1
sem VAD (adotado); variantes com VAD e arquivo inteiro para comparar.
Uso: python corta-motor/benchmark_transcricao.py --segundos 120
"""
import argparse, json, os, shutil, subprocess, tempfile, time, wave
from pathlib import Path
FRASES = [
    "Hoje a gente vai testar a transcricao rapida do motor local com um video de exemplo.",
    "A ideia e conferir se as legendas saem no tempo certo e com as palavras certas.",
    "Quando o audio e longo, o programa precisa andar depressa sem travar a tela.",
    "Cada pedaco do video vira texto, e o progresso aparece enquanto ele trabalha.",
    "Se alguma parte falhar, o restante continua e nada do que ja foi feito se perde.",
]
def gerar_fala(destino, segundos):
    exe = shutil.which("espeak-ng") or shutil.which("espeak")
    if not exe: raise SystemExit("espeak-ng nao encontrado")
    texto = " ".join(FRASES); amostra = destino.with_name("amostra.wav")
    subprocess.run([exe,"-v","pt","-s","155","-w",str(amostra),texto],check=True)
    with wave.open(str(amostra),"rb") as w: dur = w.getnframes()/w.getframerate()
    reps = max(1, round(segundos/dur))
    subprocess.run([exe,"-v","pt","-s","155","-w",str(destino)," ".join([texto]*reps)],check=True)
    with wave.open(str(destino),"rb") as w: return w.getnframes()/w.getframerate()
def pedacos(origem, segundos, pasta):
    with wave.open(str(origem),"rb") as w:
        params, taxa = w.getparams(), w.getframerate(); quadros = w.readframes(w.getnframes())
    passo = int(segundos*taxa)*params.nchannels*params.sampwidth; arquivos=[]
    for i in range(0,len(quadros),passo):
        p = pasta/f"pedaco-{segundos}s-{len(arquivos):03d}.wav"
        with wave.open(str(p),"wb") as w: w.setparams(params); w.writeframes(quadros[i:i+passo])
        arquivos.append(p)
    return arquivos
def medir(modelo, arquivos, kwargs):
    inicio=time.perf_counter(); nseg=npal=ncar=0
    for arq in arquivos:
        it,_ = modelo.transcribe(str(arq),language="pt",word_timestamps=True,**kwargs)
        for seg in it:
            nseg+=1; ncar+=len(seg.text or ""); npal+=len(getattr(seg,"words",None) or [])
    return time.perf_counter()-inicio,nseg,npal,ncar
def main():
    ap=argparse.ArgumentParser(); ap.add_argument("--segundos",type=int,default=120)
    ap.add_argument("--modelo",default="base"); ap.add_argument("--saida",default="")
    args=ap.parse_args()
    from faster_whisper import WhisperModel
    threads=min(8,os.cpu_count() or 4)
    rapido=dict(beam_size=2,temperature=0.0,vad_filter=False,condition_on_previous_text=True,initial_prompt="Transcrição em português brasileiro do Corta AI Studio.")
    com_vad=dict(rapido,beam_size=1)
    with tempfile.TemporaryDirectory() as tmp:
        pasta=Path(tmp); inteiro=pasta/"fala.wav"; duracao=gerar_fala(inteiro,args.segundos)
        configs=[("antes-15s-beam5",pedacos(inteiro,15,pasta),4,dict(beam_size=5,vad_filter=False,condition_on_previous_text=True,initial_prompt="Transcrição em português brasileiro do Corta AI Studio.")),
                 ("depois-30s-beam2-contexto",pedacos(inteiro,30,pasta),threads,rapido),
                 ("variante-30s-beam1-contexto",pedacos(inteiro,30,pasta),threads,com_vad),
                 ("variante-inteiro-beam2-contexto",[inteiro],threads,rapido)]
        resultados=[]
        for nome,arquivos,cpu_threads,kwargs in configs:
            modelo=WhisperModel(args.modelo,device="cpu",compute_type="int8",cpu_threads=cpu_threads,num_workers=1)
            medir(modelo,arquivos[:1],kwargs)
            seg,nseg,npal,ncar=medir(modelo,arquivos,kwargs)
            resultados.append(dict(config=nome,pedacos=len(arquivos),cpu_threads=cpu_threads,segundos_audio=round(duracao,1),segundos=round(seg,2),vezes_tempo_real=round(duracao/seg,2),segmentos=nseg,palavras=npal,caracteres=ncar))
            print(json.dumps(resultados[-1],ensure_ascii=False),flush=True); del modelo
    base=resultados[0]["segundos"]
    for r in resultados:
        r["ganho_vs_antes"]=round(base/r["segundos"],2)
        r["projecao_10min_segundos"]=round(r["segundos"]/r["segundos_audio"]*600)
    saida=dict(audio_sintetico="espeak-ng pt",modelo=args.modelo,cpu_count=os.cpu_count(),resultados=resultados)
    print(json.dumps(saida,ensure_ascii=False,indent=2))
    if args.saida: Path(args.saida).write_text(json.dumps(saida,ensure_ascii=False,indent=2),encoding="utf-8")
if __name__=="__main__": main()
