import { computed, ref } from 'vue';
import type { Limb } from '../shared/types';
import { holdAt, routes, useWall } from '../features/wall';
import { balance, useLimbs } from '../features/limbs';
import { useStamina } from '../features/stamina';
import { useActions } from '../features/actions';
import { useRecords } from '../features/records';
import { useReconstruction } from '../features/reconstruction/model/useReconstruction';

export function useChallenge() {
  const wall = useWall();
  const limbs = useLimbs(wall.route.value.start);
  const stamina = useStamina(wall.route.value.energy);
  const actions = useActions(wall.route, limbs.contacts, limbs.selected, stamina.remaining);
  const records = useRecords();
  const reconstruction = useReconstruction(wall.route);
  const mode = ref<'climb' | 'reconstruct'>('climb');

  const shownRoute = computed(() => routes.find(item => item.id === records.active.value?.routeId) ?? wall.route.value);
  const trialNextMove = computed(() => {
    const candidate = reconstruction.confirmedCandidate.value;
    return candidate?.moves[actions.moves.value.length]?.move ?? null;
  });
  const shownContacts = computed(() => {
    const frame = records.frame.value;
    if (frame) return frame.failure ? frame.before : frame.next;
    if (mode.value === 'reconstruct' && !reconstruction.confirmedCandidate.value) {
      const candidate = reconstruction.selectedCandidate.value;
      const step = reconstruction.inspectStep.value;
      return candidate?.contacts[step] ?? wall.route.value.start;
    }
    return limbs.contacts.value;
  });
  const shownBalance = computed(() => balance(shownRoute.value, shownContacts.value));
  const targetMark = computed(() => {
    const target = records.frame.value?.move.target
      ?? actions.target.value
      ?? (mode.value === 'reconstruct' && reconstruction.confirmedCandidate.value ? trialNextMove.value?.target : null);
    return target ? holdAt(shownRoute.value, target) : null;
  });
  const shownStates = computed(() => {
    if (records.active.value) {
      return {
        ...Object.fromEntries(Object.values(shownContacts.value).map(id => [id, 'occupied'])),
        ...(targetMark.value ? { [targetMark.value.id]: 'target' } : {}),
      };
    }
    if (mode.value === 'reconstruct') {
      const states: Record<string, string> = {};
      for (const id of reconstruction.ambiguity.value?.ambiguousHoldIds ?? []) states[id] = 'ambiguous';
      for (const id of Object.values<string>(shownContacts.value)) states[id] = 'occupied';
      if (targetMark.value) states[targetMark.value.id] = 'target';
      return states;
    }
    return actions.states.value;
  });
  const locked = computed(() => Boolean(
    records.active.value || actions.result.value || mode.value === 'reconstruct',
  ));

  function resetEngine() {
    limbs.reset(wall.route.value.start);
    stamina.reset(wall.route.value.energy);
    actions.reset();
  }

  function start(id: string) {
    records.close();
    wall.choose(id);
    resetEngine();
    if (mode.value === 'reconstruct') {
      if (id === 'cedar') reconstruction.loadCoachCase();
      else reconstruction.clearObservations();
    }
  }

  function resetBoard() {
    records.close();
    resetEngine();
    if (mode.value === 'reconstruct') {
      if (reconstruction.confirmedCandidateId.value) {
        const candidate = reconstruction.confirmedCandidate.value;
        limbs.selected.value = candidate?.moves[0]?.move.limb ?? 'lh';
      } else {
        reconstruction.setInspectStep(0);
      }
    }
  }

  function setMode(next: 'climb' | 'reconstruct') {
    if (mode.value === next) return;
    mode.value = next;
    records.close();
    reconstruction.cancelTrial();
    resetEngine();
  }

  function chooseLimb(limb: Limb) {
    if (locked.value) return;
    limbs.selected.value = limb;
    actions.target.value = null;
  }

  function chooseHold(id: string) {
    if (mode.value === 'reconstruct' || locked.value) return;
    actions.choose(id);
  }

  function commitAction() {
    const move = actions.execute();
    if (!move) return null;
    stamina.spend(move.cost);
    if (!move.failure) limbs.land(move.next);
    if (actions.result.value) {
      const meta = mode.value === 'reconstruct' ? reconstruction.buildRecordMeta() : undefined;
      records.add(wall.route.value.id, actions.result.value, actions.moves.value, meta);
    }
    return move;
  }

  function execute() {
    if (locked.value) return;
    commitAction();
  }

  function confirmCandidate(id: string) {
    const candidate = reconstruction.confirmCandidate(id);
    if (!candidate) return;
    mode.value = 'reconstruct';
    records.close();
    resetEngine();
    limbs.selected.value = candidate.moves[0]?.move.limb ?? 'lh';
  }

  function trialNext() {
    if (records.active.value || actions.result.value) return;
    const candidate = reconstruction.confirmedCandidate.value;
    if (!candidate) return;
    const record = candidate.moves[actions.moves.value.length];
    if (!record) return;
    limbs.selected.value = record.move.limb;
    actions.target.value = record.move.target;
    const executed = commitAction();
    if (executed) limbs.selected.value = candidate.moves[actions.moves.value.length]?.move.limb ?? record.move.limb;
  }

  function restartTrial() {
    const candidate = reconstruction.confirmedCandidate.value;
    records.close();
    resetEngine();
    if (candidate) limbs.selected.value = candidate.moves[0]?.move.limb ?? 'lh';
  }

  function browseCandidates() {
    reconstruction.cancelTrial();
    records.close();
    resetEngine();
  }

  return {
    ...wall, ...limbs, ...stamina, ...actions, ...records,
    reconstruction, mode, trialNextMove, shownRoute, shownContacts, shownBalance,
    targetMark, shownStates, locked, start, resetBoard, setMode, chooseLimb,
    chooseHold, execute, confirmCandidate, trialNext, restartTrial, browseCandidates,
  };
}
