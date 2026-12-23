import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { cn } from "@/lib/utils";

const SPEEDS = [1, 1.5, 2] as const;
const BAR_WIDTH_PX = 2;
const BAR_GAP_PX = 2;
const LONG_AUDIO_SEC = 60;
const SCROLL_VIEWPORT_PX = 160;

function formatPlaybackTime(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

function readDuration(audio: HTMLAudioElement): number {
  const d = audio.duration;
  if (Number.isFinite(d) && d > 0) return d;
  return 0;
}

function barCountForDuration(seconds: number): number {
  if (!Number.isFinite(seconds) || seconds <= 0) return 24;
  if (seconds <= 10) return 24;
  if (seconds <= 30) return 32;
  if (seconds <= 60) return 40;
  return 48;
}

function waveformInnerWidthPx(barCount: number) {
  return barCount * BAR_WIDTH_PX + Math.max(0, barCount - 1) * BAR_GAP_PX;
}

function seedBars(seed: string, count: number) {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
  return Array.from({ length: count }, (_, i) => {
    h = (h * 1103515245 + 12345 + i) | 0;
    return 0.25 + (Math.abs(h) % 100) / 100 * 0.75;
  });
}

async function decodePeaksFromAudio(src: string, barCount: number): Promise<{ peaks: number[]; duration: number }> {
  const res = await fetch(src, { credentials: "include" });
  if (!res.ok) throw new Error("Failed to load audio");
  const arrayBuffer = await res.arrayBuffer();
  const ctx = new AudioContext();
  try {
    const audioBuffer = await ctx.decodeAudioData(arrayBuffer.slice(0));
    const channel = audioBuffer.getChannelData(0);
    const block = Math.max(1, Math.floor(channel.length / barCount));
    const peaks = Array.from({ length: barCount }, (_, i) => {
      const start = i * block;
      const end = Math.min(start + block, channel.length);
      let max = 0;
      for (let j = start; j < end; j++) max = Math.max(max, Math.abs(channel[j]));
      return max;
    });
    const peakMax = Math.max(...peaks, 0.0001);
    return {
      peaks: peaks.map((p) => 0.2 + (p / peakMax) * 0.8),
      duration: Number.isFinite(audioBuffer.duration) ? audioBuffer.duration : 0,
    };
  } finally {
    void ctx.close();
  }
}

type ChatVoicePlayerProps = {
  src: string;
  mine?: boolean;
  className?: string;
};

export function ChatVoicePlayer({ src, mine = false, className }: ChatVoicePlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const waveRef = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);
  const [speedIdx, setSpeedIdx] = useState(0);
  const [bars, setBars] = useState<number[]>(() => seedBars(src, 24));
  const [peaksLoading, setPeaksLoading] = useState(true);

  const speed = SPEEDS[speedIdx];
  const barCount = useMemo(() => barCountForDuration(duration), [duration]);
  const scrollable = duration > LONG_AUDIO_SEC;

  useEffect(() => {
    const audio = new Audio(src);
    audio.preload = "metadata";
    audioRef.current = audio;

    const applyDuration = () => {
      let d = readDuration(audio);
      if (d <= 0 && audio.seekable.length > 0) {
        d = audio.seekable.end(audio.seekable.length - 1);
      }
      if (Number.isFinite(d) && d > 0) setDuration(d);
    };

    const onTime = () => setCurrent(audio.currentTime);
    const onEnd = () => {
      setPlaying(false);
      setCurrent(0);
    };

    audio.addEventListener("loadedmetadata", applyDuration);
    audio.addEventListener("durationchange", applyDuration);
    audio.addEventListener("loadeddata", applyDuration);
    audio.addEventListener("canplaythrough", applyDuration);
    audio.addEventListener("timeupdate", onTime);
    audio.addEventListener("ended", onEnd);
    applyDuration();

    return () => {
      audio.pause();
      audio.removeEventListener("loadedmetadata", applyDuration);
      audio.removeEventListener("durationchange", applyDuration);
      audio.removeEventListener("loadeddata", applyDuration);
      audio.removeEventListener("canplaythrough", applyDuration);
      audio.removeEventListener("timeupdate", onTime);
      audio.removeEventListener("ended", onEnd);
      audioRef.current = null;
    };
  }, [src]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = speed;
  }, [speed]);

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const tick = () => {
      const audio = audioRef.current;
      if (audio) setCurrent(audio.currentTime);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  useEffect(() => {
    const count = barCountForDuration(duration) || 24;
    let cancelled = false;
    setPeaksLoading(true);
    void decodePeaksFromAudio(src, count)
      .then(({ peaks, duration: decodedDuration }) => {
        if (cancelled) return;
        setBars(peaks);
        if (decodedDuration > 0) setDuration((current) => (current > 0 ? current : decodedDuration));
      })
      .catch(() => {
        if (!cancelled) setBars(seedBars(src, count));
      })
      .finally(() => {
        if (!cancelled) setPeaksLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [src, duration]);

  const togglePlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (playing) {
      audio.pause();
      setPlaying(false);
    } else {
      void audio.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
    }
  }, [playing]);

  const seek = useCallback(
    (value: number) => {
      const audio = audioRef.current;
      if (!audio || !duration) return;
      const t = Math.max(0, Math.min(value, duration));
      audio.currentTime = t;
      setCurrent(t);
    },
    [duration],
  );

  const pointerToTime = useCallback(
    (clientX: number) => {
      const el = waveRef.current;
      if (!el || !duration) return 0;
      const rect = el.getBoundingClientRect();
      const x = clientX - rect.left + el.scrollLeft;
      const width = scrollable ? el.scrollWidth : rect.width;
      const ratio = Math.max(0, Math.min(x / Math.max(width, 1), 1));
      return ratio * duration;
    },
    [duration, scrollable],
  );

  const progress = duration > 0 ? current / duration : 0;
  const displayDuration = duration > 0 ? duration : 0;
  const timeLabel = playing || current > 0
    ? formatPlaybackTime(current)
    : formatPlaybackTime(displayDuration);

  const playBtnClass = mine
    ? "bg-white text-hop-forest hover:bg-hop-mint"
    : "bg-hop-forest text-white hover:bg-hop-forest/90";
  const barPlayed = mine ? "bg-white" : "bg-hop-forest";
  const barUnplayed = mine ? "bg-white/35" : "bg-hop-forest/25";
  const barPartial = mine ? "bg-white/70" : "bg-hop-forest/55";
  const metaClass = mine ? "text-white/80" : "text-hop-slate";

  return (
    <div
      className={cn(
        "flex w-full min-w-[200px] max-w-[260px] items-center gap-2.5 py-0.5",
        className,
      )}
    >
      <button
        type="button"
        onClick={togglePlay}
        className={cn(
          "flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition active:scale-95",
          playBtnClass,
        )}
        aria-label={playing ? "Pause voice message" : "Play voice message"}
      >
        {playing ? <Pause className="h-4 w-4" /> : <Play className="ml-0.5 h-4 w-4 fill-current" />}
      </button>

      <div className="flex min-w-0 flex-1 flex-col justify-center gap-1">
        <div
          ref={waveRef}
          role="slider"
          tabIndex={0}
          aria-valuemin={0}
          aria-valuemax={displayDuration}
          aria-valuenow={current}
          aria-label="Voice message waveform"
          className={cn(
            "flex h-7 cursor-pointer items-end",
            scrollable ? "max-w-[160px] overflow-x-auto overflow-y-hidden hop-scrollbar-premium" : "w-full",
            peaksLoading && "opacity-60",
          )}
          onPointerDown={(e) => seek(pointerToTime(e.clientX))}
          onKeyDown={(e) => {
            if (!duration) return;
            if (e.key === "ArrowRight") {
              e.preventDefault();
              seek(Math.min(duration, current + 1));
            }
            if (e.key === "ArrowLeft") {
              e.preventDefault();
              seek(Math.max(0, current - 1));
            }
          }}
        >
          <div
            className="flex h-full w-full items-end"
            style={{
              gap: BAR_GAP_PX,
              minWidth: scrollable ? waveformInnerWidthPx(bars.length) : undefined,
            }}
          >
            {bars.map((h, i) => {
              const fill = Math.max(0, Math.min(1, progress * bars.length - i));
              return (
                <div
                  key={i}
                  className={cn(
                    "shrink-0 rounded-full transition-colors duration-75",
                    fill >= 1 ? barPlayed : fill > 0 ? barPartial : barUnplayed,
                  )}
                  style={{
                    width: BAR_WIDTH_PX,
                    height: `${Math.max(4, h * 24)}px`,
                  }}
                />
              );
            })}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 pr-0.5">
          <span className={cn("text-xs tabular-nums", metaClass)}>{timeLabel}</span>
          <button
            type="button"
            className={cn(
              "rounded px-1 py-0.5 text-xs font-semibold tabular-nums transition",
              metaClass,
              mine ? "hover:bg-white/10" : "hover:bg-hop-paper",
            )}
            onClick={() => setSpeedIdx((i) => (i + 1) % SPEEDS.length)}
            aria-label={`Playback speed ${speed}x`}
          >
            {speed}x
          </button>
        </div>
      </div>
    </div>
  );
}
