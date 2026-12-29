<script setup lang="ts">
import type { ModelKind } from '../domain/fixtureBody'

/** A light as the plan and its legend draw it, around (0, 0), in millimeters: its shape says what kind it is, the letter which fixture. */
withDefaults(defineProps<{ kind: ModelKind; letter: string; width?: number; depth?: number; turn?: number }>(), { width: 3.6, depth: 3.6, turn: 0 })
</script>

<template>
  <g stroke="#111" stroke-width="0.25" fill="#fff">
    <g :transform="`rotate(${turn})`">
      <circle v-if="kind === 'moving-head' || kind === 'can'" :r="width / 2" />
      <rect v-else-if="kind === 'scanner'" :x="-width / 2.4" :y="-width / 2.4" :width="width / 1.2" :height="width / 1.2" transform="rotate(45)" />
      <rect v-else :x="-width / 2" :y="-depth / 2" :width="width" :height="depth" :rx="kind === 'box' ? 0.6 : 0" />
      <circle v-if="kind === 'can'" :r="width / 2 - 0.4" stroke-width="0.12" />
    </g>
    <text y="0.75" font-size="2.1" font-weight="700" text-anchor="middle" fill="#111" stroke="none">{{ letter }}</text>
  </g>
</template>
