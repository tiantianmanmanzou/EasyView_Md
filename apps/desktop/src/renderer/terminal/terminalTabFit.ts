export const TERMINAL_FIT_MIN_PX = 40;

export interface TerminalFitBox {
  id: string;
  width: number;
  height: number;
}

export interface TerminalFitPlan {
  fitNow: string[];
  deferred: string[];
}

export function canMeasureTerminalBox(width: number, height: number): boolean {
  return width >= TERMINAL_FIT_MIN_PX && height >= TERMINAL_FIT_MIN_PX;
}

/** Fit every live tab that can be measured; hidden tabs wait until they can be measured. */
export function planTerminalTabFits(panelVisible: boolean, tabs: readonly TerminalFitBox[]): TerminalFitPlan {
  const fitNow: string[] = [];
  const deferred: string[] = [];
  if (!panelVisible) {
    return { fitNow, deferred: tabs.map((tab) => tab.id) };
  }
  for (const tab of tabs) {
    if (canMeasureTerminalBox(tab.width, tab.height)) fitNow.push(tab.id);
    else deferred.push(tab.id);
  }
  return { fitNow, deferred };
}
