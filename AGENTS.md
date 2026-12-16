<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

# Project rules

- Video never leaves the browser: audio is decoded client-side, split into short WAV windows and sent to `/api/transcribe`; window bounds are the only timestamps (the transcription endpoint has none).
- Clip export renders in-browser (canvas + MediaRecorder), because the server runtime cannot run ffmpeg.
- AI gateway helpers live in `src/lib/ai-gateway.server.ts` and are only loaded inside server handlers via dynamic import, keeping the API key server-side.
- Clip bounds/length rules live in pure `src/lib/clips.ts` (`normalizeClips`) and are covered by `src/test/clips.test.ts`.

## Passo 62 - celular simples, legendas, efeitos e gancho

- Celular: aba Video em uma coluna (formato, modo, cena, enquadrar, ajustes com chips de efeito, gancho+fundo+efeito do gancho+logo/@, transcricao clicavel inicio/fim, Mais opcoes com remover silencios). Previa 40dvh, alvos 44px. Saiu do celular: aba Enquadramento duplicada e botoes avancados de cena (dividir/copiar/aplicar a todas); desktop mantem tudo.
- Legendas automaticas obvias no celular: estado, ativar/desativar, palavra por palavra/pop/linha, destaque palavra-chave, emoji opcional desligado por padrao, posicao por slider e arrastando na previa.
- Efeitos de imagem (sem efeito, PB, sombrio, filme antigo, vinheta, grao, glitch, zoom impacto) valem para previa e export; efeito do gancho aplica so no trecho inicial, previa e export.
- Limites: zoom lento e camera na mao nao entraram (exigem transformacao por quadro no export); revisao aceitar/descartar avancando nao entrou neste passo.
