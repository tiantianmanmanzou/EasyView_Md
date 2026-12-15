import type { CSSProperties } from "react";

type ComponentPanelToggleProps = {
  collapsed: boolean;
  onToggle: () => void;
  className?: string;
  style?: CSSProperties;
};

export function ComponentPanelToggle({
  collapsed,
  onToggle,
  className = "",
  style,
}: ComponentPanelToggleProps) {
  return (
    <button
      type="button"
      className={`component-panel-toggle ${className}`}
      style={style}
      aria-label={collapsed ? "向左展开组件面板" : "向左收起组件面板"}
      title={collapsed ? "展开右侧面板" : "收起右侧面板"}
      onPointerDown={(event) => {
        event.preventDefault();
        event.stopPropagation();
      }}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onToggle();
      }}
    >
      <svg aria-hidden="true" viewBox="0 0 16 16" fill="none">
        <path
          d={collapsed ? "m6 3 5 5-5 5" : "m10 3-5 5 5 5"}
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  );
}
