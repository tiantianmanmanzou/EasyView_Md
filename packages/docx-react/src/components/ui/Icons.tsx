/**
 * Inline SVG Icons
 *
 * Formatting-bar glyphs match EasyView Excel toolbar: 24×24 outline strokes
 * (same paths as preview-ui SPREADSHEET_TOOLBAR_ICONS). Other surfaces still use
 * Material Symbols (viewBox 0 -960 960 960, filled).
 */

import type { CSSProperties } from 'react';

export interface IconProps {
  size?: number;
  className?: string;
  style?: CSSProperties;
}

const defaultSize = 20;
/** Matches Excel / document toolbar control icon box. */
const outlineDefaultSize = 16;

// SVG wrapper for Material Symbols (viewBox 0 -960 960 960)
function SvgIcon({
  size = defaultSize,
  className = '',
  style,
  children,
}: IconProps & { children: React.ReactNode }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 -960 960 960"
      fill="currentColor"
      className={className}
      style={{ display: 'inline-flex', flexShrink: 0, ...style }}
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

/** Excel-matched outline icon (24×24, 1.5 stroke → ~1.5px at 16px box). */
function OutlineSvgIcon({
  size = outlineDefaultSize,
  className = '',
  style,
  children,
}: IconProps & { children: React.ReactNode }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      style={{ display: 'inline-flex', flexShrink: 0, ...style }}
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

// ============================================================================
// TOOLBAR ICONS (outline — align with Excel x-spreadsheet glyphs)
// ============================================================================

export function IconUndo(props: IconProps) {
  return (
    <OutlineSvgIcon {...props}>
      <path d="M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
    </OutlineSvgIcon>
  );
}

export function IconRedo(props: IconProps) {
  return (
    <OutlineSvgIcon {...props}>
      <path d="m15 14 5-5-5-5M20 9H9.5a5.5 5.5 0 0 0 0 11H13" />
    </OutlineSvgIcon>
  );
}

export function IconPrint(props: IconProps) {
  return (
    <OutlineSvgIcon {...props}>
      <path d="M7 9V4h10v5M6 17H4.5A1.5 1.5 0 0 1 3 15.5v-5A1.5 1.5 0 0 1 4.5 9h15a1.5 1.5 0 0 1 1.5 1.5v5a1.5 1.5 0 0 1-1.5 1.5H18M7 14h10v6H7z" />
    </OutlineSvgIcon>
  );
}

export function IconFileDownload(props: IconProps) {
  return (
    <OutlineSvgIcon {...props}>
      <path d="M12 4v11M7 10l5 5 5-5M5 20h14" />
    </OutlineSvgIcon>
  );
}

export function IconFileUpload(props: IconProps) {
  return (
    <OutlineSvgIcon {...props}>
      <path d="M12 20V9M7 14l5-5 5 5M5 4h14" />
    </OutlineSvgIcon>
  );
}

export function IconBold(props: IconProps) {
  return (
    <OutlineSvgIcon {...props}>
      <path d="M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z" />
    </OutlineSvgIcon>
  );
}

export function IconItalic(props: IconProps) {
  return (
    <OutlineSvgIcon {...props}>
      <path d="M19 4h-9M14 20H5M15 4 9 20" />
    </OutlineSvgIcon>
  );
}

export function IconUnderline(props: IconProps) {
  return (
    <OutlineSvgIcon {...props}>
      <path d="M7 4v6a5 5 0 0 0 10 0V4M5 20h14" />
    </OutlineSvgIcon>
  );
}

export function IconStrikethrough(props: IconProps) {
  return (
    <OutlineSvgIcon {...props}>
      <path d="M16 6.5C15.3 5 13.8 4 12 4c-2.5 0-4.5 1.5-4.5 3.8 0 1.4.8 2.5 2.4 3.2M4 12h16M8 17c.7 1.8 2.3 3 4.3 3 2.6 0 4.7-1.6 4.7-3.8 0-.8-.2-1.5-.7-2.2" />
    </OutlineSvgIcon>
  );
}

export function IconSuperscript(props: IconProps) {
  return (
    <OutlineSvgIcon {...props}>
      <path d="M5 20 12 4l7 16M8.5 13h7" />
      <path d="M17 4h4v1.2l-2.2 2.6H21V9h-4V7.8l2.2-2.6H17V4z" />
    </OutlineSvgIcon>
  );
}

export function IconSubscript(props: IconProps) {
  return (
    <OutlineSvgIcon {...props}>
      <path d="M5 20 12 4l7 16M8.5 13h7" />
      <path d="M17 15h4v1.2l-2.2 2.6H21V20h-4v-1.2l2.2-2.6H17V15z" />
    </OutlineSvgIcon>
  );
}

export function IconLink(props: IconProps) {
  return (
    <OutlineSvgIcon {...props}>
      <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
    </OutlineSvgIcon>
  );
}

export function IconFormatClear(props: IconProps) {
  return (
    <OutlineSvgIcon {...props}>
      <path d="M5 7V5h12v2M11 5 8 19M14 14l6 6M20 14l-6 6" />
    </OutlineSvgIcon>
  );
}

export function IconAlignLeft(props: IconProps) {
  return (
    <OutlineSvgIcon {...props}>
      <path d="M4 6h16M4 10h10M4 14h16M4 18h10" />
    </OutlineSvgIcon>
  );
}

export function IconAlignCenter(props: IconProps) {
  return (
    <OutlineSvgIcon {...props}>
      <path d="M4 6h16M7 10h10M4 14h16M7 18h10" />
    </OutlineSvgIcon>
  );
}

export function IconAlignRight(props: IconProps) {
  return (
    <OutlineSvgIcon {...props}>
      <path d="M4 6h16M10 10h10M4 14h16M10 18h10" />
    </OutlineSvgIcon>
  );
}

export function IconAlignJustify(props: IconProps) {
  return (
    <OutlineSvgIcon {...props}>
      <path d="M4 6h16M4 10h16M4 14h16M4 18h16" />
    </OutlineSvgIcon>
  );
}

export function IconLineSpacing(props: IconProps) {
  return (
    <OutlineSvgIcon {...props}>
      <path d="M6 7V4m0 0L4 5.5M6 4l2 1.5M6 17v3m0 0 2-1.5M6 20l-2-1.5M11 6h9M11 12h9M11 18h9" />
    </OutlineSvgIcon>
  );
}

export function IconListBulleted(props: IconProps) {
  return (
    <OutlineSvgIcon {...props}>
      <circle cx="5" cy="7" r="1.25" fill="currentColor" stroke="none" />
      <circle cx="5" cy="12" r="1.25" fill="currentColor" stroke="none" />
      <circle cx="5" cy="17" r="1.25" fill="currentColor" stroke="none" />
      <path d="M9 7h11M9 12h11M9 17h11" />
    </OutlineSvgIcon>
  );
}

export function IconListNumbered(props: IconProps) {
  return (
    <OutlineSvgIcon {...props}>
      <path d="M4 6h2M5 6v4M4 16h3M4 18h3M4 14h2.5L4 16M9 7h11M9 12h11M9 17h11" />
    </OutlineSvgIcon>
  );
}

export function IconIndentIncrease(props: IconProps) {
  return (
    <OutlineSvgIcon {...props}>
      <path d="M4 6h16M12 10h8M12 14h8M4 18h16M4 9l3 3-3 3" />
    </OutlineSvgIcon>
  );
}

export function IconIndentDecrease(props: IconProps) {
  return (
    <OutlineSvgIcon {...props}>
      <path d="M4 6h16M12 10h8M12 14h8M4 18h16M7 9 4 12l3 3" />
    </OutlineSvgIcon>
  );
}

export function IconTextColor(props: IconProps) {
  return (
    <OutlineSvgIcon {...props}>
      <path d="M6 20 12 4l6 16M8.3 14h7.4" />
      <path d="M5 21h14" strokeWidth={2.5} />
    </OutlineSvgIcon>
  );
}

export function IconHighlight(props: IconProps) {
  return (
    <OutlineSvgIcon {...props}>
      <path d="m18 11-7-7-7.5 7.5a2 2 0 0 0 0 2.8l4.2 4.2a2 2 0 0 0 2.8 0zM6 3l4 4M3 12.5h14.5M20.5 15.5s-1.5 1.8-1.5 2.8a1.5 1.5 0 0 0 3 0c0-1-1.5-2.8-1.5-2.8z" />
    </OutlineSvgIcon>
  );
}

export function IconColorReset(props: IconProps) {
  return (
    <OutlineSvgIcon {...props}>
      <path d="M5 7V5h12v2M11 5 8 19M14 14l6 6M20 14l-6 6" />
    </OutlineSvgIcon>
  );
}

export function IconDropdown(props: IconProps) {
  return (
    <OutlineSvgIcon {...props}>
      <path d="m8 10 4 4 4-4" />
    </OutlineSvgIcon>
  );
}

// ============================================================================
// TABLE ICONS
// ============================================================================

export function IconTable(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M200-120q-33 0-56.5-23.5T120-200v-560q0-33 23.5-56.5T200-840h560q33 0 56.5 23.5T840-760v560q0 33-23.5 56.5T760-120H200Zm240-240H200v160h240v-160Zm80 0v160h240v-160H520Zm-80-80v-160H200v160h240Zm80 0h240v-160H520v160ZM200-680h560v-80H200v80Z" />
    </SvgIcon>
  );
}

export function IconTableChart(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M760-120H200q-33 0-56.5-23.5T120-200v-560q0-33 23.5-56.5T200-840h560q33 0 56.5 23.5T840-760v560q0 33-23.5 56.5T760-120ZM200-640h560v-120H200v120Zm100 80H200v360h100v-360Zm360 0v360h100v-360H660Zm-80 0H380v360h200v-360Z" />
    </SvgIcon>
  );
}

