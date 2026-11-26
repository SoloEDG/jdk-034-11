<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  Check, ChevronLeft, ChevronRight, Eye, Footprints, GitBranch, Play,
  RotateCcw, TriangleAlert, X,
} from 'lucide-vue-next';
import type { Limb, Move, Route } from '../../../shared/types';
import { failures } from '../../actions';
import { LIMB_NAMES, formatEnergyRange, formatMove, moveKeyText } from '../lib/labels';
import type { OrderAlternative } from '../lib/order';
import type {
  ActionQuery, AmbiguityReport, ConflictResult, Observation, ReconstructionCandidate,
  SolveReconstructionResult,
} from '../lib/types';

const props = defineProps<{
  route: Route;
  caseTitle: string;
  observations: Observation[];
  solution: SolveReconstructionResult;
  ambiguity: AmbiguityReport | null;
  recommendation: ActionQuery | null;
  conflict: ConflictResult | null;
  orderTraps: OrderAlternative[];
  candidates: ReconstructionCandidate[];
  selectedCandidate: ReconstructionCandidate | null;
  selectedCandidateId: string | null;
  confirmedCandidateId: string | null;
  inspectStep: number;
  trialCount: number;
  result: 'success' | 'fall' | null;
}>();

const emit = defineEmits<{
  select: [id: string];
  confirm: [id: string];
  witness: [step: number, move: Move];
  removeObservation: [id: string];
  loadCoach: [];
  loadConflict: [];
  inspect: [step: number];
  nextTrial: [];
  restartTrial: [];
  browse: [];
}>();

const confirmed = computed(() => props.candidates.find(item => item.id === props.confirmedCandidateId) ?? null);
const inspectContacts = computed(() => props.selectedCandidate?.contacts[props.inspectStep] ?? props.route.start);
const inspectEnergy = computed(() => props.selectedCandidate?.energy[props.inspectStep] ?? props.route.energy);
const remainingTrialSteps = computed(() => confirmed.value ? confirmed.value.length - props.trialCount : 0);
const witnessStep = ref(props.recommendation?.step ?? 1);
const witnessLimb = ref<Limb>(props.recommendation?.outcomes[0]?.move.limb ?? 'lh');
const witnessTarget = ref(props.recommendation?.outcomes[0]?.move.target ?? props.route.holds[0]?.id ?? '01');

watch(() => props.recommendation, query => {
  if (!query) return;
  witnessStep.value = query.step;
  witnessLimb.value = query.outcomes[0]?.move.limb ?? witnessLimb.value;
  witnessTarget.value = query.outcomes[0]?.move.target ?? witnessTarget.value;
}, { immediate: true });

function submitWitness() {
  emit('witness', witnessStep.value, { limb: witnessLimb.value, target: witnessTarget.value });
}

function moveObservationsAt(step: number) {
  return props.observations.filter((item): item is Extract<Observation, { kind: 'move' }> =>
    item.kind === 'move' && item.step === step);
}
function exactWitnessFor(step: number, move: Move) {
  return moveObservationsAt(step).find(item => item.source === 'witness'
    && item.limb === move.limb && item.target === move.target);
}
function stepStatus(step: number) {
  if (!confirmed.value) return 'preview';
  if (step <= props.trialCount) return 'done';
  if (step === props.trialCount + 1) return 'next';
  return 'pending';
}
function failureText(failure: keyof typeof failures | null | undefined) {
  return failure ? failures[failure] : '';
}
function firstFailureWitness(alt: OrderAlternative) {
  const index = alt.steps.findIndex(step => !step.preview || step.preview.failure);
  const move = index >= 0 ? alt.moves[index] : null;
  return index >= 0 && move ? { step: 6 + index, move } : null;
}
function emitTrapWitness(alt: OrderAlternative) {
  const witness = firstFailureWitness(alt);
  if (witness) emit('witness', witness.step, witness.move);
}
</script>

