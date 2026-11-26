import type { Contacts, Limb, Move, MoveRecord } from '../../../shared/types';

export type ObservationSource = 'note' | 'witness';
export type LimbClass = 'hand' | 'foot';

interface ObservationBase {
  id: string;
  source: ObservationSource;
  label: string;
}

/** A coach timepoint: after `after` completed actions. */
export interface TimepointObservation extends ObservationBase {
  kind: 'timepoint';
  after: number;
  contacts: Partial<Contacts>;
  energyMin?: number;
  energyMax?: number;
}

/** A partial or complete memory of the action at 1-based `step`. */
export interface MoveObservation extends ObservationBase {
  kind: 'move';
  step: number;
  limb?: Limb;
  limbs?: Limb[];
  limbClass?: LimbClass;
  target?: string;
}

export type Observation = TimepointObservation | MoveObservation;

export interface ReconstructionCandidate {
  id: string;
  signature: string;
  length: number;
  moves: MoveRecord[];
  contacts: Contacts[];
  energy: number[];
  reachesFinish: boolean;
  canReachTop: boolean;
  shortestTopExtension: number | null;
}

export interface SolveReconstructionOptions {
  /** End at route.finish. Defaults to true. */
  requireFinish?: boolean;
  maxSteps?: number;
  /** Safety cap for enumeration. The normal coach-note cases are far below it. */
  maxCandidates?: number;
  /** Compute a top-continuation feasibility for every candidate. */
  checkTop?: boolean;
}

export interface SolveReconstructionResult {
  candidates: ReconstructionCandidate[];
  minimumActions: number | null;
  truncated: boolean;
  exploredStates: number;
  options: Required<Omit<SolveReconstructionOptions, 'maxCandidates'>> & { maxCandidates: number };
}

export interface ContactVariant {
  step: number;
  limb: Limb;
  options: string[];
  candidateIdsByOption: Record<string, string[]>;
}

export interface MoveVariant {
  step: number;
  options: Array<{
    key: string;
    move: Move;
    label: string;
    candidateIds: string[];
  }>;
}

export interface AmbiguityReport {
  candidateCount: number;
  commonPrefixMoves: number;
  commonSuffixMoves: number;
  sharedMoveKeys: string[];
  contactVariants: ContactVariant[];
  moveVariants: MoveVariant[];
  ambiguousHoldIds: string[];
}

export interface ActionQueryOutcome {
  key: string;
  label: string;
  move: Move;
  count: number;
  candidateIds: string[];
}

export interface ActionQuery {
  step: number;
  vagueObservationIds: string[];
  outcomes: ActionQueryOutcome[];
  total: number;
  largestBranch: number;
  worstCaseRemaining: number;
  worstCaseEliminated: number;
}

export interface ConflictResult {
  conflict: boolean;
  core: Observation[];
  removedObservationIds: string[];
  explanation: string;
}

export interface TrialStepRecord {
  index: number;
  source: 'inferred' | 'witness' | 'observation';
  observationIds: string[];
  text: string;
  move?: Move;
  holdIds?: string[];
}
