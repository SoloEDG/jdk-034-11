import type { Contacts, Move, Preview, Route } from '../../../shared/types';
import { evaluate } from '../../actions/lib/evaluate';
import { LIMB_NAMES } from './labels';

const LIMBS = ['lh', 'rh', 'lf', 'rf'] as const;

export interface OrderAlternativeStep {
  order: number;
  move: Move;
  preview: Preview | null;
  energyAfter: number | null;
}

export interface OrderAlternative {
  key: string;
  moves: Move[];
  steps: OrderAlternativeStep[];
  valid: boolean;
  failure: Preview['failure'] | null;
  failureText: string | null;
}

function permutations<T>(items: readonly T[]): T[][] {
  if (items.length <= 1) return [items.slice()];
  return items.flatMap((item, index) => {
    const rest = [...items.slice(0, index), ...items.slice(index + 1)];
    return permutations(rest).map(permutation => [item, ...permutation]);
  });
}

/**
 * Enumerate discrete move orders connecting two exact poses. This is used to
 * expose the path-sensitive foot-order trap; it never invents interpolated
 * contacts between the observed endpoints.
 */
export function diagnoseContactOrders(
  route: Route,
  before: Contacts,
  after: Contacts,
  energy = route.energy,
): OrderAlternative[] {
  const changedLimbs = LIMBS.filter(limb => before[limb] !== after[limb]);
  if (changedLimbs.length === 0 || changedLimbs.length > 3) return [];
  return permutations(changedLimbs).map(order => {
    let contacts: Contacts = { ...before };
    let currentEnergy = energy;
    const moves: Move[] = [];
    const steps: OrderAlternativeStep[] = [];
    let failure: Preview['failure'] | null = null;
    let failureText: string | null = null;

    order.forEach((limb, index) => {
      const move: Move = { limb, target: after[limb] };
      const preview = evaluate(route, contacts, move, currentEnergy);
      moves.push(move);
      if (!preview) {
        failure ??= 'support';
        failureText ??= `${LIMB_NAMES[limb]} → ${after[limb]} 不是合法接触`;
        steps.push({ order: index + 1, move, preview: null, energyAfter: null });
        return;
      }
      currentEnergy = Math.max(0, currentEnergy - preview.cost);
      contacts = preview.next;
      steps.push({ order: index + 1, move, preview, energyAfter: currentEnergy });
      if (!failure && preview.failure) {
        failure = preview.failure;
        failureText = preview.failure === 'support'
          ? `第 ${index + 1} 个动作已失衡（离点 ${preview.support.margin} / 落点 ${preview.landing.margin}）`
          : preview.failure === 'reach'
            ? `第 ${index + 1} 个动作超出触及范围`
            : `第 ${index + 1} 个动作体力不足`;
      }
    });

    return {
      key: order.join('|'),
      moves,
      steps,
      valid: failure === null,
      failure,
      failureText,
    };
  });
}
