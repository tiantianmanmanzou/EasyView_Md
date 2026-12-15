export type GroupedElement = {
  groupIds?: readonly string[];
};

export function getSelectedGroupIds(
  selectedGroupIds?: Record<string, boolean>
): string[] {
  return Object.entries(selectedGroupIds || {})
    .filter(([, selected]) => selected)
    .map(([groupId]) => groupId);
}

export function isElementInSelectedGroup(
  element: GroupedElement,
  selectedGroupIds: readonly string[]
) {
  return (
    selectedGroupIds.length === 0 ||
    selectedGroupIds.some((groupId) => element.groupIds?.includes(groupId))
  );
}
