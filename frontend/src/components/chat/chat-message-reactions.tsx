import { useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Smile, Users } from "lucide-react";
import { cn } from "@/lib/utils";

export const CHAT_REACTION_EMOJIS = ["👍", "❤️", "😂", "🎉", "🔥", "👀", "✅", "🙏", "😮", "💯", "😢", "👏"];

type Reaction = { userId: string; emoji: string; fullName?: string };

function aggregateReactions(reactions: Reaction[], meId: string) {
  const map = new Map<string, { emoji: string; count: number; mine: boolean; names: string[] }>();
  for (const r of reactions) {
    const row = map.get(r.emoji) ?? { emoji: r.emoji, count: 0, mine: false, names: [] };
    row.count += 1;
    if (r.userId === meId) row.mine = true;
    row.names.push(r.userId === meId ? "You" : (r.fullName ?? "Unknown"));
    map.set(r.emoji, row);
  }
  return [...map.values()];
}

function shouldOpenAbove(anchor: HTMLElement | null, panelHeight: number) {
  if (!anchor) return true;
  const rect = anchor.getBoundingClientRect();
  const spaceBelow = window.innerHeight - rect.bottom;
  const spaceAbove = rect.top;
  if (spaceBelow >= panelHeight + 12) return false;
  if (spaceAbove >= panelHeight + 12) return true;
  return spaceAbove >= spaceBelow;
}

type ChatMessageReactionsProps = {
  messageId: string;
  reactions: Reaction[];
  meId: string;
  onToggle: (messageId: string, emoji: string) => void;
  className?: string;
  align?: "start" | "end";
  /** Hide inline add button — picker opened from hover toolbar instead. */
  hideAddButton?: boolean;
  pickerOpen?: boolean;
  onPickerOpenChange?: (open: boolean) => void;
};

const PICKER_HEIGHT = 132;

export function ChatMessageReactions({
  messageId,
  reactions,
  meId,
  onToggle,
  className,
  align = "start",
  hideAddButton = false,
  pickerOpen: pickerOpenProp,
  onPickerOpenChange,
}: ChatMessageReactionsProps) {
  const pickerAnchorRef = useRef<HTMLDivElement>(null);
  const [pickerOpenInternal, setPickerOpenInternal] = useState(false);
  const [viewerEmoji, setViewerEmoji] = useState<string | null>(null);
  const [pickerAbove, setPickerAbove] = useState(true);

  const pickerOpen = pickerOpenProp ?? pickerOpenInternal;
  const setPickerOpen = onPickerOpenChange ?? setPickerOpenInternal;

  const grouped = useMemo(() => aggregateReactions(reactions, meId), [reactions, meId]);
  const panelAlign = align === "end" ? "right-0" : "left-0";

  function openPicker() {
    setPickerAbove(shouldOpenAbove(pickerAnchorRef.current, PICKER_HEIGHT));
    setViewerEmoji(null);
    setPickerOpen(true);
  }

  if (grouped.length === 0 && hideAddButton && !pickerOpen) return null;

  return (
    <div
      ref={pickerAnchorRef}
      className={cn(
        "relative flex flex-wrap items-center gap-1",
        align === "end" ? "justify-end" : "justify-start",
        className,
      )}
    >
      {grouped.map((row) => (
        <button
          key={row.emoji}
          type="button"
          title={row.names.join(", ")}
          onClick={() => setViewerEmoji((cur) => (cur === row.emoji ? null : row.emoji))}
          className={cn(
            "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs transition hover:scale-[1.03]",
            row.mine
              ? "border-hop-forest/25 bg-hop-mint/30 text-hop-forest shadow-sm"
              : "border-hop-ink/10 bg-hop-white text-hop-ink hover:bg-hop-paper",
          )}
        >
          <span className="text-sm leading-none">{row.emoji}</span>
          <span className="text-xs font-medium tabular-nums">{row.count}</span>
        </button>
      ))}

      {!hideAddButton ? (
        <button
          type="button"
          title="Add reaction"
          aria-label="Add reaction"
          onClick={openPicker}
          className={cn(
            "inline-flex h-6 w-6 items-center justify-center rounded-full border border-hop-ink/10 bg-hop-white text-hop-slate transition hover:bg-hop-paper hover:text-hop-ink",
            pickerOpen && "border-hop-forest/30 bg-hop-mint/40 text-hop-forest",
          )}
        >
          <Smile className="h-3.5 w-3.5" />
        </button>
      ) : null}

      <AnimatePresence>
        {viewerEmoji ? (
          <>
            <button
              type="button"
              className="fixed inset-0 z-30 cursor-default"
              aria-label="Close reaction viewer"
              onClick={() => setViewerEmoji(null)}
            />
            <motion.div
              initial={{ opacity: 0, y: 6, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6, scale: 0.96 }}
              transition={{ duration: 0.15 }}
              className={cn(
                "absolute bottom-full z-40 mb-1.5 w-52 overflow-hidden rounded-xl border border-hop-ink/10 bg-hop-white p-2 shadow-lg",
                panelAlign,
              )}
            >
              {(() => {
                const row = grouped.find((g) => g.emoji === viewerEmoji);
                if (!row) return null;
                return (
                  <>
                    <div className="mb-2 flex items-center gap-2 border-b border-hop-ink/10 pb-2">
                      <span className="text-lg">{row.emoji}</span>
                      <span className="flex items-center gap-1 text-xs text-hop-slate">
                        <Users className="h-3 w-3" />
                        {row.count} {row.count === 1 ? "person" : "people"}
                      </span>
                      <button
                        type="button"
                        className="ml-auto text-xs font-medium text-hop-forest hover:underline"
                        onClick={() => {
                          onToggle(messageId, row.emoji);
                          setViewerEmoji(null);
                        }}
                      >
                        {row.mine ? "Remove yours" : "Add yours"}
                      </button>
                    </div>
                    <ul className="max-h-36 space-y-0.5 overflow-y-auto">
                      {row.names.map((name, idx) => (
                        <li key={`${name}-${idx}`} className="rounded-lg px-2 py-1.5 text-xs text-hop-ink hover:bg-hop-paper">
                          {name}
                        </li>
                      ))}
                    </ul>
                  </>
                );
              })()}
            </motion.div>
          </>
        ) : null}
      </AnimatePresence>

      <AnimatePresence>
        {pickerOpen ? (
          <>
            <button
              type="button"
              className="fixed inset-0 z-30 cursor-default"
              aria-label="Close reactions"
              onClick={() => setPickerOpen(false)}
            />
            <motion.div
              initial={{ opacity: 0, y: pickerAbove ? 4 : -4, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: pickerAbove ? 4 : -4, scale: 0.96 }}
              transition={{ duration: 0.15 }}
              className={cn(
                "absolute z-40 grid w-[9.5rem] grid-cols-4 gap-0.5 rounded-xl border border-hop-ink/10 bg-hop-white p-1.5 shadow-lg",
                pickerAbove ? "bottom-full mb-1.5" : "top-full mt-1.5",
                panelAlign,
              )}
            >
              {CHAT_REACTION_EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-base transition hover:scale-110 hover:bg-hop-mint/30"
                  aria-label={`React with ${emoji}`}
                  onClick={() => {
                    onToggle(messageId, emoji);
                    setPickerOpen(false);
                  }}
                >
                  {emoji}
                </button>
              ))}
            </motion.div>
          </>
        ) : null}
      </AnimatePresence>
    </div>
  );
}