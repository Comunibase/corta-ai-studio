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
- Clip-selection server functions return only serializable clip metadata, never browser editing media; this keeps Blob-backed tracks out of RPC responses.
