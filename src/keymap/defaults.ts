export type MarkBehavior = "extend" | "clear" | "cancel";

export interface KeyBinding {
  name: string;
  match: string;
  translate?: string;
  action?: "set-mark";
  markTranslate?: string;
  markBehavior?: MarkBehavior;
  allowWithoutContext?: boolean;
}

export const DEFAULT_BINDINGS: KeyBinding[] = [
  { name: "set-mark", match: "C-<space>", action: "set-mark" },
  { name: "delete-char", match: "C-d", translate: "<delete>" },
  { name: "delete-backward-char", match: "C-h", translate: "<backspace>" },
  { name: "kill-word", match: "M-d", translate: "S-C-<right> C-x" },
  {
    name: "move-beginning-of-line",
    match: "C-a",
    translate: "<home>",
    markTranslate: "S-<home>",
    markBehavior: "extend",
  },
  {
    name: "move-end-of-line",
    match: "C-e",
    translate: "<end>",
    markTranslate: "S-<end>",
    markBehavior: "extend",
  },
  {
    name: "forward-char",
    match: "C-f",
    translate: "<right>",
    markTranslate: "S-<right>",
    markBehavior: "extend",
  },
  {
    name: "backward-char",
    match: "C-b",
    translate: "<left>",
    markTranslate: "S-<left>",
    markBehavior: "extend",
  },
  {
    name: "forward-word",
    match: "M-f",
    translate: "C-<right>",
    markTranslate: "S-C-<right>",
    markBehavior: "extend",
  },
  {
    name: "backward-word",
    match: "M-b",
    translate: "C-<left>",
    markTranslate: "S-C-<left>",
    markBehavior: "extend",
  },
  {
    name: "previous-line",
    match: "C-p",
    translate: "<up>",
    markTranslate: "S-<up>",
    markBehavior: "extend",
  },
  {
    name: "next-line",
    match: "C-n",
    translate: "<down>",
    markTranslate: "S-<down>",
    markBehavior: "extend",
  },
  { name: "kill-line", match: "C-k", translate: "S-<end> C-x" },
  { name: "yank", match: "C-y", translate: "C-v" },
  { name: "kill-region", match: "C-w", translate: "C-x" },
  { name: "kill-ring-save", match: "M-w", translate: "C-c" },
  { name: "undo", match: "C-/", translate: "C-z" },
  {
    name: "keyboard-quit",
    match: "C-g",
    translate: "<escape>",
    markTranslate: "<right>",
    markBehavior: "cancel",
    allowWithoutContext: true,
  },
  {
    name: "beginning-of-buffer",
    match: "M-S-,",
    translate: "C-a <left>",
    markTranslate: "S-C-<home>",
    markBehavior: "extend",
  },
  {
    name: "end-of-buffer",
    match: "M-S-.",
    translate: "C-a <right>",
    markTranslate: "S-C-<end>",
    markBehavior: "extend",
  },
  { name: "newline", match: "C-m", translate: "RET" },
  {
    name: "regular-find",
    match: "M-C-f",
    translate: "C-f",
    allowWithoutContext: true,
  },
  {
    name: "regular-select-all",
    match: "M-C-a",
    translate: "C-a",
    allowWithoutContext: true,
  },
];
