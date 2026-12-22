import { CANVAS_GRID_SIZE } from '@/modules/topology/constants';

export type Point2D = [number, number];

export function snapValue(value: number, enabled: boolean, gridSize = CANVAS_GRID_SIZE): number {
  if (!enabled) {
    return Math.round(value * 100) / 100;
  }
  return Math.round(value / gridSize) * gridSize;
}

/**
 * Filter consecutive freehand pointer points by minimum canvas distance
 * to avoid storing excessive path data (Phase 1 Section 8.6).
 */
export function simplifyFreehandPoints(points: Point2D[], minDistance = 3): Point2D[] {
  if (points.length <= 2) {
    return points;
  }

  const result: Point2D[] = [points[0]];
  const minDistSq = minDistance * minDistance;

  for (let i = 1; i < points.length - 1; i += 1) {
    const prev = result[result.length - 1];
    const curr = points[i];
    const dx = curr[0] - prev[0];
    const dy = curr[1] - prev[1];
    if (dx * dx + dy * dy >= minDistSq) {
      result.push(curr);
    }
  }

  result.push(points[points.length - 1]);
  return result;
}

/**
 * Convert absolute canvas freehand points into bounding-box-normalized relative points
 * so moving a freehand annotation only updates positionX/positionY.
 */
export function normalizeFreehandStroke(rawPoints: Point2D[]): {
  positionX: number;
  positionY: number;
  width: number;
  height: number;
  content: string;
} {
  const simplified = simplifyFreehandPoints(rawPoints, 3).slice(0, 1500);
  const points: Point2D[] =
    simplified.length >= 2
      ? simplified
      : [
          simplified[0] ?? [0, 0],
          [(simplified[0]?.[0] ?? 0) + 4, (simplified[0]?.[1] ?? 0) + 4],
        ];

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const [x, y] of points) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }

  const width = Math.max(8, Math.round((maxX - minX) * 100) / 100);
  const height = Math.max(8, Math.round((maxY - minY) * 100) / 100);
  const relativePoints: Point2D[] = points.map(([x, y]) => [
    Math.round((x - minX) * 100) / 100,
    Math.round((y - minY) * 100) / 100,
  ]);

  return {
    positionX: Math.round(minX * 100) / 100,
    positionY: Math.round(minY * 100) / 100,
    width,
    height,
    content: JSON.stringify({ points: relativePoints }),
  };
}

export function parseFreehandPoints(content: string): Point2D[] {
  try {
    const parsed = JSON.parse(content) as { points?: unknown };
    if (!Array.isArray(parsed.points)) {
      return [];
    }
    return parsed.points.filter(
      (pt): pt is Point2D =>
        Array.isArray(pt) &&
        pt.length === 2 &&
        typeof pt[0] === 'number' &&
        typeof pt[1] === 'number' &&
        Number.isFinite(pt[0]) &&
        Number.isFinite(pt[1]),
    );
  } catch {
    return [];
  }
}

export function pointsToSvgPath(points: Point2D[]): string {
  if (points.length === 0) {
    return '';
  }
  const [first, ...rest] = points;
  const segments = [`M ${first[0]} ${first[1]}`];
  for (const [x, y] of rest) {
    segments.push(`L ${x} ${y}`);
  }
  return segments.join(' ');
}
