import type { Move, Route } from '../../../shared/types';
import { limbNames } from '../../limbs/lib/support';

export const LIMB_NAMES = limbNames;

export function formatMove(move: Move, route?: Route) {
  const hold = route?.holds.find(item => item.id === move.target);
  const holdName = hold ? ` ${hold.id}` : ` ${move.target}`;
  return `${LIMB_NAMES[move.limb]} →${holdName}`;
}

export function moveKeyText(key: string) {
  const [limb, target] = key.split(':') as [keyof typeof limbNames, string];
  return `${LIMB_NAMES[limb] ?? limb} → ${target}`;
}

export function formatEnergyRange(min?: number, max?: number) {
  if (min === undefined && max === undefined) return '体力未知';
  if (min !== undefined && max !== undefined) return `体力 ${min}–${max}`;
  if (min !== undefined) return `体力 ≥ ${min}`;
  return `体力 ≤ ${max}`;
}
