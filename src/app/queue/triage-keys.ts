// ABOUTME: Maps a key press in the easy-win lane to a triage action (move, toggle, research) or null for "not ours".
// ABOUTME: Pure; modifier combinations stay with the browser, because research spends metered quota.
export type TriageAction = "next" | "previous" | "toggle" | "research";

/** What holds focus: the candidate row itself, its checkbox, or another control (link, button). */
export type TriageFocus = "row" | "checkbox" | "control";

export interface TriageKeyPress {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  repeat: boolean;
}

export function triageAction(press: TriageKeyPress, focus: TriageFocus): TriageAction | null {
  if (press.ctrlKey || press.metaKey || press.altKey) return null;
  // Links and buttons handle their own keys — Enter on an in-row Wikipedia link must follow the link.
  if (focus === "control") return null;

  switch (press.key) {
    case "ArrowDown":
    case "j":
      return "next";
    case "ArrowUp":
    case "k":
      return "previous";
    case " ":
    case "Enter":
      // A checkbox toggles itself natively, so handling the key here would toggle twice.
      return focus === "checkbox" || press.repeat ? null : "toggle";
    case "r":
    case "R":
      return press.repeat ? null : "research";
    default:
      return null;
  }
}
