<script setup lang="ts">
import { ChevronLeft, ChevronRight, X } from 'lucide-vue-next';
import type { Attempt, MoveRecord } from '../../../shared/types';
import { limbNames } from '../../limbs';
import { failures } from '../../actions';

defineProps<{ attempt: Attempt; frame: MoveRecord; step: number }>();
defineEmits<{ jump: [index: number]; close: [] }>();
</script>

<template>
  <section class="console-section replay" aria-label="动作回看">
    <div class="section-heading"><h2>动作回看</h2>
      <button class="icon-button" aria-label="关闭回看" @click="$emit('close')"><X :size="17" /></button>
    </div>
    <div class="review-nav">
      <button class="icon-button" aria-label="上一步" :disabled="step === 0" @click="$emit('jump',step-1)"><ChevronLeft :size="17" /></button>
      <b>第 {{ step + 1 }} / {{ attempt.moves.length }} 步</b>
      <button class="icon-button" aria-label="下一步" :disabled="step === attempt.moves.length - 1" @click="$emit('jump',step+1)"><ChevronRight :size="17" /></button>
    </div>
    <dl class="action-data">
      <div><dt>{{ limbNames[frame.move.limb] }}</dt><dd>{{ frame.before[frame.move.limb] }} → {{ frame.move.target }}</dd></div>
      <div><dt>体力变化</dt><dd>{{ frame.energyBefore }} → {{ frame.energyAfter }}</dd></div>
      <div><dt>离点支撑余量</dt><dd>{{ frame.support.margin }}</dd></div>
      <div><dt>落点支撑余量</dt><dd>{{ frame.landing.margin }}</dd></div>
    </dl>
    <p v-if="frame.failure" class="action-warning" role="status">{{ failures[frame.failure] }}</p>
    <section v-if="attempt.reconstruction" class="record-provenance" aria-label="复原记录溯源">
      <h3>动作复原记录</h3>
      <p>该尝试来自候选 <code>{{ attempt.reconstruction.candidateId }}</code>，最少 {{ attempt.reconstruction.minimumActions }} 步。</p>
      <ul>
        <li v-for="(entry, index) in attempt.reconstruction.entries" :key="entry.step + '-' + index" :class="entry.kind">
          <span class="source-badge" :class="entry.kind">{{ entry.kind === 'observation' ? '原观测' : entry.kind === 'witness' ? '补录目击' : '推断步骤' }}</span>
          <small>检查点/步骤序号 {{ entry.step }}</small>
          <small v-if="entry.observationIds?.length">关联观测 {{ entry.observationIds.join('、') }}</small>
          <span>{{ entry.text }}</span>
        </li>
      </ul>
    </section>
  </section>
</template>
