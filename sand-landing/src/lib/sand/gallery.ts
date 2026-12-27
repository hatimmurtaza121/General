/** The picture rail: which pictures are in the loop, which came from the visitor. Pure, so it is tested. */

export interface GalleryItem<T> {
  value: T;
  /** Added by the visitor (can be removed; at most `maxUser` of them). */
  user: boolean;
}

/** Append visitor pictures; past `maxUser`, the oldest visitor pictures make room. */
export function addUserItems<T>(
  items: GalleryItem<T>[],
  added: T[],
  maxUser = 4,
): { items: GalleryItem<T>[]; first: number; dropped: T[] } {
  const next = [...items, ...added.map((value) => ({ value, user: true }))];
  const dropped: T[] = [];
  let users = next.filter((i) => i.user).length;
  while (users > maxUser) {
    const oldest = next.findIndex((i) => i.user);
    dropped.push(next[oldest].value);
    next.splice(oldest, 1);
    users--;
  }
  const firstValue = added.find((v) => next.some((i) => i.value === v));
  const first = firstValue === undefined ? Math.max(0, next.length - 1) : next.findIndex((i) => i.value === firstValue);
  return { items: next, first, dropped };
}

/** Remove one picture, keeping the same picture on screen where possible. Never removes the last one. */
export function removeItem<T>(
  items: GalleryItem<T>[],
  index: number,
  current: number,
): { items: GalleryItem<T>[]; current: number } {
  if (items.length <= 1 || index < 0 || index >= items.length) return { items, current };
  const next = items.filter((_, i) => i !== index);
  let cur = current;
  if (index < current) cur = current - 1;
  else if (index === current) cur = Math.min(index, next.length - 1); // its neighbour takes its place
  return { items: next, current: Math.max(0, cur) };
}

/** The nearest whole turn to an angle (radians): where a free spin comes to rest facing forward. */
export function settleAngle(a: number): number {
  const turn = Math.PI * 2;
  return Math.round(a / turn) * turn;
}
