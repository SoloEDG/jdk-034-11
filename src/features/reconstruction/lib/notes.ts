import type { Observation } from './types';

export const COACH_CASE_ID = 'coach-note-034';

export function createCoachObservations(): Observation[] {
  return [
    {
      id: 'note-t2',
      kind: 'timepoint',
      source: 'note',
      label: '09:14 · 第 2 步后：四肢位置清楚，体力约 84–90',
      after: 2,
      contacts: { lh: '08', rh: '04', lf: '01', rf: '18' },
      energyMin: 84,
      energyMax: 90,
    },
    {
      id: 'note-hand-3',
      kind: 'move',
      source: 'note',
      label: '09:16 · 第 3 步：只记得某只手变过',
      step: 3,
      limbClass: 'hand',
    },
    {
      id: 'note-hand-4',
      kind: 'move',
      source: 'note',
      label: '09:17 · 第 4 步：另一步也只记得是手换点',
      step: 4,
      limbClass: 'hand',
    },
    {
      id: 'note-t5',
      kind: 'timepoint',
      source: 'note',
      label: '09:18 · 第 5 步后：拍到完整姿势，体力约 58–63',
      after: 5,
      contacts: { lh: '11', rh: '14', lf: '01', rf: '18' },
      energyMin: 58,
      energyMax: 63,
    },
    {
      id: 'note-t7',
      kind: 'timepoint',
      source: 'note',
      label: '09:21 · 第 7 步后：换脚后的相同收尾姿势，体力约 42–47',
      after: 7,
      contacts: { lh: '11', rh: '14', lf: '17', rf: '19' },
      energyMin: 42,
      energyMax: 47,
    },
  ];
}

export function createConflictObservations(): Observation[] {
  return [
    ...createCoachObservations().filter(item => item.id !== 'note-t7'),
    {
      id: 'conflict-t3-lh-11',
      kind: 'timepoint',
      source: 'note',
      label: '冲突页 A · 第 3 步后：左手在 11',
      after: 3,
      contacts: { lh: '11' },
    },
    {
      id: 'conflict-t3-lh-08',
      kind: 'timepoint',
      source: 'note',
      label: '冲突页 B · 同一第 3 步后：左手仍在 08',
      after: 3,
      contacts: { lh: '08' },
    },
  ];
}

export function observationTitle(item: Observation) {
  if (item.kind === 'timepoint') return `T+${item.after} 姿态/体力观测`;
  return `第 ${item.step} 步动作观测`;
}
