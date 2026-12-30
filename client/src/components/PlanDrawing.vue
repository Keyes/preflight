<script setup lang="ts">
import { computed } from 'vue'
import type { FloorPlan, Sheet } from '../domain/plan'

/** The venue from above on paper, with a grid in the model's coordinates and a scale bar unless it is `bare`; the slot draws on it, in millimeters. */
const props = defineProps<{ plan: FloorPlan; sheet: Sheet; bare?: boolean }>()

/** Meters between two grid lines: at least 2 cm on paper. */
const step = computed(() => [1, 2, 5, 10, 20, 50].find((m) => (m * 1000) / props.sheet.scale >= 20) ?? 100)

/** The grid's lines, each with where its label goes. */
const grid = computed(() => {
  const { x0, x1, z0, z1 } = props.plan.area
  const { toPage } = props.sheet
  const every = (from: number, to: number) => {
    const first = Math.ceil(from / step.value)
    return Array.from({ length: Math.max(0, Math.floor(to / step.value) - first + 1) }, (_, i) => (first + i) * step.value || 0) // || 0: no -0
  }
  return [
    ...every(x0, x1).map((x) => ({ label: `x ${x}`, from: toPage(x, z0), to: toPage(x, z1) })),
    ...every(z0, z1).map((z) => ({ label: `z ${z}`, from: toPage(x0, z), to: toPage(x1, z) })),
  ].map(({ label, from, to }) => {
    const length = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1
    return { label, from, to, at: [from[0] + ((from[0] - to[0]) / length) * 4, from[1] + ((from[1] - to[1]) / length) * 2.4] }
  })
})

/** Line widths are in meters inside the venue's group. */
const onPaper = (mm: number) => (mm * props.sheet.scale) / 1000
</script>

<template>
  <svg class="drawing" :viewBox="`0 0 ${sheet.width} ${sheet.height}`" role="img" aria-label="Plan of the venue from above">
    <rect :width="sheet.width" :height="sheet.height" fill="#fff" />
    <g :transform="sheet.transform" fill="none" stroke-linecap="round">
      <image
        :href="plan.picture"
        :x="plan.area.x0"
        :y="plan.area.z0"
        :width="plan.area.x1 - plan.area.x0"
        :height="plan.area.z1 - plan.area.z0"
        preserveAspectRatio="none"
      />
      <path :d="plan.trusses" stroke="#8aa0c8" :stroke-width="onPaper(0.12)" />
      <path :d="plan.walls" stroke="#222" :stroke-width="onPaper(0.35)" />
    </g>
    <g v-for="line in bare ? [] : grid" :key="line.label" fill="#777" font-size="2.2" text-anchor="middle">
      <line :x1="line.from[0]" :y1="line.from[1]" :x2="line.to[0]" :y2="line.to[1]" stroke="#999" stroke-width="0.08" stroke-dasharray="0.6 0.9" />
      <text :x="line.at[0]" :y="line.at[1] + 0.8">{{ line.label }}</text>
    </g>
    <slot />
    <g v-if="!bare" :transform="`translate(2 ${sheet.height - 3})`" font-size="2.4" fill="#222">
      <rect x="-1" y="-4.4" :width="(step * 1000) / sheet.scale + 12" height="6.4" fill="#fff" />
      <path :d="`M0 -1.6V0H${(step * 1000) / sheet.scale}V-1.6`" fill="none" stroke="#222" stroke-width="0.3" />
      <text :x="(step * 1000) / sheet.scale + 1.5" y="0">{{ step }} m</text>
    </g>
  </svg>
</template>
