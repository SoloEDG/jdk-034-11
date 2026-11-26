import type { Contacts, Move, MoveRecord, Route } from '../../../shared/types';
import { evaluate } from '../../actions/lib/evaluate';
import { settle } from '../../actions/lib/settle';
import type {
  ActionQuery,
  AmbiguityReport,
  ConflictResult,
  ContactVariant,
  MoveObservation,
  MoveVariant,
  Observation,
  ReconstructionCandidate,
  SolveReconstructionOptions,
  SolveReconstructionResult,
  TimepointObservation,
} from './types';

const LIMB_ORDER = ['lh', 'rh', 'lf', 'rf'] as const;

export function isHandLimb(limb: Move['limb']) {
  return limb === 'lh' || limb === 'rh';
}

export function contactsKey(contacts: Contacts, energy?: number) {
  const pose = LIMB_ORDER.map(limb => contacts[limb]).join('/');
  return energy === undefined ? pose : `${pose}#${energy}`;
}

function timepointsAt(observations: Observation[], step: number) {
  return observations.filter((item): item is TimepointObservation => item.kind === 'timepoint' && item.after === step);
}

function moveObservationsAt(observations: Observation[], step: number) {
  return observations.filter((item): item is MoveObservation => item.kind === 'move' && item.step === step);
}

export function matchesTimepoint(observation: TimepointObservation, contacts: Contacts, energy: number) {
  for (const limb of LIMB_ORDER) {
    const expected = observation.contacts[limb];
    if (expected !== undefined && contacts[limb] !== expected) return false;
  }
  if (observation.energyMin !== undefined && energy < observation.energyMin) return false;
  if (observation.energyMax !== undefined && energy > observation.energyMax) return false;
  return true;
}

export function matchesMoveObservation(observation: MoveObservation, move: Move) {
  if (observation.limb && move.limb !== observation.limb) return false;
  if (observation.limbs && !observation.limbs.includes(move.limb)) return false;
  if (observation.limbClass === 'hand' && !isHandLimb(move.limb)) return false;
  if (observation.limbClass === 'foot' && isHandLimb(move.limb)) return false;
  if (observation.target && move.target !== observation.target) return false;
  return true;
}

interface ReconState {
  key: string;
  depth: number;
  contacts: Contacts;
  energy: number;
}

function makeRecord(route: Route, contacts: Contacts, energy: number, move: Move): MoveRecord | null {
  const preview = evaluate(route, contacts, move, energy);
  if (!preview || preview.failure) return null;
  return settle(route, contacts, energy, preview).record;
}

function satisfiesTimepoints(observations: Observation[], step: number, contacts: Contacts, energy: number) {
  return timepointsAt(observations, step).every(item => matchesTimepoint(item, contacts, energy));
}

function isAtFinish(route: Route, contacts: Contacts) {
  return Object.values(contacts).includes(route.finish);
}

function* legalTransitions(
  route: Route,
  observations: Observation[],
  depth: number,
  state: ReconState,
): Generator<{ move: Move; record: MoveRecord; child: ReconState }> {
  const step = depth + 1;
  const constraints = moveObservationsAt(observations, step);
  for (const limb of LIMB_ORDER) {
    for (const hold of route.holds) {
      const move = { limb, target: hold.id } satisfies Move;
      if (!constraints.every(constraint => matchesMoveObservation(constraint, move))) continue;
      const record = makeRecord(route, state.contacts, state.energy, move);
      if (!record) continue;
      if (!satisfiesTimepoints(observations, step, record.next, record.energyAfter)) continue;
      const key = contactsKey(record.next, record.energyAfter);
      yield {
        move,
        record,
        child: { key, depth: step, contacts: record.next, energy: record.energyAfter },
      };
    }
  }
}

/**
 * BFS over discrete legal actions, followed by backward good-state pruning and
 * all-path DFS. Search layers merge equal state+energy for feasibility, while
 * path enumeration retains every distinct history. Equal contacts reached by
 * different foot orders therefore remain separate action solutions.
 */
