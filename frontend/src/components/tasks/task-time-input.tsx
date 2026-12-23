import { useEffect, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { formatMinutes } from "@/components/tasks/task-subtasks-panel";
import { cn } from "@/lib/utils";

type Props = {
  taskId: string;
  minutes: number;
  onSave: (taskId: string, minutes: number) => Promise<void>;
  className?: string;
};

export function TaskTimeInput({ taskId, minutes, onSave, className }: Props) {
  const [draft, setDraft] = useState(String(minutes));
  const [saving, setSaving] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSavedRef = useRef(minutes);

  useEffect(() => {
    setDraft(String(minutes));
    lastSavedRef.current = minutes;
  }, [minutes, taskId]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  async function persist(value: number) {
    if (value === lastSavedRef.current) return;
    setSaving(true);
    try {
      await onSave(taskId, value);
      lastSavedRef.current = value;
    } finally {
      setSaving(false);
    }
  }

  function scheduleSave(raw: string) {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      const value = Math.max(0, Math.round(Number(raw) || 0));
      void persist(value);
    }, 450);
  }

  return (
    <div className={cn("flex items-center gap-1", className)}>
      <Input
        type="number"
        min={0}
        step={5}
        aria-label="Time taken in minutes"
        value={draft}
        onChange={(e) => {
          const next = e.target.value;
          setDraft(next);
          scheduleSave(next);
        }}
        onBlur={() => {
          if (timerRef.current) clearTimeout(timerRef.current);
          const value = Math.max(0, Math.round(Number(draft) || 0));
          setDraft(String(value));
          void persist(value);
        }}
        className="h-8 w-[4.5rem] px-1.5 text-xs tabular-nums"
      />
      <span className="text-xs text-hop-slate">min</span>
      {saving ? <span className="text-xs text-hop-slate">…</span> : null}
    </div>
  );
}

type SubtaskTimeProps = {
  subtaskId: string;
  minutes: number;
  onSave: (subtaskId: string, minutes: number) => Promise<void>;
  className?: string;
};

export function SubtaskTimeInput({ subtaskId, minutes, onSave, className }: SubtaskTimeProps) {
  const [draft, setDraft] = useState(String(minutes));
  const [saving, setSaving] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSavedRef = useRef(minutes);

  useEffect(() => {
    setDraft(String(minutes));
    lastSavedRef.current = minutes;
  }, [minutes, subtaskId]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  async function persist(value: number) {
    if (value === lastSavedRef.current) return;
    setSaving(true);
    try {
      await onSave(subtaskId, value);
      lastSavedRef.current = value;
    } finally {
      setSaving(false);
    }
  }

  function scheduleSave(raw: string) {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      const value = Math.max(0, Math.round(Number(raw) || 0));
      void persist(value);
    }, 450);
  }

  return (
    <div className={cn("flex items-center gap-1", className)}>
      <Input
        type="number"
        min={0}
        step={5}
        aria-label="Subtask time in minutes"
        value={draft}
        onChange={(e) => {
          const next = e.target.value;
          setDraft(next);
          scheduleSave(next);
        }}
        onBlur={() => {
          if (timerRef.current) clearTimeout(timerRef.current);
          const value = Math.max(0, Math.round(Number(draft) || 0));
          setDraft(String(value));
          void persist(value);
        }}
        className="h-8 w-[4.5rem] border-hop-ink/12 bg-hop-white px-1.5 text-xs tabular-nums"
      />
      <span className="text-xs text-hop-slate">min</span>
      {saving ? <span className="text-xs text-hop-slate">…</span> : null}
    </div>
  );
}

export { formatMinutes };
