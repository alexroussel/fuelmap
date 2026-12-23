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

/**
 * Décalage de carte (pour `panBy`) qui rend la popup entièrement visible, hors du panneau :
 * panneau pleine largeur en bas (mobile) ou à gauche (ordinateur). Si elle est trop grande pour
 * la place libre, son haut et sa gauche priment. [0, 0] si elle est déjà visible.
 */
export function panToShow(popup: Rect, map: { width: number; height: number }, panel: Rect | null, margin = 8): [number, number] {
  const free: Rect = { left: 0, top: 0, right: map.width, bottom: map.height };
  if (panel) {
    if (panel.right - panel.left > map.width * 0.8) free.bottom = Math.min(free.bottom, panel.top);
    // Panneau replié : la place au-dessous de lui reste utilisable.
    else if (popup.top < panel.bottom) free.left = panel.right;
  }
  const shift = (a: number, b: number, lo: number, hi: number): number => (a < lo + margin ? a - lo - margin : b > hi - margin ? Math.min(b - hi + margin, a - lo - margin) : 0);
  return [Math.round(shift(popup.left, popup.right, free.left, free.right)), Math.round(shift(popup.top, popup.bottom, free.top, free.bottom))];
}