export function solveReconstruction(
  route: Route,
  observations: Observation[],
  options: SolveReconstructionOptions = {},
): SolveReconstructionResult {
  const requireFinish = options.requireFinish ?? true;
  const maxSteps = options.maxSteps ?? 18;
  const maxCandidates = options.maxCandidates ?? 2000;
  const checkTop = options.checkTop ?? true;
  const lastObservedStep = observations.reduce((max, item) => {
    const step = item.kind === 'timepoint' ? item.after : item.step;
    return Math.max(max, step);
  }, 0);

  const start: ReconState = {
    key: contactsKey(route.start, route.energy),
    depth: 0,
    contacts: { ...route.start },
    energy: route.energy,
  };
  const layers: Array<Map<string, ReconState>> = [new Map([[start.key, start]])];
  let exploredStates = 0;
  let goalDepth: number | null = null;
  let goalKeys = new Set<string>();

  if (!satisfiesTimepoints(observations, 0, start.contacts, start.energy)) {
    layers[0] = new Map();
  }

  for (let depth = 0; depth <= maxSteps; depth += 1) {
    const layer = layers[depth] ?? new Map<string, ReconState>();
    exploredStates += layer.size;
    if (layer.size === 0) break;

    const eligibleForGoal = !requireFinish || depth >= lastObservedStep;
    const goals = [...layer.values()].filter(state => {
      if (!eligibleForGoal) return false;
      return requireFinish ? isAtFinish(route, state.contacts) : depth >= lastObservedStep;
    });
    if (goals.length > 0) {
      goalDepth = depth;
      goalKeys = new Set(goals.map(state => state.key));
      break;
    }
    if (depth === maxSteps) break;

    const nextLayer = new Map<string, ReconState>();
    for (const state of layer.values()) {
      // Top is terminal. Before a later observed timepoint, non-top states continue.
      if (isAtFinish(route, state.contacts)) continue;
      for (const transition of legalTransitions(route, observations, depth, state)) {
        if (!nextLayer.has(transition.child.key)) nextLayer.set(transition.child.key, transition.child);
      }
    }
    layers.push(nextLayer);
  }

  const paths: MoveRecord[][] = [];
  let truncated = false;

  if (goalDepth !== null) {
    const good: Set<string>[] = layers.map(layer => new Set(layer.keys()));
    good[goalDepth] = new Set(goalKeys);

    for (let depth = goalDepth - 1; depth >= 0; depth -= 1) {
      const currentLayer = layers[depth];
      const nextGood = good[depth + 1];
      const currentGood = new Set<string>();
      if (!currentLayer || !nextGood) continue;
      for (const state of currentLayer.values()) {
        if (isAtFinish(route, state.contacts)) continue;
        for (const transition of legalTransitions(route, observations, depth, state)) {
          if (nextGood.has(transition.child.key)) {
            currentGood.add(state.key);
            break;
          }
        }
      }
      good[depth] = currentGood;
    }

    const startState = layers[0]?.get(start.key);
    if (startState && good[0]?.has(start.key)) {
      const dfs = (state: ReconState, moves: MoveRecord[]) => {
        if (truncated) return;
        if (state.depth === goalDepth) {
          paths.push([...moves]);
          if (paths.length >= maxCandidates) truncated = true;
          return;
        }
        for (const transition of legalTransitions(route, observations, state.depth, state)) {
          if (!good[state.depth + 1]?.has(transition.child.key)) continue;
          moves.push(transition.record);
          dfs(transition.child, moves);
          moves.pop();
          if (truncated) return;
        }
      };
      dfs(startState, []);
    }
  }

  const topCache = new Map<string, number | null>();
  const candidates: ReconstructionCandidate[] = paths.map(moves => {
    const contacts = [route.start, ...moves.map(item => item.next)].map(item => ({ ...item }));
    const energy = [route.energy, ...moves.map(item => item.energyAfter)];
    const signature = moves.map(item => `${item.move.limb}:${item.move.target}`).join('|') || 'start';
    const reachesFinish = moves.at(-1)?.move.target === route.finish;
    const finalState = contacts.at(-1) ?? route.start;
    const finalEnergy = energy.at(-1) ?? route.energy;
    const cacheKey = contactsKey(finalState, finalEnergy);
    let shortestTopExtension: number | null = reachesFinish ? 0 : null;
    if (!reachesFinish && checkTop) {
      if (topCache.has(cacheKey)) shortestTopExtension = topCache.get(cacheKey) ?? null;
      else {
        shortestTopExtension = shortestTopContinuation(route, finalState, finalEnergy);
        topCache.set(cacheKey, shortestTopExtension);
      }
    }
    return {
      id: signature || 'start',
      signature,
      length: moves.length,
      moves,
      contacts,
      energy,
      reachesFinish,
      canReachTop: reachesFinish || shortestTopExtension !== null,
      shortestTopExtension,
    };
  });

  return {
    candidates,
    minimumActions: goalDepth,
    truncated,
    exploredStates,
    options: {
      requireFinish,
      maxSteps,
      checkTop,
      maxCandidates,
    },
  };
}