export function IconGridOn(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M200-120q-33 0-56.5-23.5T120-200v-560q0-33 23.5-56.5T200-840h560q33 0 56.5 23.5T840-760v560q0 33-23.5 56.5T760-120H200Zm0-80h133v-133H200v133Zm213 0h134v-133H413v133Zm214 0h133v-133H627v133ZM200-413h133v-134H200v134Zm213 0h134v-134H413v134Zm214 0h133v-134H627v134ZM200-627h133v-133H200v133Zm213 0h134v-133H413v133Zm214 0h133v-133H627v133Z" />
    </SvgIcon>
  );
}

export function IconTableRows(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M760-200v-120H200v120h560Zm0-200v-160H200v160h560Zm0-240v-120H200v120h560ZM200-120q-33 0-56.5-23.5T120-200v-560q0-33 23.5-56.5T200-840h560q33 0 56.5 23.5T840-760v560q0 33-23.5 56.5T760-120H200Z" />
    </SvgIcon>
  );
}

export function IconViewColumn(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M121-280v-400q0-33 23.5-56.5T201-760h559q33 0 56.5 23.5T840-680v400q0 33-23.5 56.5T760-200H201q-33 0-56.5-23.5T121-280Zm79 0h133v-400H200v400Zm213 0h133v-400H413v400Zm213 0h133v-400H626v400Z" />
    </SvgIcon>
  );
}

export function IconBorderAll(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M120-120v-720h720v720H120Zm640-80v-240H520v240h240Zm0-560H520v240h240v-240Zm-560 0v240h240v-240H200Zm0 560h240v-240H200v240Z" />
    </SvgIcon>
  );
}

export function IconBorderOuter(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M200-200h560v-560H200v560Zm-80 80v-720h720v720H120Zm160-320v-80h80v80h-80Zm160 160v-80h80v80h-80Zm0-160v-80h80v80h-80Zm0-160v-80h80v80h-80Zm160 160v-80h80v80h-80Z" />
    </SvgIcon>
  );
}

