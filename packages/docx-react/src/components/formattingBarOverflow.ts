/**
 * Formatting-bar overflow: hide groups from right to left (visual order) into a ··· menu
 * until the strip fits. No pinned trailing chrome — everything participates.
 */

export interface FormattingBarOverflowGroup {
  id: string;
  /** Kept for call-site compatibility; RTL fit uses visual order, not this field. */
  priority?: number;
}

const MORE_BTN_WIDTH = 32;
const GROUP_GAP = 2;

function contentWidth(
  groups: Array<{ id: string; width: number }>,
  hidden: ReadonlySet<string>,
): number {
  const visible = groups.filter((g) => !hidden.has(g.id));
  if (!visible.length) return hidden.size ? MORE_BTN_WIDTH : 0;
  const tools = visible.reduce((sum, g) => sum + g.width, 0);
  const gaps = GROUP_GAP * Math.max(0, visible.length - 1);
  const more = hidden.size ? MORE_BTN_WIDTH + GROUP_GAP : 0;
  return tools + gaps + more;
}

/**
 * `groups` must be left-to-right visual order. Hides from the rightmost group first.
 */
export function pickOverflowGroupIds(
  availableWidth: number,
  groups: Array<FormattingBarOverflowGroup & { width: number }>,
): string[] {
  if (availableWidth <= 0 || groups.length === 0) return [];
  const hidden = new Set<string>();
  if (contentWidth(groups, hidden) <= availableWidth) return [];

  // Right → left: walk the visual list backwards.
  for (let i = groups.length - 1; i >= 0; i -= 1) {
    const id = groups[i]?.id;
    if (!id) continue;
    hidden.add(id);
    if (contentWidth(groups, hidden) <= availableWidth) break;
  }
  return Array.from(hidden);
}
