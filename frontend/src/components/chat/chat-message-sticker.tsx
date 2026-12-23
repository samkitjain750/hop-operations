export function ChatMessageSticker({ metadata }: { metadata: Record<string, unknown> }) {
  const emoji = typeof metadata.emoji === "string" ? metadata.emoji : "✨";
  return (
    <span className="inline-flex text-5xl leading-none" role="img" aria-label="Sticker">
      {emoji}
    </span>
  );
}
