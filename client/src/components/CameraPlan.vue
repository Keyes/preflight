<script setup lang="ts">
import { computed } from 'vue'
import type { CameraRow } from '../domain/exportLists'
import { viewWedge, type FloorPlan, type Sheet } from '../domain/plan'
import PlanDrawing from './PlanDrawing.vue'

/** The camera plan: every camera with its number and what its picture reaches from left to right. */
const props = defineProps<{ plan: FloorPlan; sheet: Sheet; rows: readonly CameraRow[] }>()

/** How far a camera's view is drawn, mm: it says the angle, not how far the camera sees. */
const REACH = 32

const cameras = computed(() =>
  props.rows.map((row) => {
    const at = props.sheet.toPage(row.view.position[0], row.view.position[2])
    const wedge = viewWedge(row.view.rotation, row.focalLength)
    const edge = (angle: number) => {
      const onPage = angle - props.sheet.yaw
      return `${at[0] + Math.sin(onPage) * REACH} ${at[1] - Math.cos(onPage) * REACH}`
    }
    const path = wedge && `M${at.join(' ')}L${edge(wedge[0])}A${REACH} ${REACH} 0 ${wedge[1] - wedge[0] > Math.PI ? 1 : 0} 1 ${edge(wedge[1])}Z`
    return { row, at, path }
  }),
)
</script>

<template>
  <PlanDrawing :plan="plan" :sheet="sheet">
    <template v-for="{ row, path } in cameras" :key="row.view.id">
      <path v-if="path" :d="path" fill="#2563eb" fill-opacity="0.12" stroke="#2563eb" stroke-width="0.25" stroke-linejoin="round" />
    </template>
    <g v-for="{ row, at } in cameras" :key="row.view.id" :transform="`translate(${at[0]} ${at[1]})`">
      <circle r="2.6" fill="#1d4ed8" stroke="#fff" stroke-width="0.4" />
      <text y="1.05" font-size="3" font-weight="700" text-anchor="middle" fill="#fff">{{ row.number }}</text>
    </g>
  </PlanDrawing>
</template>
