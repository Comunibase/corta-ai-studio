export function getAudioTrackPosition(videoTime: number, clipStart: number, trackOffset: number, trackDuration: number, loop: boolean, sourceOffset = 0): number | null {
  if (![videoTime, clipStart, trackOffset, trackDuration, sourceOffset].every(Number.isFinite) || trackOffset < 0 || sourceOffset < 0 || trackDuration <= 0 || (!loop && sourceOffset >= trackDuration)) return null;
  const elapsed = videoTime - clipStart - trackOffset;
  if (elapsed < 0 || (!loop && sourceOffset + elapsed >= trackDuration)) return null;
  return loop ? (sourceOffset + elapsed) % trackDuration : sourceOffset + elapsed;
}

export function getAudioTrackGain(elapsed: number, duration: number, fadeIn: number, fadeOut: number, volume: number): number {
  if (![elapsed, duration, fadeIn, fadeOut, volume].every(Number.isFinite) || duration <= 0 || volume < 0 || volume > 1) return 0;
  const boundedElapsed = Math.max(0, Math.min(duration, elapsed));
  const fadeInDuration = Math.min(fadeIn, duration / 2);
  const fadeOutDuration = Math.min(fadeOut, duration / 2);
  const fadeInGain = fadeInDuration > 0 ? Math.min(1, boundedElapsed / fadeInDuration) : 1;
  const remaining = duration - boundedElapsed;
  const fadeOutGain = fadeOutDuration > 0 ? Math.min(1, Math.max(0, remaining / fadeOutDuration)) : 1;
  return volume * Math.min(fadeInGain, fadeOutGain);
}

/** Reduces music to 35% while narration is active. */
export function getDuckedMusicVolume(volume: number, duckMusic: boolean, narrationActive: boolean): number {
  if (!Number.isFinite(volume) || volume < 0 || volume > 1) return 0;
  return duckMusic && narrationActive ? volume * 0.35 : volume;
}
