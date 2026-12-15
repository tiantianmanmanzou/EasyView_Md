/** Shared session signals for opening the text-box rich editor. */
const pendingContainerIds = new Set<string>();
const listeners = new Set<(containerId: string) => void>();
const commitListeners = new Set<() => void>();
let richTextEditing = false;

export function requestTextBoxRichEdit(containerId: string) {
  pendingContainerIds.add(containerId);
  listeners.forEach((listener) => listener(containerId));
}

export function consumeTextBoxRichEditRequest(containerId: string) {
  return pendingContainerIds.delete(containerId);
}

export function hasTextBoxRichEditRequest(containerId: string) {
  return pendingContainerIds.has(containerId);
}

export function subscribeTextBoxRichEditRequests(
  listener: (containerId: string) => void
) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Commit a currently active rich-text edit before an external canvas action. */
export function requestRichTextCommit() {
  commitListeners.forEach((listener) => listener());
}

export function subscribeRichTextCommitRequests(listener: () => void) {
  commitListeners.add(listener);
  return () => {
    commitListeners.delete(listener);
  };
}

export function setRichTextEditing(value: boolean) {
  richTextEditing = value;
}

export function isRichTextEditing() {
  return richTextEditing;
}
