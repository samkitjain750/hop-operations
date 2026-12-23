/** Readable urgency / deadline tones tones. */
export function deadlineTone(kind: "none" | "overdue" | "today" | "soon" | "ok") {
  switch (kind) {
    case "overdue":
      return "text-hop-press";
    case "today":
    case "soon":
      return "text-hop-press/90";
    case "ok":
      return "text-hop-forest";
    default:
      return "text-hop-slate";
  }
}

export function moneyTone(kind: "income" | "expense" | "positive" | "negative") {
  switch (kind) {
    case "income":
    case "positive":
      return "text-hop-forest";
    case "expense":
    case "negative":
      return "text-hop-press";
  }
}

export function alertTextTone(kind: "error" | "success" | "warning" | "info") {
  switch (kind) {
    case "error":
      return "text-rose-700";
    case "success":
      return "text-hop-forest";
    case "warning":
      return "text-hop-press";
    case "info":
      return "text-hop-forest";
  }
}
