let context: AudioContext | null = null;

/** Call from a tap: phones only allow sound that starts with one. */
export function unlockScanSound(): void {
  try {
    context ??= new AudioContext();
    void context.resume().catch(() => {});
  } catch {
    // No sound on this device; the screen still shows every result.
  }
}

/** "ok": two rising notes, let them in. "stop": two low buzzes, look at the screen. */
export function playScanSound(kind: "ok" | "stop"): void {
  if (!context) return;
  // Calls and other apps pause the sound; wake it for the next scan.
  if (context.state !== "running") void context.resume().catch(() => {});
  const notes =
    kind === "ok"
      ? ([[880, 0, 0.1], [1320, 0.11, 0.16]] as const)
      : ([[200, 0, 0.22], [160, 0.3, 0.35]] as const);
  for (const [frequency, delay, length] of notes) {
    const start = context.currentTime + delay;
    const tone = context.createOscillator();
    const volume = context.createGain();
    tone.type = kind === "ok" ? "sine" : "square";
    tone.frequency.value = frequency;
    volume.gain.setValueAtTime(kind === "ok" ? 0.6 : 0.35, start);
    volume.gain.exponentialRampToValueAtTime(0.001, start + length);
    tone.connect(volume).connect(context.destination);
    tone.start(start);
    tone.stop(start + length);
  }
}
