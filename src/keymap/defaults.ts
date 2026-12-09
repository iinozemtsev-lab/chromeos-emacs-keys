export interface KeyBinding {
  name: string;
  match: string;
  translate?: string;
  action?: "prefix-popup";
  allowWithoutContext?: boolean;
}

export const DEFAULT_BINDINGS: KeyBinding[] = [
  { name: "delete-char", match: "C-d", translate: "<delete>" },
  { name: "delete-backward-char", match: "C-h", translate: "<backspace>" },
  { name: "kill-word", match: "M-d", translate: "S-C-<right> C-x" },
  { name: "move-beginning-of-line", match: "C-a", translate: "<home>" },
  { name: "move-end-of-line", match: "C-e", translate: "<end>" },
  { name: "forward-char", match: "C-f", translate: "<right>" },
  { name: "backward-char", match: "C-b", translate: "<left>" },
  { name: "forward-word", match: "M-f", translate: "C-<right>" },
  { name: "backward-word", match: "M-b", translate: "C-<left>" },
  { name: "previous-line", match: "C-p", translate: "<up>" },
  { name: "next-line", match: "C-n", translate: "<down>" },
  { name: "kill-line", match: "C-k", translate: "S-<end> C-x" },
  { name: "yank", match: "C-y", translate: "C-v" },
  { name: "kill-region", match: "C-w", translate: "C-x" },
  { name: "kill-ring-save", match: "M-w", translate: "C-c" },
  { name: "undo", match: "C-/", translate: "C-z" },
  {
    name: "keyboard-quit",
    match: "C-g",
    translate: "<escape>",
    allowWithoutContext: true,
  },
  { name: "beginning-of-buffer", match: "M-S-,", translate: "C-a <left>" },
  { name: "end-of-buffer", match: "M-S-.", translate: "C-a <right>" },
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
  {
    name: "prefix-command",
    match: "C-S-x",
    action: "prefix-popup",
  },
];
