/** Rectangle à l'écran, en pixels dans le repère de la carte. */
export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * Station cachée par le panneau (D46) : son point est sous le panneau. Une station juste au bord
 * (moins de la moitié du marqueur dessous) reste comptée comme visible.
 */
export function hiddenBy(p: { x: number; y: number }, panel: Rect, margin = 8): boolean {
  return p.x > panel.left + margin && p.x < panel.right - margin && p.y > panel.top + margin && p.y < panel.bottom - margin;
}