export function IconBorderInner(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M120-120v-80h80v80h-80Zm0-160v-80h80v80h-80Zm0-320v-80h80v80h-80Zm0-160v-80h80v80h-80Zm160 640v-80h80v80h-80Zm0-640v-80h80v80h-80Zm320 640v-80h80v80h-80Zm160 0v-80h80v80h-80Zm0-160v-80h80v80h-80Zm0-320v-80h80v80h-80Zm0-160v-80h80v80h-80Zm-160 0v-80h80v80h-80ZM440-120v-320H120v-80h320v-320h80v320h320v80H520v320h-80Z" />
    </SvgIcon>
  );
}

export function IconBorderClear(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M120-120v-80h80v80h-80Zm0-160v-80h80v80h-80Zm0-160v-80h80v80h-80Zm0-160v-80h80v80h-80Zm0-160v-80h80v80h-80Zm160 640v-80h80v80h-80Zm0-320v-80h80v80h-80Zm0-320v-80h80v80h-80Zm160 640v-80h80v80h-80Zm0-160v-80h80v80h-80Zm0-160v-80h80v80h-80Zm0-160v-80h80v80h-80Zm0-160v-80h80v80h-80Zm160 640v-80h80v80h-80Zm0-320v-80h80v80h-80Zm0-320v-80h80v80h-80Zm160 640v-80h80v80h-80Zm0-160v-80h80v80h-80Zm0-160v-80h80v80h-80Zm0-160v-80h80v80h-80Zm0-160v-80h80v80h-80Z" />
    </SvgIcon>
  );
}

export function IconAdd(props: IconProps) {
  return (
    <OutlineSvgIcon {...props}>
      <path d="M12 5v14M5 12h14" />
    </OutlineSvgIcon>
  );
}

export function IconRemove(props: IconProps) {
  return (
    <OutlineSvgIcon {...props}>
      <path d="M5 12h14" />
    </OutlineSvgIcon>
  );
}

export function IconDelete(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M280-120q-33 0-56.5-23.5T200-200v-520h-40v-80h200v-40h240v40h200v80h-40v520q0 33-23.5 56.5T680-120H280Zm400-600H280v520h400v-520ZM360-280h80v-360h-80v360Zm160 0h80v-360h-80v360ZM280-720v520-520Z" />
    </SvgIcon>
  );
}

export function IconDeleteSweep(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M600-240v-80h160v80H600Zm0-320v-80h280v80H600Zm0 160v-80h240v80H600ZM120-640H80v-80h160v-60h160v60h160v80h-40v360q0 33-23.5 56.5T440-200H200q-33 0-56.5-23.5T120-280v-360Zm80 0v360h240v-360H200Zm0 0v360-360Z" />
    </SvgIcon>
  );
}

export function IconMerge(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="m296-160-56-56 200-200v-269L337-582l-57-57 200-200 201 201-57 57-104-104v301L296-160Zm368 1L536-286l57-57 127 128-56 56Z" />
    </SvgIcon>
  );
}

export function IconSplit(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M440-160v-304L240-664v104h-80v-240h240v80H296l224 224v336h-80Zm154-376-58-58 128-126H560v-80h240v240h-80v-104L594-536Z" />
    </SvgIcon>
  );
}

export function IconDragIndicator(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M360-160q-33 0-56.5-23.5T280-240q0-33 23.5-56.5T360-320q33 0 56.5 23.5T440-240q0 33-23.5 56.5T360-160Zm240 0q-33 0-56.5-23.5T520-240q0-33 23.5-56.5T600-320q33 0 56.5 23.5T680-240q0 33-23.5 56.5T600-160ZM360-400q-33 0-56.5-23.5T280-480q0-33 23.5-56.5T360-560q33 0 56.5 23.5T440-480q0 33-23.5 56.5T360-400Zm240 0q-33 0-56.5-23.5T520-480q0-33 23.5-56.5T600-560q33 0 56.5 23.5T680-480q0 33-23.5 56.5T600-400ZM360-640q-33 0-56.5-23.5T280-720q0-33 23.5-56.5T360-800q33 0 56.5 23.5T440-720q0 33-23.5 56.5T360-640Zm240 0q-33 0-56.5-23.5T520-720q0-33 23.5-56.5T600-800q33 0 56.5 23.5T680-720q0 33-23.5 56.5T600-640Z" />
    </SvgIcon>
  );
}

// ============================================================================
// IMAGE TOOLBAR ICONS
// ============================================================================

export function IconImage(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M200-120q-33 0-56.5-23.5T120-200v-560q0-33 23.5-56.5T200-840h560q33 0 56.5 23.5T840-760v560q0 33-23.5 56.5T760-120H200Zm0-80h560v-560H200v560Zm40-80h480L570-480 450-320l-90-120-120 160Zm-40 80v-560 560Z" />
    </SvgIcon>
  );
}

export function IconFormatImageLeft(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M120-280v-400h400v400H120Zm80-80h240v-240H200v240Zm-80-400v-80h720v80H120Zm480 160v-80h240v80H600Zm0 160v-80h240v80H600Zm0 160v-80h240v80H600ZM120-120v-80h720v80H120Z" />
    </SvgIcon>
  );
}

export function IconFormatImageRight(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M440-280v-400h400v400H440Zm80-80h240v-240H520v240ZM120-120v-80h720v80H120Zm0-160v-80h240v80H120Zm0-160v-80h240v80H120Zm0-160v-80h240v80H120Zm0-160v-80h720v80H120Z" />
    </SvgIcon>
  );
}

export function IconHorizontalRule(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M160-440v-80h640v80H160Z" />
    </SvgIcon>
  );
}

