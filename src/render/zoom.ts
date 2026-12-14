export const BASE_ZOOM_WIDTH = 640;
export const BASE_ZOOM_HEIGHT = 360;

export function computeZoom(innerWidth: number, innerHeight: number): number {
  if (innerWidth <= 0 || innerHeight <= 0) return 1;
  return Math.max(1, Math.floor(Math.min(innerWidth / BASE_ZOOM_WIDTH, innerHeight / BASE_ZOOM_HEIGHT)));
}