/** Feasibility from an arbitrary inferred checkpoint; state + energy is sufficient for the future. */
export function shortestTopContinuation(
  route: Route,
  contacts: Contacts,
  energy: number,
  maxSteps = 14,
): number | null {
  const start: ReconState = {
    key: contactsKey(contacts, energy), depth: 0, contacts: { ...contacts }, energy,
  };
  let layer = new Map([[start.key, start]]);
  const seen = new Set([start.key]);
  for (let depth = 0; depth < maxSteps; depth += 1) {
    const next = new Map<string, ReconState>();
    for (const state of layer.values()) {
      for (const limb of LIMB_ORDER) {
        for (const hold of route.holds) {
          const record = makeRecord(route, state.contacts, state.energy, { limb, target: hold.id });
          if (!record) continue;
          if (record.move.target === route.finish) return depth + 1;
          const key = contactsKey(record.next, record.energyAfter);
          if (seen.has(key)) continue;
          seen.add(key);
          next.set(key, { key, depth: depth + 1, contacts: record.next, energy: record.energyAfter });
        }
      }
    }
    layer = next;
    if (layer.size === 0) return null;
  }
  return null;
}

export function buildAmbiguityReport(candidates: ReconstructionCandidate[]): AmbiguityReport | null {
  if (candidates.length === 0) return null;
  const length = candidates[0].length;
  const moveKeyAt = (candidate: ReconstructionCandidate, stepIndex: number) => {
    const move = candidate.moves[stepIndex]?.move;
    return move ? `${move.limb}:${move.target}` : '';
  };

  let commonPrefixMoves = 0;
  while (commonPrefixMoves < length
    && candidates.every(candidate => moveKeyAt(candidate, commonPrefixMoves)
      === moveKeyAt(candidates[0], commonPrefixMoves))) {
    commonPrefixMoves += 1;
  }

  let commonSuffixMoves = 0;
  while (commonSuffixMoves < length - commonPrefixMoves
    && candidates.every(candidate => moveKeyAt(candidate, length - 1 - commonSuffixMoves)
      === moveKeyAt(candidates[0], length - 1 - commonSuffixMoves))) {
    commonSuffixMoves += 1;
  }

  const contactVariants: ContactVariant[] = [];
  for (let step = 0; step <= length; step += 1) {
    for (const limb of LIMB_ORDER) {
      const candidateIdsByOption: Record<string, string[]> = {};
      for (const candidate of candidates) {
        const holdId = candidate.contacts[step]?.[limb];
        if (!holdId) continue;
        (candidateIdsByOption[holdId] ??= []).push(candidate.id);
      }
      const options = Object.keys(candidateIdsByOption).sort();
      if (options.length > 1) contactVariants.push({ step, limb, options, candidateIdsByOption });
    }
  }

  const moveVariants: MoveVariant[] = [];
  for (let step = 1; step <= length; step += 1) {
    const byKey = new Map<string, MoveVariant['options'][number]>();
    for (const candidate of candidates) {
      const move = candidate.moves[step - 1]?.move;
      if (!move) continue;
      const key = `${move.limb}:${move.target}`;
      let option = byKey.get(key);
      if (!option) {
        option = { key, move, label: key, candidateIds: [] };
        byKey.set(key, option);
      }
      option.candidateIds.push(candidate.id);
    }
    const options = [...byKey.values()].sort((a, b) => a.key.localeCompare(b.key));
    if (options.length > 1) moveVariants.push({ step, options });
  }

  const ambiguousHoldIds = [...new Set(contactVariants.flatMap(variant => variant.options))].sort();
  return {
    candidateCount: candidates.length,
    commonPrefixMoves,
    commonSuffixMoves,
    sharedMoveKeys: candidates[0].moves.slice(0, commonPrefixMoves).map(record => `${record.move.limb}:${record.move.target}`),
    contactVariants,
    moveVariants,
    ambiguousHoldIds,
  };
}