export function IconFlipToBack(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M200-120q-33 0-56.5-23.5T120-200v-480h80v480h480v80H200Zm160-240v80q-33 0-56.5-23.5T280-360h80Zm-80-80v-80h80v80h-80Zm0-160v-80h80v80h-80Zm80-160h-80q0-33 23.5-56.5T360-840v80Zm80 480v-80h80v80h-80Zm0-480v-80h80v80h-80Zm160 0v-80h80v80h-80Zm0 480v-80h80v80h-80Zm160-480v-80q33 0 56.5 23.5T840-760h-80Zm0 400h80q0 33-23.5 56.5T760-280v-80Zm0-80v-80h80v80h-80Zm0-160v-80h80v80h-80Z" />
    </SvgIcon>
  );
}

export function IconFlipToFront(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M360-280q-33 0-56.5-23.5T280-360v-400q0-33 23.5-56.5T360-840h400q33 0 56.5 23.5T840-760v400q0 33-23.5 56.5T760-280H360Zm0-80h400v-400H360v400ZM200-200v80q-33 0-56.5-23.5T120-200h80Zm-80-80v-80h80v80h-80Zm0-160v-80h80v80h-80Zm0-160v-80h80v80h-80Zm160 480v-80h80v80h-80Zm160 0v-80h80v80h-80Zm160 0v-80h80v80h-80Z" />
    </SvgIcon>
  );
}

export function IconOpenWith(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M480-80 310-250l57-57 73 73v-166h80v165l72-73 58 58L480-80ZM250-310 80-480l169-169 57 57-72 72h166v80H235l73 72-58 58Zm460 0-57-57 73-73H560v-80h165l-73-72 58-58 170 170-170 170ZM440-560v-166l-73 73-57-57 170-170 170 170-57 57-73-73v166h-80Z" />
    </SvgIcon>
  );
}

export function IconTune(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M440-120v-240h80v80h320v80H520v80h-80Zm-320-80v-80h240v80H120Zm160-160v-80H120v-80h160v-80h80v240h-80Zm160-80v-80h400v80H440Zm160-160v-240h80v80h160v80H680v80h-80Zm-480-80v-80h400v80H120Z" />
    </SvgIcon>
  );
}

export function IconRotateRight(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M522-80v-82q34-5 66.5-18t61.5-34l56 58q-42 32-88 51.5T522-80Zm-80 0Q304-98 213-199.5T122-438q0-75 28.5-140.5t77-114q48.5-48.5 114-77T482-798h6l-62-62 56-58 160 160-160 160-56-56 64-64h-8q-117 0-198.5 81.5T202-438q0 104 68 182.5T442-162v82Zm322-134-58-56q21-29 34-61.5t18-66.5h82q-5 50-24.5 96T764-214Zm76-264h-82q-5-34-18-66.5T706-606l58-56q32 39 51 86t25 98Z" />
    </SvgIcon>
  );
}

export function IconRotateLeft(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M440-80q-50-5-96-24.5T256-156l56-58q29 21 61.5 34t66.5 18v82Zm80 0v-82q104-15 172-93.5T760-438q0-117-81.5-198.5T480-718h-8l64 64-56 56-160-160 160-160 56 58-62 62h6q75 0 140.5 28.5t114 77q48.5 48.5 77 114T840-438q0 137-91 238.5T520-80ZM198-214q-32-42-51.5-88T122-398h82q5 34 18 66.5t34 61.5l-58 56Zm-76-264q6-51 25-98t51-86l58 56q-21 29-34 61.5T204-478h-82Z" />
    </SvgIcon>
  );
}

export function IconSwapHoriz(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M280-160 80-360l200-200 56 57-103 103h287v80H233l103 103-56 57Zm400-240-56-57 103-103H440v-80h287L624-743l56-57 200 200-200 200Z" />
    </SvgIcon>
  );
}

export function IconSwapVert(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M320-440v-287L217-624l-57-56 200-200 200 200-57 56-103-103v287h-80ZM600-80 400-280l57-56 103 103v-287h80v287l103-103 57 56L600-80Z" />
    </SvgIcon>
  );
}

export function IconShapes(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M600-360ZM320-242q10 1 19.5 1.5t20.5.5q11 0 20.5-.5T400-242v82h400v-400h-82q1-10 1.5-19.5t.5-20.5q0-11-.5-20.5T718-640h82q33 0 56.5 23.5T880-560v400q0 33-23.5 56.5T800-80H400q-33 0-56.5-23.5T320-160v-82Zm40-78q-117 0-198.5-81.5T80-600q0-117 81.5-198.5T360-880q117 0 198.5 81.5T640-600q0 117-81.5 198.5T360-320Zm0-80q83 0 141.5-58.5T560-600q0-83-58.5-141.5T360-800q-83 0-141.5 58.5T160-600q0 83 58.5 141.5T360-400Zm0-200Z" />
    </SvgIcon>
  );
}

// ============================================================================
// TABLE DROPDOWN ICONS
// ============================================================================

export function IconFormatPaint(props: IconProps) {
  return (
    <OutlineSvgIcon {...props}>
      <path d="M5 4h12a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM18 6.5h2v5h-8v3M11 14.5h2v6h-2z" />
    </OutlineSvgIcon>
  );
}

export function IconExpandMore(props: IconProps) {
  return (
    <OutlineSvgIcon {...props}>
      <path d="m7 10 5 5 5-5" />
    </OutlineSvgIcon>
  );
}

export function IconExpandLess(props: IconProps) {
  return (
    <OutlineSvgIcon {...props}>
      <path d="m7 14 5-5 5 5" />
    </OutlineSvgIcon>
  );
}

