import { useRef, useState } from "react";
import { Film, Upload } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const MAX_FILE_MB = 600;

export function UploadDrop({ onFile }: { onFile: (file: File) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);

  const pick = (files: FileList | null) => {
    const f = files?.[0];
    if (f) onFile(f);
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        pick(e.dataTransfer.files);
      }}
      className={cn(
        "relative overflow-hidden rounded-3xl border border-dashed bg-surface p-8 text-center transition-all sm:p-12",
        over ? "border-primary shadow-glow" : "border-primary/40 hover:border-primary/70",
      )}
    >
      <div className="film-perforation absolute inset-x-0 top-0 h-2 opacity-60" aria-hidden />
      <div className="film-perforation absolute inset-x-0 bottom-0 h-2 opacity-60" aria-hidden />
      <div className="mx-auto flex size-16 items-center justify-center rounded-2xl bg-primary/10 text-primary">
        <Film className="size-8" />
      </div>
      <h2 className="mt-5 text-2xl font-bold sm:text-3xl">Solte seu vídeo aqui</h2>
      <p className="mx-auto mt-2 max-w-sm text-sm text-muted-foreground">
        Podcasts, aulas, lives, entrevistas. MP4, MOV ou WebM até {MAX_FILE_MB} MB e 30 minutos.
      </p>
      <Button variant="signal" size="xl" className="mt-6" onClick={() => input.current?.click()}>
        <Upload /> Escolher vídeo
      </Button>
      <p className="mt-4 font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
        O vídeo fica no seu aparelho · só o áudio vai para a IA
      </p>
      <input
        ref={input}
        type="file"
        accept="video/*"
        className="hidden"
        onChange={(e) => {
          pick(e.target.files);
          e.target.value = "";
        }}
      />
    </div>
  );
}
