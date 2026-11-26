<script setup lang="ts">
import { computed } from 'vue';
import { Activity, ChevronRight, Mountain, Target } from 'lucide-vue-next';
import { RouteList, WallBoard } from '../features/wall';
import { ClimberPose, LimbControls, limbNames } from '../features/limbs';
import { StaminaGauge } from '../features/stamina';
import { ActionPanel } from '../features/actions';
import { AttemptList, AttemptReview } from '../features/records';
import { ReconstructionPanel } from '../features/reconstruction';
import { useChallenge } from './useChallenge';

const {
  routeId, shownRoute, route, shownContacts, selected, shownStates, shownBalance, targetMark, locked,
  remaining, max, preview, result, target, moves, attempts, active, frame, step, stored,
  start, resetBoard, chooseLimb, chooseHold, execute, open, close, jump,
  reconstruction, mode, setMode, confirmCandidate, trialNext, restartTrial, browseCandidates,
} = useChallenge();

const {
  caseTitle: reconCaseTitle,
  observations: reconObservations,
  solution: reconSolution,
  ambiguity: reconAmbiguity,
  recommendedQuery: reconRecommendation,
  conflict: reconConflict,
  orderTraps: reconOrderTraps,
  candidates: reconCandidates,
  selectedCandidate: reconSelectedCandidate,
  selectedCandidateId: reconSelectedCandidateId,
  confirmedCandidateId: reconConfirmedCandidateId,
  inspectStep: reconInspectStep,
  selectCandidate,
  setInspectStep,
  recordOutcomeWitness,
  removeObservation,
  loadCoachCase,
  loadConflictCase,
} = reconstruction;

const caption = computed(() => active.value ? '历史记录 · 第 ' + (step.value + 1) + ' 步'
  : mode.value === 'reconstruct' ? '动作复原 · 离散候选与试爬'
  : result.value === 'success' ? '完攀 · ' + moves.value.length + ' 步'
    : result.value === 'fall' ? '坠落 · 可从挑战记录回看'
      : limbNames[selected.value] + ' · ' + moves.value.length + ' 步');
</script>

<template>
  <header class="masthead">
    <div class="brand"><span class="brand-icon"><Mountain :size="24" /></span><strong>CRUX</strong><span>攀岩路线挑战</span></div>
    <div class="top-status"><i></i> {{ active ? '历史回看' : mode === 'reconstruct' ? '手记复原' : result === 'success' ? '已完攀' : result === 'fall' ? '已结束' : '抱石挑战' }}</div>
  </header>

  <main class="workspace">
    <nav class="mode-tabs" aria-label="工具模式">
      <button type="button" :class="{ active: mode === 'climb' }" @click="setMode('climb')">自由攀爬</button>
      <button type="button" :class="{ active: mode === 'reconstruct' }" @click="setMode('reconstruct')">动作复原工具</button>
    </nav>

    <div class="dashboard">
      <RouteList :active="routeId" :reviewing="Boolean(active)" @choose="start" />
      <WallBoard :route="shownRoute" :states="shownStates" :locked="locked" :caption="caption" @choose="chooseHold" @reset="resetBoard">
        <template #climber>
          <ClimberPose :route="shownRoute" :contacts="shownContacts" :selected="frame?.move.limb ?? selected"
            :attempted="frame?.failure ? frame.move.target : targetMark?.id" />
        </template>
      </WallBoard>
      <aside class="console" aria-label="攀岩控制台">
        <div class="console-head"><Target :size="18" /><b>攀岩控制台</b></div>
        <div v-if="frame && active">
          <StaminaGauge :remaining="frame.energyAfter" :max="shownRoute.energy" :pending="0" />
          <AttemptReview :attempt="active" :frame="frame" :step="step" @jump="jump" @close="close" />
        </div>
        <template v-else-if="mode === 'reconstruct'">
          <StaminaGauge :remaining="remaining" :max="max" :pending="0" />
          <div class="balance-line"><span><Activity :size="15" /> 当前支撑</span><b>{{ shownBalance.margin }} 余量</b></div>
          <section class="console-section recon-console-summary" aria-label="复原快捷控制">
            <h2>复原求解</h2>
            <p v-if="reconConflict" class="action-warning" role="alert">笔记冲突，当前观测组无解；下方已给出足以无解的核心。</p>
            <p v-else><b>{{ reconSolution.minimumActions ?? '—' }}</b> 个最少动作 · <b>{{ reconCandidates.length }}</b> 条候选</p>
            <p class="recon-console-hint">紫/金色虚环是候选间真正不同的接触；白色为当前检查姿势。</p>
            <button
              v-if="reconSelectedCandidate && reconSelectedCandidate.id !== reconConfirmedCandidateId"
              type="button" class="execute"
              @click="confirmCandidate(reconSelectedCandidate.id)"
            >确认候选并试爬 <ChevronRight :size="17" /></button>
            <button
              v-else-if="reconConfirmedCandidateId"
              type="button" class="execute"
              :disabled="moves.length >= (reconSelectedCandidate?.length ?? 0) || Boolean(result)"
              @click="trialNext"
            >逐步试爬（第 {{ moves.length + 1 }} 步） <ChevronRight :size="17" /></button>
            <button v-if="reconConfirmedCandidateId" type="button" class="review-button inline" @click="restartTrial">重新试爬</button>
          </section>
        </template>
        <template v-else>
          <StaminaGauge :remaining="remaining" :max="max" :pending="preview?.cost ?? 0" />
          <div class="balance-line"><span><Activity :size="15" /> 当前支撑</span><b>{{ shownBalance.margin }} 余量</b></div>
          <LimbControls :contacts="shownContacts" :selected="selected" :locked="locked" @choose="chooseLimb" />
          <ActionPanel :preview="preview" :invalid-target="Boolean(target && !preview)" :locked="locked" @execute="execute" />
          <button v-if="result" class="review-button" @click="attempts[0] && open(attempts[0])">回看本次挑战 <ChevronRight :size="16" /></button>
        </template>
      </aside>
    </div>

    <ReconstructionPanel
      v-if="mode === 'reconstruct'"
      :route="route"
      :case-title="reconCaseTitle"
      :observations="reconObservations"
      :solution="reconSolution"
      :ambiguity="reconAmbiguity"
      :recommendation="reconRecommendation"
      :conflict="reconConflict"
      :order-traps="reconOrderTraps"
      :candidates="reconCandidates"
      :selected-candidate="reconSelectedCandidate"
      :selected-candidate-id="reconSelectedCandidateId"
      :confirmed-candidate-id="reconConfirmedCandidateId"
      :inspect-step="reconInspectStep"
      :trial-count="moves.length"
      :result="result"
      @select="selectCandidate"
      @confirm="confirmCandidate"
      @witness="recordOutcomeWitness"
      @remove-observation="removeObservation"
      @load-coach="loadCoachCase"
      @load-conflict="loadConflictCase"
      @inspect="setInspectStep"
      @next-trial="trialNext"
      @restart-trial="restartTrial"
      @browse="browseCandidates"
    />

    <AttemptList :attempts="attempts" :stored="stored" @open="open" />
  </main>
</template>