export function IconBorderTop(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M120-120v-80h80v80h-80Zm0-160v-80h80v80h-80Zm0-160v-80h80v80h-80Zm0-160v-80h80v80h-80Zm0-160v-80h720v80H120Zm160 640v-80h80v80h-80Zm0-320v-80h80v80h-80Zm160 320v-80h80v80h-80Zm0-160v-80h80v80h-80Zm0-160v-80h80v80h-80Zm0-160v-80h80v80h-80Zm160 480v-80h80v80h-80Zm0-320v-80h80v80h-80Zm160 320v-80h80v80h-80Zm0-160v-80h80v80h-80Zm0-160v-80h80v80h-80Zm0-160v-80h80v80h-80Z" />
    </SvgIcon>
  );
}

export function IconBorderBottom(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M120-120v-80h720v80H120Zm0-160v-80h80v80h-80Zm0-160v-80h80v80h-80Zm0-160v-80h80v80h-80Zm0-160v-80h80v80h-80Zm160 320v-80h80v80h-80Zm0-320v-80h80v80h-80Zm160 480v-80h80v80h-80Zm0-160v-80h80v80h-80Zm0-160v-80h80v80h-80Zm0-160v-80h80v80h-80Zm160 320v-80h80v80h-80Zm0-320v-80h80v80h-80Zm160 480v-80h80v80h-80Zm0-160v-80h80v80h-80Zm0-160v-80h80v80h-80Zm0-160v-80h80v80h-80Z" />
    </SvgIcon>
  );
}

export function IconBorderLeft(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M120-120v-720h80v720h-80Zm160 0v-80h80v80h-80Zm0-320v-80h80v80h-80Zm0-320v-80h80v80h-80Zm160 640v-80h80v80h-80Zm0-160v-80h80v80h-80Zm0-160v-80h80v80h-80Zm0-160v-80h80v80h-80Zm0-160v-80h80v80h-80Zm160 640v-80h80v80h-80Zm0-320v-80h80v80h-80Zm0-320v-80h80v80h-80Zm160 640v-80h80v80h-80Zm0-160v-80h80v80h-80Zm0-160v-80h80v80h-80Zm0-160v-80h80v80h-80Zm0-160v-80h80v80h-80Z" />
    </SvgIcon>
  );
}

export function IconBorderRight(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M120-120v-80h80v80h-80Zm0-160v-80h80v80h-80Zm0-160v-80h80v80h-80Zm0-160v-80h80v80h-80Zm160 640v-80h80v80h-80Zm0-320v-80h80v80h-80Zm0-320v-80h80v80h-80Zm160 640v-80h80v80h-80Zm0-160v-80h80v80h-80Zm0-160v-80h80v80h-80Zm0-160v-80h80v80h-80Zm0-160v-80h80v80h-80Zm160 640v-80h80v80h-80Zm0-320v-80h80v80h-80Zm0-320v-80h80v80h-80Zm160 640v-720h80v720h-80Z" />
    </SvgIcon>
  );
}

export function IconBorderHorizontal(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M120-120v-60h60v60h-60Zm0-165v-60h60v60h-60Zm0-165v-60h720v60H120Zm0-165v-60h60v60h-60Zm0-165v-60h60v60h-60Zm165 660v-60h60v60h-60Zm0-660v-60h60v60h-60Zm165 660v-60h60v60h-60Zm0-165v-60h60v60h-60Zm0-330v-60h60v60h-60Zm0-165v-60h60v60h-60Zm165 660v-60h60v60h-60Zm0-660v-60h60v60h-60Zm165 660v-60h60v60h-60Zm0-165v-60h60v60h-60Zm0-330v-60h60v60h-60Zm0-165v-60h60v60h-60Z" />
    </SvgIcon>
  );
}

export function IconBorderVertical(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M120-120v-60h60v60h-60Zm0-165v-60h60v60h-60Zm0-165v-60h60v60h-60Zm0-165v-60h60v60h-60Zm0-165v-60h60v60h-60Zm165 660v-60h60v60h-60Zm0-330v-60h60v60h-60Zm0-330v-60h60v60h-60Zm165 660v-720h60v720h-60Zm165 0v-60h60v60h-60Zm0-330v-60h60v60h-60Zm0-330v-60h60v60h-60Zm165 660v-60h60v60h-60Zm0-165v-60h60v60h-60Zm0-165v-60h60v60h-60Zm0-165v-60h60v60h-60Zm0-165v-60h60v60h-60Z" />
    </SvgIcon>
  );
}

export function IconPadding(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M320-600q17 0 28.5-11.5T360-640q0-17-11.5-28.5T320-680q-17 0-28.5 11.5T280-640q0 17 11.5 28.5T320-600Zm160 0q17 0 28.5-11.5T520-640q0-17-11.5-28.5T480-680q-17 0-28.5 11.5T440-640q0 17 11.5 28.5T480-600Zm160 0q17 0 28.5-11.5T680-640q0-17-11.5-28.5T640-680q-17 0-28.5 11.5T600-640q0 17 11.5 28.5T640-600ZM200-120q-33 0-56.5-23.5T120-200v-560q0-33 23.5-56.5T200-840h560q33 0 56.5 23.5T840-760v560q0 33-23.5 56.5T760-120H200Zm0-80h560v-560H200v560Zm0-560v560-560Z" />
    </SvgIcon>
  );
}

export function IconTextRotationNone(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M160-200v-80h528l-42-42 56-56 138 138-138 138-56-56 42-42H160Zm116-200 164-440h80l164 440h-76l-38-112H392l-40 112h-76Zm138-176h132l-64-182h-4l-64 182Z" />
    </SvgIcon>
  );
}

export function IconWrapText(props: IconProps) {
  return (
    <OutlineSvgIcon {...props}>
      <path d="M4 6h16M4 12h13a3 3 0 0 1 0 6h-4M15 16l-2 2 2 2M4 18h6" />
    </OutlineSvgIcon>
  );
}

export function IconHeight(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M480-120 320-280l56-56 64 63v-414l-64 63-56-56 160-160 160 160-56 57-64-64v414l64-63 56 56-160 160Z" />
    </SvgIcon>
  );
}