export function rankActionQueries(
  candidates: ReconstructionCandidate[],
  observations: Observation[] = [],
): ActionQuery[] {
  if (candidates.length <= 1) return [];
  const length = candidates[0].length;
  const queries: ActionQuery[] = [];
  for (let step = 1; step <= length; step += 1) {
    const byKey = new Map<string, ActionQuery['outcomes'][number]>();
    for (const candidate of candidates) {
      const move = candidate.moves[step - 1]?.move;
      if (!move) continue;
      const key = `${move.limb}:${move.target}`;
      let outcome = byKey.get(key);
      if (!outcome) {
        outcome = { key, label: key, move, count: 0, candidateIds: [] };
        byKey.set(key, outcome);
      }
      outcome.count += 1;
      outcome.candidateIds.push(candidate.id);
    }
    const outcomes = [...byKey.values()].sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
    if (outcomes.length < 2) continue;
    const total = candidates.length;
    const largestBranch = Math.max(...outcomes.map(outcome => outcome.count));
    const vagueObservationIds = moveObservationsAt(observations, step)
      .filter(item => !item.limb || !item.target)
      .map(item => item.id);
    queries.push({
      step,
      vagueObservationIds,
      outcomes,
      total,
      largestBranch,
      worstCaseRemaining: largestBranch,
      worstCaseEliminated: total - largestBranch,
    });
  }
  return queries.sort((a, b) =>
    b.worstCaseEliminated - a.worstCaseEliminated
    || b.outcomes.length - a.outcomes.length
    || Number(b.vagueObservationIds.length > 0) - Number(a.vagueObservationIds.length > 0)
    || a.step - b.step);
}

export function recommendActionQuery(
  candidates: ReconstructionCandidate[],
  observations: Observation[] = [],
): ActionQuery | null {
  return rankActionQueries(candidates, observations)[0] ?? null;
}

/** Greedy deletion gives an inclusion-minimal set of notes that is already unsat. */
export function findConflictCore(
  route: Route,
  observations: Observation[],
  options: SolveReconstructionOptions = {},
): ConflictResult | null {
  const solveOptions = { ...options, maxCandidates: 1 };
  if (solveReconstruction(route, observations, solveOptions).candidates.length > 0) return null;

  let core = [...observations];
  for (const observation of observations) {
    const trial = core.filter(item => item.id !== observation.id);
    if (solveReconstruction(route, trial, solveOptions).candidates.length === 0) core = trial;
  }
  const removedObservationIds = observations
    .filter(item => !core.some(coreItem => coreItem.id === item.id))
    .map(item => item.id);
  const ids = core.map(item => item.id);
  const explanation = core.length === 0
    ? '路线本身在限定步数内找不到满足目标的合法动作。'
    : core.length === 1
      ? `观测 ${ids.join('、')} 单独就与路线动作规则冲突，足以造成无解。`
      : `观测 ${ids.join('、')} 组合后已经无解；逐条删除验证表明这是一组足以无解的极小观测核心。`;
  return { conflict: true, core, removedObservationIds, explanation };
}