<template>
  <section class="recon-panel" aria-label="动作复原工具">
    <header class="recon-header">
      <div class="recon-title"><Footprints :size="20" /><div><h2>动作复原工具</h2><p>指定路线：{{ route.name }}（{{ route.grade }}） · 离散动作搜索 · 不做插值补画</p></div></div>
      <div class="recon-header-actions">
        <button type="button" class="recon-ghost" @click="emit('loadCoach')">教练手记</button>
        <button type="button" class="recon-ghost danger" @click="emit('loadConflict')">载入冲突笔记</button>
      </div>
    </header>

    <div class="recon-grid">
      <div class="recon-main">
        <div v-if="conflict" class="recon-conflict" role="alert">
          <h3><TriangleAlert :size="18" /> 观测相互冲突：当前笔记无解</h3>
          <p>{{ conflict.explanation }}</p>
          <div class="conflict-core">
            <span class="conflict-core-label">足以无解的观测组：</span>
            <span v-for="item in conflict.core" :key="item.id" class="obs-chip core">
              <code>{{ item.id }}</code>{{ item.label }}
              <button type="button" :aria-label="'移除观测 ' + item.id" @click="emit('removeObservation', item.id)"><X :size="13" /></button>
            </span>
          </div>
          <button type="button" class="recon-primary small" @click="emit('loadCoach')">回到可解的教练手记</button>
        </div>

        <template v-else-if="candidates.length">
          <div class="recon-summary">
            <div><b>{{ solution.minimumActions }}</b><span>个最少动作</span></div>
            <div><b>{{ candidates.length }}</b><span>条全部解</span></div>
            <div><b>{{ solution.exploredStates }}</b><span>搜索状态</span></div>
            <p v-if="solution.truncated" class="action-warning">候选超过安全上限，列表已截断；请补录目击。</p>
          </div>

          <div v-if="recommendation && !confirmedCandidateId" class="recommend-card">
            <div class="section-heading">
              <h3><Eye :size="17" /> 最坏情况下最该补查的未知动作</h3>
              <span>第 {{ recommendation.step }} 步</span>
            </div>
            <p class="recommend-score">
              按“最坏情况下可排除更多解”排序，建议补查这一步。查这一步可把 <b>{{ recommendation.total }}</b> 条候选按真实动作分组；最大分支仍有
              <b>{{ recommendation.worstCaseRemaining }}</b> 条，因此最坏也能排除
              <b>{{ recommendation.worstCaseEliminated }}</b> 条解。
              <em v-if="recommendation.vagueObservationIds.length">它正好对应“只记得手变过”的模糊记录。</em>
            </p>
            <p class="witness-hint">点击任一可能结果，即可补录一条目击并立即缩小候选：</p>
            <div class="witness-outcomes">
              <button
                v-for="outcome in recommendation.outcomes"
                :key="outcome.key"
                type="button"
                class="witness-button"
                @click="emit('witness', recommendation.step, outcome.move)"
              >
                <Eye :size="14" /> 目击：{{ formatMove(outcome.move, route) }}
                <span>{{ outcome.count }} 解</span>
              </button>
            </div>
            <form class="witness-form" aria-label="自定义补录目击" @submit.prevent="submitWitness">
              <label>步骤
                <input v-model.number="witnessStep" type="number" min="1" :max="selectedCandidate?.length ?? solution.minimumActions ?? 12" />
              </label>
              <label>肢体
                <select v-model="witnessLimb">
                  <option value="lh">左手</option><option value="rh">右手</option>
                  <option value="lf">左脚</option><option value="rf">右脚</option>
                </select>
              </label>
              <label>岩点
                <select v-model="witnessTarget">
                  <option v-for="hold in route.holds" :key="hold.id" :value="hold.id">{{ hold.id }} · {{ hold.kind }}</option>
                </select>
              </label>
              <button type="submit" class="recon-primary small"><Eye :size="14" /> 补录目击</button>
            </form>
          </div>

          <div v-if="ambiguity" class="ambiguity-card">
            <div class="section-heading"><h3><GitBranch :size="17" />共享部分之后，真正存在歧义的接触</h3></div>
            <p class="ambiguity-prefix">
              所有解共享前 <b>{{ ambiguity.commonPrefixMoves }}</b> 个动作；
              <template v-if="ambiguity.commonSuffixMoves">末尾还共享 <b>{{ ambiguity.commonSuffixMoves }}</b> 步。</template>
              下列接触的候选集合不同，才标记为歧义；相同姿势不会被重复标成歧义。
            </p>
            <div class="shared-lane" aria-label="所有候选共享的动作">
              <span class="shared-label">共享部分</span>
              <code v-for="(key, index) in ambiguity.sharedMoveKeys" :key="key + index" class="shared-move">{{ index + 1 }}. {{ moveKeyText(key) }}</code>
              <span class="shared-arrow">→ 共享段之后只标记集合不同的接触</span>
              <button type="button" class="recon-ghost small" @click="emit('inspect', ambiguity.commonPrefixMoves + 1)">定位共享段后的歧义</button>
            </div>
            <div v-if="ambiguity.contactVariants.length" class="variant-list">
              <div v-for="variant in ambiguity.contactVariants" :key="variant.step + '-' + variant.limb" class="variant-row">
                <span class="variant-step">第 {{ variant.step }} 步后</span>
                <b>{{ LIMB_NAMES[variant.limb] }}</b>
                <span v-for="holdId in variant.options" :key="holdId" class="hold-chip ambiguous">{{ holdId }}</span>
              </div>
            </div>
            <p v-else class="empty">所有候选的接触完全一致，只剩动作路径或体力差异。</p>
          </div>

          <div v-if="orderTraps.length" class="order-trap-card">
            <h3><TriangleAlert :size="16" /> 相同最终姿势 ≠ 可互换的换脚次序</h3>
            <p>第 5 步后到第 7 步后的两只脚都改变。求解器逐步验算每种离散次序；终点相同也不能合并，更不能插值。</p>
            <div class="order-list">
              <div v-for="alt in orderTraps" :key="alt.key" class="order-alt" :class="{ valid: alt.valid, invalid: !alt.valid }">
                <div class="order-alt-head">
                  <span class="order-badge">{{ alt.valid ? '合法次序' : '已排除' }}</span>
                  <code v-for="move in alt.moves" :key="move.limb" class="order-move">{{ formatMove(move, route) }}</code>
                </div>
                <div v-for="step in alt.steps" :key="step.order" class="order-step">
                  <span>{{ step.order }}. {{ formatMove(step.move, route) }}</span>
                  <template v-if="step.preview">
                    <small>离点 {{ step.preview.support.margin }} / 落点 {{ step.preview.landing.margin }}</small>
                    <b v-if="step.preview.failure" class="order-fail">{{ failureText(step.preview.failure) }}</b>
                    <Check v-else :size="15" />
                  </template>
                  <b v-else class="order-fail">{{ alt.failureText }}</b>
                </div>
                <p v-if="!alt.valid" class="action-warning">{{ alt.failureText }}；即使两步后的姿势相同，这条历史也不能到顶。</p>
                <button
                  v-if="firstFailureWitness(alt)"
                  type="button"
                  class="recon-ghost small danger trap-witness"
                  @click="emitTrapWitness(alt)"
                >把首个失衡动作补录为目击，查看无解核心</button>
                <p v-else class="order-ok">每一步支撑均非负，保留为合法历史。</p>
              </div>
            </div>
          </div>

          <div class="candidate-heading">
            <h3>所有满足观测的最少动作解（{{ candidates.length }}）</h3>
            <span>点击卡片检查离散步骤；确认后用现有规则逐步试爬</span>
          </div>
          <div class="candidate-list">
            <article
              v-for="(candidate, index) in candidates"
              :key="candidate.id"
              class="candidate-card"
              :class="{ selected: candidate.id === selectedCandidateId, confirmed: candidate.id === confirmedCandidateId }"
            >
              <button type="button" class="candidate-select" @click="emit('select', candidate.id)">
                <span class="candidate-index">解 {{ index + 1 }}</span>
                <span class="candidate-moves">
                  <code v-for="record in candidate.moves" :key="record.move.limb + record.move.target + record.energyAfter">
                    {{ formatMove(record.move, route) }}
                  </code>
                </span>
                <span class="candidate-tags">
                  <em v-if="candidate.reachesFinish" class="tag top">到顶 · {{ candidate.length }} 步</em>
                  <em v-else-if="candidate.canReachTop" class="tag top">还可到顶 · 续 {{ candidate.shortestTopExtension }} 步</em>
                  <em v-else class="tag fall">无法到顶</em>
                </span>
              </button>

              <div v-if="candidate.id === selectedCandidateId" class="candidate-inspect">
                <div class="inspect-controls">
                  <button type="button" class="icon-button" aria-label="上一个离散步骤" :disabled="inspectStep === 0" @click="emit('inspect', inspectStep - 1)"><ChevronLeft :size="16" /></button>
                  <b>离散检查点 {{ inspectStep }} / {{ candidate.length }}</b>
                  <button type="button" class="icon-button" aria-label="下一个离散步骤" :disabled="inspectStep === candidate.length" @click="emit('inspect', inspectStep + 1)"><ChevronRight :size="16" /></button>
                  <span>体力 {{ inspectEnergy }}</span>
                </div>
                <div class="inspect-contacts">
                  <span v-for="limb in ['lh','rh','lf','rf'] as const" :key="limb"><b>{{ LIMB_NAMES[limb] }}</b> {{ inspectContacts[limb] }}</span>
                </div>
                <input
                  class="inspect-range"
                  type="range" min="0" :max="candidate.length" :value="inspectStep"
                  :aria-label="'选择候选 ' + (index + 1) + ' 的离散步骤'"
                  @input="emit('inspect', Number(($event.target as HTMLInputElement).value))"
                />
                <button
                  v-if="candidate.id !== confirmedCandidateId"
                  type="button" class="recon-primary"
                  @click="emit('confirm', candidate.id)"
                ><Play :size="16" /> 确认这个候选并逐步试爬</button>
              </div>
            </article>
          </div>
        </template>

        <div v-else class="recon-conflict" role="status">
          <h3><TriangleAlert :size="18" /> 当前观测在限定步数内没有解</h3>
          <p>可以补录/撤销目击，或载入冲突笔记查看“足以无解”的观测核心。</p>
          <button type="button" class="recon-primary small" @click="emit('loadConflict')">检查冲突样例</button>
        </div>

        <section v-if="confirmed" class="trial-panel" aria-label="候选逐步试爬">
          <div class="trial-head">
            <h3><Play :size="17" /> 正在按确认候选逐步试爬</h3>
            <span>已执行 {{ trialCount }} / {{ confirmed.length }} 步</span>
          </div>
          <div class="trial-actions">
            <button type="button" class="recon-primary" :disabled="remainingTrialSteps <= 0 || Boolean(result)" @click="emit('nextTrial')">
              <Play :size="16" /> {{ trialCount === 0 ? '开始试爬第 1 步' : `试爬第 ${trialCount + 1} 步` }}
            </button>
            <button type="button" class="recon-ghost" @click="emit('restartTrial')"><RotateCcw :size="15" /> 重新逐步试爬</button>
            <button type="button" class="recon-ghost" @click="emit('browse')">返回候选</button>
          </div>
          <p v-if="result === 'success'" class="trial-success"><Check :size="16" /> 已按候选完攀；挑战记录已保存，并保留“原观测 / 推断步骤 / 补录目击”的区别。</p>
          <p v-else-if="result === 'fall'" class="action-warning" role="alert">试爬出现坠落；这说明候选与当前规则或状态不一致。</p>

          <ol class="recon-timeline">
            <li v-for="item in observations.filter(o => o.kind === 'timepoint')" :key="'obs-' + item.id" class="timeline-observation">
              <span class="source-badge" :class="item.source">{{ item.source === 'witness' ? '补录目击' : '原观测' }}</span>
              <code>{{ item.id }}</code><span>{{ item.label }}</span>
              <span v-if="item.kind === 'timepoint'" class="energy-hint">{{ formatEnergyRange(item.energyMin, item.energyMax) }}</span>
            </li>
            <li
              v-for="(record, index) in confirmed.moves"
              :key="'trial-' + index"
              class="timeline-step"
              :class="stepStatus(index + 1)"
            >
              <span class="step-number">{{ index + 1 }}</span>
              <span class="source-badge" :class="exactWitnessFor(index + 1, record.move) ? 'witness' : 'inference'">
                {{ exactWitnessFor(index + 1, record.move) ? '补录目击' : '推断步骤' }}
              </span>
              <b>{{ formatMove(record.move, route) }}</b>
              <small>体力 {{ record.energyBefore }} → {{ record.energyAfter }}；支撑 {{ record.support.margin }}/{{ record.landing.margin }}</small>
              <span v-for="note in moveObservationsAt(index + 1).filter(o => o.source === 'note')" :key="note.id" class="note-clue">
                原观测：{{ note.label }}
              </span>
            </li>
          </ol>
        </section>
      </div>

      <aside class="recon-side">
        <div class="notes-card">
          <div class="section-heading"><h3>观测清单</h3><span>{{ observations.length }} 条</span></div>
          <p class="case-title">{{ caseTitle }}</p>
          <ul class="note-list">
            <li v-for="item in observations" :key="item.id" :class="item.source">
              <span class="source-badge" :class="item.source">{{ item.source === 'witness' ? '补录目击' : '手记' }}</span>
              <div><code>{{ item.id }}</code><p>{{ item.label }}</p></div>
              <button type="button" class="icon-button tiny" :aria-label="'删除观测 ' + item.id" @click="emit('removeObservation', item.id)"><X :size="13" /></button>
            </li>
          </ul>
          <p class="method-note">求解器只沿四肢单步动作搜索，并用现有触及、支撑、体力规则逐步验收；不会在两个时间点之间线性插值。</p>
        </div>
      </aside>
    </div>
  </section>
</template>