export function IconFitWidth(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M120-120v-720h80v720h-80Zm640 0v-720h80v720h-80ZM280-440v-80h80v80h-80Zm160 0v-80h80v80h-80Zm160 0v-80h80v80h-80Z" />
    </SvgIcon>
  );
}

export function IconSettings(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="m370-80-16-128q-13-5-24.5-12T307-235l-119 50L78-375l103-78q-1-7-1-13.5v-27q0-6.5 1-13.5L78-585l110-190 119 50q11-8 23-15t24-12l16-128h220l16 128q13 5 24.5 12t22.5 15l119-50 110 190-103 78q1 7 1 13.5v27q0 6.5-2 13.5l103 78-110 190-118-50q-11 8-23 15t-24 12L590-80H370Zm70-80h79l14-106q31-8 57.5-23.5T639-327l99 41 39-68-86-65q5-14 7-29.5t2-31.5q0-16-2-31.5t-7-29.5l86-65-39-68-99 42q-22-23-48.5-38.5T533-694l-13-106h-79l-14 106q-31 8-57.5 23.5T321-633l-99-41-39 68 86 64q-5 15-7 30t-2 32q0 16 2 31t7 30l-86 65 39 68 99-42q22 23 48.5 38.5T427-266l13 106Zm42-180q58 0 99-41t41-99q0-58-41-99t-99-41q-59 0-99.5 41T342-480q0 58 40.5 99t99.5 41Zm-2-140Z" />
    </SvgIcon>
  );
}

export function IconBorderColor(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M80 0v-160h800V0H80Zm160-320h56l312-311-29-29-28-28-311 312v56Zm-80 80v-170l448-447q11-11 25.5-17t30.5-6q16 0 31 6t27 18l55 56q12 11 17.5 26t5.5 31q0 15-5.5 29.5T777-687L330-240H160Zm560-504-56-56 56 56ZM608-631l-29-29-28-28 57 57Z" />
    </SvgIcon>
  );
}

export function IconFormatColorFill(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="m247-904 57-56 343 343q23 23 23 57t-23 57L457-313q-23 23-57 23t-57-23L153-503q-23-23-23-57t23-57l190-191-96-96Zm153 153L209-560h382L400-751Zm360 471q-33 0-56.5-23.5T680-360q0-21 12.5-45t27.5-45q9-12 19-25t21-25q11 12 21 25t19 25q15 21 27.5 45t12.5 45q0 33-23.5 56.5T760-280ZM80 0v-160h800V0H80Z" />
    </SvgIcon>
  );
}

export function IconVerticalAlignTop(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M160-760v-80h640v80H160Zm280 640v-408L336-424l-56-56 200-200 200 200-56 56-104-104v408h-80Z" />
    </SvgIcon>
  );
}

export function IconVerticalAlignCenter(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M440-80v-168l-64 64-56-56 160-160 160 160-56 56-64-64v168h-80ZM160-440v-80h640v80H160Zm320-120L320-720l56-56 64 64v-168h80v168l64-64 56 56-160 160Z" />
    </SvgIcon>
  );
}

export function IconVerticalAlignBottom(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M160-120v-80h640v80H160Zm320-160L280-480l56-56 104 104v-408h80v408l104-104 56 56-200 200Z" />
    </SvgIcon>
  );
}

// Table toolbar icons
export function IconLineWeight(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M120-160v-40h720v40H120Zm0-120v-80h720v80H120Zm0-160v-120h720v120H120Zm0-200v-160h720v160H120Z" />
    </SvgIcon>
  );
}

export function IconKeyboardArrowUp(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M480-528 296-344l-56-56 240-240 240 240-56 56-184-184Z" />
    </SvgIcon>
  );
}

export function IconKeyboardArrowDown(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M480-344 240-584l56-56 184 184 184-184 56 56-240 240Z" />
    </SvgIcon>
  );
}

export function IconKeyboardArrowLeft(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M560-240 320-480l240-240 56 56-184 184 184 184-56 56Z" />
    </SvgIcon>
  );
}

export function IconKeyboardArrowRight(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M504-480 320-664l56-56 240 240-240 240-56-56 184-184Z" />
    </SvgIcon>
  );
}

export function IconMoreVert(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M480-160q-33 0-56.5-23.5T400-240q0-33 23.5-56.5T480-320q33 0 56.5 23.5T560-240q0 33-23.5 56.5T480-160Zm0-240q-33 0-56.5-23.5T400-480q0-33 23.5-56.5T480-560q33 0 56.5 23.5T560-480q0 33-23.5 56.5T480-400Zm0-240q-33 0-56.5-23.5T400-720q0-33 23.5-56.5T480-800q33 0 56.5 23.5T560-720q0 33-23.5 56.5T480-640Z" />
    </SvgIcon>
  );
}

export function IconPageBreak(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M120-440v-80h160v80H120Zm200 0v-80h160v80H320Zm200 0v-80h160v80H520Zm200 0v-80h120v80H720ZM240-120q-33 0-56.5-23.5T160-200v-120h80v120h480v-120h80v120q0 33-23.5 56.5T720-120H240Zm-80-520v-120q0-33 23.5-56.5T240-840h480q33 0 56.5 23.5T800-760v120h-80v-120H240v120h-80Z" />
    </SvgIcon>
  );
}

export function IconWatermark(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M160-160q-33 0-56.5-23.5T80-240v-480q0-33 23.5-56.5T160-800h640q33 0 56.5 23.5T880-720v480q0 33-23.5 56.5T800-160H160Zm0-80h640v-480H160v480Zm320-60q66 0 113-37t47-93q0-29-13-58t-34-55q-21-26-50-49t-50-31q-21 8-50 31t-50 49q-21 26-34 55t-13 58q0 56 47 93t140 37Z" />
    </SvgIcon>
  );
}

