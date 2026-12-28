// Edits made to a wing's babies from the wing diagram, and how a host applies them to its babies.

import { WingBaby } from '../../../../types';

export type WingBabyEdit =
  | { action: 'length'; position: string; length: number }   // a baby's length changed
  | { action: 'add'; position: string; length: number }      // a baby was added at the end of its side (e.g. 'L6')
  | { action: 'remove'; position: string };                  // a baby was removed; the ones after it move down by one

const parse = (position: string) => {
  const match = position.toUpperCase().match(/^([LRC])(\d+)$/);
  return match ? { prefix: match[1], number: Number(match[2]) } : null;
};

/** Returns the babies with the edit applied (a new array; the babies themselves are copied when changed). */
export function applyBabyEdit(babies: WingBaby[], edit: WingBabyEdit, wing_id: number): WingBaby[] {
  const position = edit.position.toUpperCase();
  switch (edit.action) {
    case 'length':
      return babies.map(b => b.position.toUpperCase() == position ? { ...b, length: edit.length } : b);

    case 'add':
      return [...babies, { id: 0, wing_id: wing_id, position: position, length: edit.length }];

    case 'remove': {
      const removed = parse(position);
      return babies
        .filter(b => b.position.toUpperCase() != position)
        .map(b => {
          const p = parse(b.position);
          // renumber the babies after the removed one on the same side
          return (removed && p && p.prefix == removed.prefix && p.number > removed.number)
            ? { ...b, position: p.prefix + (p.number - 1) }
            : b;
        });
    }
  }
}

/** The shortest length a baby gets when the sides follow the top. */
export const MIN_FOLLOW_LENGTH = 5.5;
const FOLLOW_STEP = 0.5;

/**
 * Sets the lengths of the babies on both sides of the top, each 0.5 cm shorter than the one before it (never under 5.5):
 * the lefts from the one next to the top (the last) down to L2 (L1 is left as it is), and the rights from the one next to the top (the last) down to R1.
 * Returns a new array.
 */
export function followTop(babies: WingBaby[], topLength: number): WingBaby[] {
  const lengthAt = (steps: number) => Math.max(MIN_FOLLOW_LENGTH, Math.round((topLength - FOLLOW_STEP * steps) * 100) / 100);
  const maxOf = (prefix: string) => Math.max(0, ...babies.map(b => { const p = parse(b.position); return p && p.prefix == prefix ? p.number : 0; }));
  const maxLeft = maxOf('L'), maxRight = maxOf('R');
  return babies.map(b => {
    const p = parse(b.position);
    if (!p) return b;
    if (p.prefix == 'R') return { ...b, length: lengthAt(maxRight - p.number + 1) };
    if (p.prefix == 'L' && p.number > 1) return { ...b, length: lengthAt(maxLeft - p.number + 1) };
    return b;
  });
}
