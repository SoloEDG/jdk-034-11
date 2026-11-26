import { computed, ref, watch, type Ref } from 'vue';
import type { Move, ReconstructionRecordMeta, Route } from '../../../shared/types';
import { formatMove } from '../lib/labels';
import { createCoachObservations, createConflictObservations, COACH_CASE_ID } from '../lib/notes';
import { diagnoseContactOrders, type OrderAlternative } from '../lib/order';
import {
  buildAmbiguityReport,
  findConflictCore,
  recommendActionQuery,
  solveReconstruction,
} from '../lib/solve';
import type {
  ActionQuery,
  AmbiguityReport,
  ConflictResult,
  Observation,
  ReconstructionCandidate,
  SolveReconstructionResult,
} from '../lib/types';

export function useReconstruction(route: Ref<Route>) {
  const caseId = ref<string>(COACH_CASE_ID);
  const caseTitle = ref('教练手记 · 雪松脊线');
  const observations = ref<Observation[]>(createCoachObservations());
  const selectedCandidateId = ref<string | null>(null);
  const confirmedCandidateId = ref<string | null>(null);
  const confirmedObservations = ref<Observation[] | null>(null);
  const inspectStep = ref(0);
  const conflict = ref<ConflictResult | null>(null);

  const solution = computed<SolveReconstructionResult>(() => solveReconstruction(route.value, observations.value, {
    requireFinish: true,
    maxSteps: 12,
    maxCandidates: 1000,
    checkTop: true,
  }));
  const candidates = computed<ReconstructionCandidate[]>(() => solution.value.candidates);
  const ambiguity = computed<AmbiguityReport | null>(() => buildAmbiguityReport(candidates.value));
  const recommendedQuery = computed<ActionQuery | null>(() => recommendActionQuery(candidates.value, observations.value));
  const selectedCandidate = computed(() => candidates.value.find(item => item.id === selectedCandidateId.value) ?? candidates.value[0] ?? null);
  const confirmedCandidate = computed(() => candidates.value.find(item => item.id === confirmedCandidateId.value) ?? null);

  watch(candidates, items => {
    if (!items.some(item => item.id === selectedCandidateId.value)) {
      selectedCandidateId.value = items[0]?.id ?? null;
    }
    if (confirmedCandidateId.value && !items.some(item => item.id === confirmedCandidateId.value)) {
      confirmedCandidateId.value = null;
      confirmedObservations.value = null;
    }
  }, { immediate: true });

  watch([solution, observations], () => {
    conflict.value = candidates.value.length === 0
      ? findConflictCore(route.value, observations.value, { requireFinish: true, maxSteps: 12 })
      : null;
  }, { immediate: true });

  const orderTraps = computed<OrderAlternative[]>(() => {
    const beforeNote = observations.value.find(item => item.id === 'note-t5' && item.kind === 'timepoint');
    const afterNote = observations.value.find(item => item.id === 'note-t7' && item.kind === 'timepoint');
    if (beforeNote?.kind !== 'timepoint' || afterNote?.kind !== 'timepoint') return [];
    const before = beforeNote.contacts;
    const after = afterNote.contacts;
    if (!before.lh || !before.rh || !before.lf || !before.rf
      || !after.lh || !after.rh || !after.lf || !after.rf) return [];
    const energy = selectedCandidate.value?.energy[beforeNote.after] ?? 60;
    return diagnoseContactOrders(
      route.value,
      { lh: before.lh, rh: before.rh, lf: before.lf, rf: before.rf },
      { lh: after.lh, rh: after.rh, lf: after.lf, rf: after.rf },
      energy,
    );
  });

  function selectCandidate(id: string) {
    selectedCandidateId.value = id;
    const candidate = candidates.value.find(item => item.id === id);
    if (candidate) inspectStep.value = Math.min(inspectStep.value, candidate.length);
  }

  function setInspectStep(step: number) {
    const max = selectedCandidate.value?.length ?? 0;
    inspectStep.value = Math.max(0, Math.min(step, max));
  }

  function confirmCandidate(id?: string) {
    const candidate = candidates.value.find(item => item.id === id) ?? selectedCandidate.value;
    if (!candidate) return null;
    selectedCandidateId.value = candidate.id;
    confirmedCandidateId.value = candidate.id;
    confirmedObservations.value = observations.value.map(item => ({ ...item }));
    inspectStep.value = 0;
    return candidate;
  }

  function cancelTrial() {
    confirmedCandidateId.value = null;
    confirmedObservations.value = null;
  }

  function loadCoachCase() {
    caseId.value = COACH_CASE_ID;
    caseTitle.value = '教练手记 · 雪松脊线';
    observations.value = createCoachObservations();
    confirmedCandidateId.value = null;
    confirmedObservations.value = null;
    inspectStep.value = 0;
  }

  function loadConflictCase() {
    caseId.value = 'conflict-demo';
    caseTitle.value = '相互冲突的两页手记';
    observations.value = createConflictObservations();
    confirmedCandidateId.value = null;
    confirmedObservations.value = null;
  }

  function clearObservations() {
    caseId.value = 'blank';
    caseTitle.value = '空白观测表';
    observations.value = [];
    confirmedCandidateId.value = null;
    confirmedObservations.value = null;
  }

  function removeObservation(id: string) {
    observations.value = observations.value.filter(item => item.id !== id);
  }

  function recordOutcomeWitness(step: number, move: Move) {
    observations.value = [
      ...observations.value.filter(item => !(item.kind === 'move'
        && item.source === 'witness'
        && item.step === step)),
      {
        id: `witness-step-${step}-${move.limb}-${move.target}`,
        kind: 'move',
        source: 'witness',
        step,
        limb: move.limb,
        target: move.target,
        label: `补录目击 · 第 ${step} 步：${formatMove(move, route.value)}`,
      },
    ];
  }

  function addTimepointWitness(after: number, contacts: Partial<Record<'lh' | 'rh' | 'lf' | 'rf', string>>, energyMin?: number, energyMax?: number) {
    observations.value.push({
      id: `witness-time-${after}-${Date.now()}`,
      kind: 'timepoint',
      source: 'witness',
      label: `补录目击 · 第 ${after} 步后`,
      after,
      contacts,
      ...(energyMin === undefined ? {} : { energyMin }),
      ...(energyMax === undefined ? {} : { energyMax }),
    });
  }

  function buildRecordMeta(): ReconstructionRecordMeta | undefined {
    const candidate = confirmedCandidate.value;
    const snapshot = confirmedObservations.value ?? observations.value;
    if (!candidate) return undefined;
    const entries: ReconstructionRecordMeta['entries'] = [];

    snapshot.forEach(item => {
      if (item.kind === 'timepoint') {
        entries.push({
          step: item.after,
          kind: item.source === 'witness' ? 'witness' : 'observation',
          observationIds: [item.id],
          text: item.label,
        });
      } else if (item.source === 'note') {
        entries.push({
          step: item.step,
          kind: 'observation',
          observationIds: [item.id],
          text: item.label,
        });
      }
    });

    candidate.moves.forEach((record, index) => {
      const step = index + 1;
      const exactWitness = snapshot.find(item => item.kind === 'move'
        && item.source === 'witness'
        && item.step === step
        && item.limb === record.move.limb
        && item.target === record.move.target);
      const noteClueIds = snapshot.filter(item => item.kind === 'move' && item.step === step).map(item => item.id);
      entries.push({
        step,
        kind: exactWitness ? 'witness' : 'inference',
        observationIds: exactWitness ? [exactWitness.id, ...noteClueIds] : noteClueIds,
        text: exactWitness
          ? `目击确认 ${formatMove(record.move, route.value)}`
          : `推断动作 ${formatMove(record.move, route.value)}`,
      });
    });

    entries.sort((a, b) => a.step - b.step || (a.kind === 'observation' ? -1 : 1));
    return {
      caseId: caseId.value,
      candidateId: candidate.id,
      minimumActions: candidate.length,
      entries,
    };
  }

  return {
    caseId,
    caseTitle,
    observations,
    solution,
    candidates,
    ambiguity,
    recommendedQuery,
    selectedCandidateId,
    selectedCandidate,
    confirmedCandidateId,
    confirmedCandidate,
    inspectStep,
    conflict,
    orderTraps,
    selectCandidate,
    setInspectStep,
    confirmCandidate,
    cancelTrial,
    loadCoachCase,
    loadConflictCase,
    clearObservations,
    removeObservation,
    recordOutcomeWitness,
    addTimepointWitness,
    buildRecordMeta,
  };
}