export function IconArrowBack(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M313-440l224 224-57 56-320-320 320-320 57 56-224 224h487v80H313Z" />
    </SvgIcon>
  );
}

export function IconDoneAll(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M268-240 42-466l57-56 170 170 56 56-57 56Zm226 0L268-466l56-57 170 170 368-368 57 57-425 424Zm0-226-57-56 198-198 57 56-198 198Z" />
    </SvgIcon>
  );
}

export function IconCheckCircle(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="m424-296 282-282-56-56-226 226-114-114-56 56 170 170Zm56 216q-83 0-156-31.5T197-197q-54-54-85.5-127T80-480q0-83 31.5-156T197-763q54-54 127-85.5T480-880q83 0 156 31.5T763-763q54 54 85.5 127T880-480q0 83-31.5 156T763-197q-54 54-127 85.5T480-80Z" />
    </SvgIcon>
  );
}

/** Plain speech bubble outline (no lines inside) */
export function IconChatBubbleOutline(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M80-80v-720q0-33 23.5-56.5T160-880h640q33 0 56.5 23.5T880-800v480q0 33-23.5 56.5T800-240H240L80-80Zm126-240h594v-480H160v525l46-45Zm-46 0v-480 480Z" />
    </SvgIcon>
  );
}

/** Speech bubble with green checkmark (bubble inherits color, check is green) */
export function IconChatBubbleCheck(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M80-80v-720q0-33 23.5-56.5T160-880h640q33 0 56.5 23.5T880-800v480q0 33-23.5 56.5T800-240H240L80-80Zm126-240h594v-480H160v525l46-45Zm-46 0v-480 480Z" />
      <path fill="var(--doc-success)" d="m421-380 227-227-45-45-182 182-92-91-45 45 137 136Z" />
    </SvgIcon>
  );
}

export function IconCheck(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M382-240 154-468l57-57 171 171 367-367 57 57-424 424Z" />
    </SvgIcon>
  );
}

export function IconClose(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="m256-200-56-56 224-224-224-224 56-56 224 224 224-224 56 56-224 224 224 224-56 56-224-224-224 224Z" />
    </SvgIcon>
  );
}

export function IconAddComment(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M440-400h80v-120h120v-80H520v-120h-80v120H320v80h120v120ZM80-80v-720q0-33 23.5-56.5T160-880h640q33 0 56.5 23.5T880-800v480q0 33-23.5 56.5T800-240H240L80-80Zm126-240h594v-480H160v525l46-45Zm-46 0v-480 480Z" />
    </SvgIcon>
  );
}

export function IconComment(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M240-400h480v-80H240v80Zm0-120h480v-80H240v80Zm0-120h480v-80H240v80ZM80-80v-720q0-33 23.5-56.5T160-880h640q33 0 56.5 23.5T880-800v480q0 33-23.5 56.5T800-240H240L80-80Zm126-240h594v-480H160v525l46-45Zm-46 0v-480 480Z" />
    </SvgIcon>
  );
}

export function IconEditNote(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M160-400h280v-80H160v80Zm0-160h440v-80H160v80Zm0-160h440v-80H160v80Zm360 360v-123l221-220q9-9 20-13t22-4q12 0 23 4.5t20 13.5l37 37q8 9 12.5 20t4.5 22q0 11-4 22.5T863-380L643-160H520Zm300-263-37-37 37 37ZM580-220h38l121-122-18-19-19-18-122 121v38Zm141-141-19-18 37 37-18-19Z" />
    </SvgIcon>
  );
}

export function IconRateReview(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M240-400h122l200-200q9-9 13.5-20.5T580-643q0-11-5-21.5T562-684l-36-38q-9-9-20-13.5t-23-4.5q-11 0-22.5 4.5T440-722L240-522v122Zm280-243-37-37 37 37ZM300-460v-38l101-101 20 18 18 20-101 101h-38Zm121-121 18 20-38-38 20 18Zm26 181h273v-80H527l-80 80ZM80-80v-720q0-33 23.5-56.5T160-880h640q33 0 56.5 23.5T880-800v480q0 33-23.5 56.5T800-240H240L80-80Zm126-240h594v-480H160v525l46-45Zm-46 0v-480 480Z" />
    </SvgIcon>
  );
}

export function IconVisibility(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M480-320q75 0 127.5-52.5T660-500q0-75-52.5-127.5T480-680q-75 0-127.5 52.5T300-500q0 75 52.5 127.5T480-320Zm0-72q-45 0-76.5-31.5T372-500q0-45 31.5-76.5T480-608q45 0 76.5 31.5T588-500q0 45-31.5 76.5T480-392Zm0 192q-146 0-266-81.5T40-500q54-137 174-218.5T480-800q146 0 266 81.5T920-500q-54 137-174 218.5T480-200Zm0-300Zm0 220q113 0 207.5-59.5T832-500q-50-101-144.5-160.5T480-720q-113 0-207.5 59.5T128-500q50 101 144.5 160.5T480-280Z" />
    </SvgIcon>
  );
}

// Text direction icons
export function IconTextDirectionLtr(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M360-360v-200q-66 0-113-47t-47-113q0-66 47-113t113-47h320v80h-80v440h-80v-440h-80v440h-80Zm0-280v-160q-33 0-56.5 23.5T280-720q0 33 23.5 56.5T360-640Zm0-80ZM680-80l-56-56 64-64H120v-80h568l-64-64 56-56 160 160L680-80Z" />
    </SvgIcon>
  );
}

export function IconTextDirectionRtl(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="M360-360v-200q-66 0-113-47t-47-113q0-66 47-113t113-47h320v80h-80v440h-80v-440h-80v440h-80Zm-88 160 64 64-56 56-160-160 160-160 56 56-64 64h568v80H272Zm88-440v-160q-33 0-56.5 23.5T280-720q0 33 23.5 56.5T360-640Zm0-80Z" />
    </SvgIcon>
  );
}

