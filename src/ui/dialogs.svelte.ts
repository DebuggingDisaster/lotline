/** Bestätigungsdialog als Promise und kurze Hinweise mit optionaler Aktion. */

export interface ConfirmRequest {
  title: string;
  message: string;
  details?: string[];
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  /** Text, der zur Bestätigung eingetippt werden muss. */
  typeToConfirm?: string;
  resolve: (ok: boolean) => void;
}

export const dialogState = $state<{ confirm: ConfirmRequest | null }>({ confirm: null });

export function confirmDialog(req: Omit<ConfirmRequest, 'resolve'>): Promise<boolean> {
  return new Promise((resolve) => {
    dialogState.confirm?.resolve(false);
    dialogState.confirm = { ...req, resolve };
  });
}

export interface Toast {
  id: number;
  message: string;
  actionLabel?: string;
  action?: () => void | Promise<void>;
}

export const toastState = $state<{ toast: Toast | null }>({ toast: null });
let timer: ReturnType<typeof setTimeout> | undefined;
let seq = 0;

export function showToast(message: string, action?: { label: string; run: () => void | Promise<void> }, ms = 8000): void {
  clearTimeout(timer);
  seq += 1;
  toastState.toast = action ? { id: seq, message, actionLabel: action.label, action: action.run } : { id: seq, message };
  timer = setTimeout(() => (toastState.toast = null), ms);
}

export function dismissToast(): void {
  clearTimeout(timer);
  toastState.toast = null;
}

/** Läuft gerade eine Eingabe? Updates werden dann nicht angeboten. */
export const editState = $state({ dirty: false });
