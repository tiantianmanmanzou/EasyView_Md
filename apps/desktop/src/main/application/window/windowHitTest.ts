/** Screen-space hit test used when merging a torn-off tab back into another window. */
export function windowBoundsContainPoint(
  bounds: { x: number; y: number; width: number; height: number },
  point: { x: number; y: number },
): boolean {
  return (
    point.x >= bounds.x
    && point.x < bounds.x + bounds.width
    && point.y >= bounds.y
    && point.y < bounds.y + bounds.height
  );
}