// Material Symbol "auto_awesome" — official path from Google Fonts.
// Source: https://fonts.gstatic.com/s/i/short-term/release/materialsymbolsoutlined/auto_awesome/default/24px.svg
export function IconAgentSparkle(props: IconProps) {
  return (
    <SvgIcon {...props}>
      <path d="m760-600-50-110-110-50 110-50 50-110 50 110 110 50-110 50-50 110Zm0 560-50-110-110-50 110-50 50-110 50 110 110 50-110 50-50 110ZM360-160 260-380 40-480l220-100 100-220 100 220 220 100-220 100-100 220Zm0-194 40-86 86-40-86-40-40-86-40 86-86 40 86 40 40 86Zm0-126Z" />
    </SvgIcon>
  );
}

// ============================================================================
// ICON MAP - for MaterialSymbol compatibility
// ============================================================================

const iconMap: Record<string, React.ComponentType<IconProps>> = {
  undo: IconUndo,
  redo: IconRedo,
  print: IconPrint,
  file_download: IconFileDownload,
  file_upload: IconFileUpload,
  format_bold: IconBold,
  format_italic: IconItalic,
  format_underlined: IconUnderline,
  strikethrough_s: IconStrikethrough,
  superscript: IconSuperscript,
  subscript: IconSubscript,
  link: IconLink,
  format_clear: IconFormatClear,
  format_align_left: IconAlignLeft,
  format_align_center: IconAlignCenter,
  format_align_right: IconAlignRight,
  format_align_justify: IconAlignJustify,
  format_line_spacing: IconLineSpacing,
  format_list_bulleted: IconListBulleted,
  format_list_numbered: IconListNumbered,
  format_indent_increase: IconIndentIncrease,
  format_indent_decrease: IconIndentDecrease,
  format_color_text: IconTextColor,
  ink_highlighter: IconHighlight,
  format_color_reset: IconColorReset,
  arrow_drop_down: IconDropdown,
  table: IconTable,
  table_chart: IconTableChart,
  grid_on: IconGridOn,
  table_rows: IconTableRows,
  view_column: IconViewColumn,
  border_all: IconBorderAll,
  // "Select entire table" reuses the grid glyph (no dedicated select_all icon
  // to keep this file under the max-lines budget).
  select_all: IconBorderAll,
  border_outer: IconBorderOuter,
  border_inner: IconBorderInner,
  border_clear: IconBorderClear,
  add: IconAdd,
  remove: IconRemove,
  delete: IconDelete,
  delete_sweep: IconDeleteSweep,
  call_merge: IconMerge,
  call_split: IconSplit,
  drag_indicator: IconDragIndicator,
  // Image toolbar
  image: IconImage,
  format_image_left: IconFormatImageLeft,
  format_image_right: IconFormatImageRight,
  horizontal_rule: IconHorizontalRule,
  flip_to_back: IconFlipToBack,
  flip_to_front: IconFlipToFront,
  open_with: IconOpenWith,
  tune: IconTune,
  rotate_right: IconRotateRight,
  rotate_left: IconRotateLeft,
  swap_horiz: IconSwapHoriz,
  swap_vert: IconSwapVert,
  // Shape gallery
  shapes: IconShapes,
  // Table dropdown
  format_paint: IconFormatPaint,
  expand_more: IconExpandMore,
  expand_less: IconExpandLess,
  border_top: IconBorderTop,
  border_bottom: IconBorderBottom,
  border_left: IconBorderLeft,
  border_right: IconBorderRight,
  border_horizontal: IconBorderHorizontal,
  border_vertical: IconBorderVertical,
  padding: IconPadding,
  text_rotation_none: IconTextRotationNone,
  wrap_text: IconWrapText,
  height: IconHeight,
  fit_width: IconFitWidth,
  settings: IconSettings,
  border_color: IconBorderColor,
  format_color_fill: IconFormatColorFill,
  vertical_align_top: IconVerticalAlignTop,
  vertical_align_center: IconVerticalAlignCenter,
  vertical_align_bottom: IconVerticalAlignBottom,
  // Table toolbar new icons
  line_weight: IconLineWeight,
  keyboard_arrow_up: IconKeyboardArrowUp,
  keyboard_arrow_down: IconKeyboardArrowDown,
  keyboard_arrow_left: IconKeyboardArrowLeft,
  keyboard_arrow_right: IconKeyboardArrowRight,
  more_vert: IconMoreVert,
  // Page break
  page_break: IconPageBreak,
  // Watermark
  branding_watermark: IconWatermark,
  // Navigation
  arrow_back: IconArrowBack,
  // Comments sidebar
  done_all: IconDoneAll,
  check_circle: IconCheckCircle,
  chat_bubble_outline: IconChatBubbleOutline,
  chat_bubble_check: IconChatBubbleCheck,
  check: IconCheck,
  close: IconClose,
  add_comment: IconAddComment,
  comment: IconComment,
  edit_note: IconEditNote,
  rate_review: IconRateReview,
  visibility: IconVisibility,
  // Text direction
  format_textdirection_l_to_r: IconTextDirectionLtr,
  format_textdirection_r_to_l: IconTextDirectionRtl,
  // Agent
  'agent-sparkle': IconAgentSparkle,
};

/**
 * MaterialSymbol-compatible component using inline SVGs
 */
export function MaterialSymbol({
  name,
  size = 20,
  className = '',
  style,
}: {
  name: string;
  size?: number;
  filled?: boolean;
  weight?: number;
  className?: string;
  style?: CSSProperties;
}) {
  const IconComponent = iconMap[name];

  if (!IconComponent) {
    // Fallback: render the name as text (for debugging)
    console.warn(`Icon not found: ${name}`);
    return (
      <span className={className} style={{ fontSize: size, width: size, height: size, ...style }}>
        {name}
      </span>
    );
  }

  return <IconComponent size={size} className={className} style={style} />;
}

export default MaterialSymbol;
