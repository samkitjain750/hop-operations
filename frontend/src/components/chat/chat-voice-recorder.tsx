import { useCallback, useEffect, useRef, useState } from "react";
import { Mic, Square, X } from "lucide-react";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";

type ChatVoiceRecorderProps = {
  disabled?: boolean;
  onRecorded: (file: File) => void;
  onError?: (message: string) => void;
  className?: string;
};

export function ChatVoiceRecorder({ disabled, onRecorded, onError, className }: ChatVoiceRecorderProps) {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [levels, setLevels] = useState<number[]>(() => Array(16).fill(0.15));
  const mediaRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number>(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const holdingRef = useRef(false);
  const discardRef = useRef(false);
  const audioCtxRef = useRef<AudioContext | null>(null);

  const cleanupStream = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    if (timerRef.current) clearInterval(timerRef.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    analyserRef.current = null;
    mediaRef.current = null;
    if (audioCtxRef.current) {
      void audioCtxRef.current.close();
      audioCtxRef.current = null;
    }
  }, []);

  const resetRecordingUi = useCallback(() => {
    setRecording(false);
    setSeconds(0);
    setLevels(Array(16).fill(0.15));
    holdingRef.current = false;
  }, []);

  useEffect(() => () => cleanupStream(), [cleanupStream]);

  const animateLevels = useCallback(() => {
    const analyser = analyserRef.current;
    if (!analyser) return;
    const data = new Uint8Array(analyser.frequencyBinCount);
    analyser.getByteFrequencyData(data);
    const step = Math.floor(data.length / 16);
    const next = Array.from({ length: 16 }, (_, i) => {
      const v = data[i * step] ?? 0;
      return 0.12 + (v / 255) * 0.88;
    });
    setLevels(next);
    rafRef.current = requestAnimationFrame(animateLevels);
  }, []);

  const stopRecording = useCallback((discard = false) => {
    discardRef.current = discard;
    if (!mediaRef.current || mediaRef.current.state === "inactive") {
      if (discard) {
        resetRecordingUi();
        cleanupStream();
      }
      return;
    }
    mediaRef.current.stop();
  }, [cleanupStream, resetRecordingUi]);

  const cancelRecording = useCallback(() => {
    stopRecording(true);
  }, [stopRecording]);

  const startRecording = useCallback(async () => {
    if (disabled || recording) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const ctx = new AudioContext();
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      source.connect(analyser);
      analyserRef.current = analyser;

      const mime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/webm")
          ? "audio/webm"
          : "audio/mp4";
      const recorder = new MediaRecorder(stream, { mimeType: mime });
      chunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size) chunksRef.current.push(e.data);
      };
      recorder.onstop = () => {
        const shouldDiscard = discardRef.current;
        discardRef.current = false;
        resetRecordingUi();
        if (!shouldDiscard) {
          const blob = new Blob(chunksRef.current, { type: mime });
          if (blob.size > 0) {
            const ext = mime.includes("webm") ? "webm" : "m4a";
            const file = new File([blob], `voice-${Date.now()}.${ext}`, { type: mime });
            onRecorded(file);
          }
        }
        cleanupStream();
      };
      recorder.start(200);
      mediaRef.current = recorder;
      setRecording(true);
      setSeconds(0);
      timerRef.current = setInterval(() => setSeconds((s) => s + 1), 1000);
      rafRef.current = requestAnimationFrame(animateLevels);
    } catch {
      cleanupStream();
      setRecording(false);
      onError?.("Microphone access denied or unavailable");
    }
  }, [animateLevels, cleanupStream, disabled, onError, onRecorded, recording, resetRecordingUi]);

  const onPointerDown = useCallback(
    (e: React.PointerEvent) => {
      e.preventDefault();
      holdingRef.current = true;
      void startRecording();
    },
    [startRecording],
  );

  const onPointerUp = useCallback(() => {
    if (!holdingRef.current) return;
    holdingRef.current = false;
    stopRecording(false);
  }, [stopRecording]);

  return (
    <div className={cn("flex shrink-0 items-center gap-2", className)}>
      {recording ? (
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          className="flex items-center gap-2 rounded-xl border border-rose-700/30 bg-rose-50 px-2 py-1"
        >
          <div className="flex h-6 items-end gap-0.5">
            {levels.map((h, i) => (
              <motion.div
                key={i}
                className="w-0.5 rounded-full bg-rose-600"
                animate={{ height: `${Math.max(4, h * 24)}px` }}
                transition={{ duration: 0.08 }}
              />
            ))}
          </div>
          <span className="text-xs font-medium tabular-nums text-rose-800">
            {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
          </span>
          <button
            type="button"
            className="rounded-full p-1 text-rose-800 transition hover:bg-rose-100"
            onClick={cancelRecording}
            aria-label="Cancel recording"
          >
            <X className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            className="rounded-full bg-rose-700 p-1 text-white transition hover:bg-rose-800"
            onClick={() => stopRecording(false)}
            aria-label="Stop and send recording"
          >
            <Square className="h-3.5 w-3.5 fill-current" />
          </button>
        </motion.div>
      ) : null}
      <button
        type="button"
        disabled={disabled}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerLeave={onPointerUp}
        onPointerCancel={onPointerUp}
        className={cn(
          "flex size-10 shrink-0 items-center justify-center rounded-lg transition select-none touch-none",
          recording
            ? "bg-rose-100 text-rose-800"
            : "text-chat-muted hover:bg-chat-hover hover:text-chat-fg",
          disabled && "pointer-events-none opacity-40",
        )}
        title="Hold to record voice note"
        aria-label="Hold to record voice note"
      >
        <Mic className="h-5 w-5" />
      </button>
    </div>
  );
}
