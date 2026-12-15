type ComponentElement = {
  id: string;
  groupIds?: readonly string[];
  customData?: Record<string, unknown>;
  [key: string]: unknown;
};

type ComponentKind = "form" | "table";

function getComponentDescriptor(element: ComponentElement): {
  kind: ComponentKind;
  id: string;
} | null {
  const data = element.customData;
  if (data?.isForm === true && typeof data.formId === "string") {
    return { kind: "form", id: data.formId };
  }

  const isTableElement =
    data?.isTableCell === true ||
    data?.isTableChrome === true ||
    data?.isTableActionButton === true ||
    data?.isTablePageTitle === true;
  if (isTableElement && typeof data?.tableId === "string") {
    return { kind: "table", id: data.tableId };
  }
  return null;
}

function createComponentId(kind: ComponentKind) {
  return `${kind}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * Native duplication regenerates Excalidraw element and group IDs, but custom
 * business metadata is intentionally copied verbatim. Give every duplicated
 * form/table a fresh business ID so their property panels never query both
 * the source component and its copy as one component.
 */
export function remapDuplicatedComponentIds(
  nextElements: readonly ComponentElement[],
  previousElements: readonly ComponentElement[]
) {
  const existingIds = new Set(previousElements.map((element) => element.id));
  const duplicatedIds = new Set(
    nextElements
      .filter((element) => !existingIds.has(element.id))
      .map((element) => element.id)
  );
  const componentIds = new Map<string, string>();
  const groupIds = new Map<string, string>();

  for (const element of nextElements) {
    if (!duplicatedIds.has(element.id)) {
      continue;
    }
    const descriptor = getComponentDescriptor(element);
    if (!descriptor) {
      continue;
    }

    const key = `${descriptor.kind}:${descriptor.id}`;
    let nextId = componentIds.get(key);
    if (!nextId) {
      nextId = createComponentId(descriptor.kind);
      componentIds.set(key, nextId);
    }
    for (const groupId of element.groupIds ?? []) {
      if (!groupIds.has(groupId)) {
        groupIds.set(groupId, `${descriptor.kind}_group_${nextId}`);
      }
    }
  }

  if (componentIds.size === 0) {
    return nextElements as ComponentElement[];
  }

  return nextElements.map((element) => {
    if (!duplicatedIds.has(element.id)) {
      return element;
    }
    const descriptor = getComponentDescriptor(element);
    const nextId = descriptor
      ? componentIds.get(`${descriptor.kind}:${descriptor.id}`)
      : undefined;
    const nextGroupIds = element.groupIds?.map(
      (groupId) => groupIds.get(groupId) ?? groupId
    );

    if (!nextId && !nextGroupIds) {
      return element;
    }
    return {
      ...element,
      ...(nextGroupIds ? { groupIds: nextGroupIds } : {}),
      ...(nextId && descriptor
        ? {
            customData: {
              ...element.customData,
              [descriptor.kind === "form" ? "formId" : "tableId"]: nextId,
            },
          }
        : {}),
    };
  });
}
