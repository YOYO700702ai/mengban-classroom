const PAGE_FLIP_SOUND_KEY = "pet-academy:page-flip-sound-enabled";
const PAGE_FLIP_DURATION_SECONDS = 0.28;

type AudioContextConstructor = typeof AudioContext;

let fallbackEnabled = true;
let audioContext: AudioContext | null = null;
let activeSource: AudioBufferSourceNode | null = null;
let activeCleanup: (() => void) | null = null;
let playRequestId = 0;

function readStoredPreference(): boolean | null {
  if (typeof window === "undefined") return null;

  try {
    const stored = window.localStorage.getItem(PAGE_FLIP_SOUND_KEY);
    if (stored === "true") return true;
    if (stored === "false") return false;
  } catch {
    // localStorage may be unavailable in private or restricted browsing modes.
  }

  return null;
}

export function isPageFlipSoundEnabled(): boolean {
  return readStoredPreference() ?? fallbackEnabled;
}

export function setPageFlipSoundEnabled(enabled: boolean): void {
  fallbackEnabled = enabled;

  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(PAGE_FLIP_SOUND_KEY, String(enabled));
    } catch {
      // Keep the in-memory preference when localStorage cannot be written.
    }
  }

  if (!enabled) {
    playRequestId += 1;
    stopActiveSound();
  }
}

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (audioContext && audioContext.state !== "closed") return audioContext;

  const AudioContextClass =
    window.AudioContext ??
    (window as typeof window & { webkitAudioContext?: AudioContextConstructor }).webkitAudioContext;

  if (!AudioContextClass) return null;

  audioContext = new AudioContextClass();
  return audioContext;
}

function stopActiveSound(): void {
  const cleanup = activeCleanup;
  activeCleanup = null;
  activeSource = null;
  cleanup?.();
}

function createPaperNoise(context: AudioContext): AudioBuffer {
  const frameCount = Math.max(1, Math.floor(context.sampleRate * PAGE_FLIP_DURATION_SECONDS));
  const buffer = context.createBuffer(1, frameCount, context.sampleRate);
  const samples = buffer.getChannelData(0);
  let softenedNoise = 0;

  for (let i = 0; i < frameCount; i += 1) {
    const progress = i / frameCount;
    const whiteNoise = Math.random() * 2 - 1;
    softenedNoise = softenedNoise * 0.78 + whiteNoise * 0.22;

    const attack = Math.min(1, progress / 0.035);
    const release = Math.pow(1 - progress, 1.65);
    const paperFlutter = 0.78 + 0.22 * Math.sin(progress * Math.PI * 8) ** 2;
    samples[i] = (whiteNoise * 0.58 + softenedNoise * 0.42) * attack * release * paperFlutter;
  }

  return buffer;
}

async function startPageFlipSound(requestId: number): Promise<void> {
  try {
    const context = getAudioContext();
    if (!context) return;

    if (context.state !== "running") await context.resume();
    if (requestId !== playRequestId || !isPageFlipSoundEnabled()) return;

    const source = context.createBufferSource();
    const highPass = context.createBiquadFilter();
    const lowPass = context.createBiquadFilter();
    const gain = context.createGain();
    const now = context.currentTime;

    source.buffer = createPaperNoise(context);
    source.playbackRate.setValueAtTime(0.96 + Math.random() * 0.08, now);

    highPass.type = "highpass";
    highPass.frequency.setValueAtTime(320, now);
    highPass.Q.setValueAtTime(0.55, now);

    lowPass.type = "lowpass";
    lowPass.frequency.setValueAtTime(4_200, now);
    lowPass.Q.setValueAtTime(0.7, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.065, now + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.024, now + 0.11);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + PAGE_FLIP_DURATION_SECONDS);

    source.connect(highPass);
    highPass.connect(lowPass);
    lowPass.connect(gain);
    gain.connect(context.destination);

    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;

      try {
        source.stop();
      } catch {
        // The source may already have ended.
      }

      source.disconnect();
      highPass.disconnect();
      lowPass.disconnect();
      gain.disconnect();

      if (activeSource === source) {
        activeSource = null;
        activeCleanup = null;
      }
    };

    activeSource = source;
    activeCleanup = cleanup;
    source.addEventListener("ended", cleanup, { once: true });
    source.start(now);
    source.stop(now + PAGE_FLIP_DURATION_SECONDS + 0.02);
  } catch {
    // Audio is decorative: unsupported APIs or playback failures must not block page turns.
  }
}

export function playPageFlipSound(): void {
  const requestId = ++playRequestId;
  stopActiveSound();

  if (!isPageFlipSoundEnabled()) return;
  void startPageFlipSound(requestId);
}
