<script setup lang="ts">
import { computed } from 'vue'
import type { CameraRow } from '../domain/exportLists'
import { viewWedge, type FloorPlan, type Sheet } from '../domain/plan'
import PlanDrawing from './PlanDrawing.vue'

/** The camera plan: every camera with its number and what its picture reaches from left to right. */
const props = defineProps<{
  plan: FloorPlan
  sheet: Sheet
  rows: readonly CameraRow[]
  /** the id of the one camera a small plan is for: the others are gray, and there is no grid */
  only?: string
}>()

/** How far a camera's view is drawn, mm: it says the angle, not how far the camera sees. */
const REACH = props.only ? 14 : 32

const cameras = computed(() => {
  const rows = props.rows.map((row) => {
    const at = props.sheet.toPage(row.view.position[0], row.view.position[2])
    const wedge = viewWedge(row.view.rotation, row.focalLength)
    const edge = (angle: number) => {
      const onPage = angle - props.sheet.yaw
      return `${at[0] + Math.sin(onPage) * REACH} ${at[1] - Math.cos(onPage) * REACH}`
    }
    const path = wedge && `M${at.join(' ')}L${edge(wedge[0])}A${REACH} ${REACH} 0 ${wedge[1] - wedge[0] > Math.PI ? 1 : 0} 1 ${edge(wedge[1])}Z`
    const lit = !props.only || row.view.id === props.only
    return { row, at, path, lit }
  })
  return rows.sort((a, b) => Number(a.lit) - Number(b.lit)) // the lit one last, so no other covers it
})
</script>

<template>
  <PlanDrawing :plan="plan" :sheet="sheet" :bare="!!only">
    <template v-for="{ row, path, lit } in cameras" :key="row.view.id">
      <path
        v-if="path"
        :d="path"
        :fill="lit ? '#2563eb' : '#9ca3af'"
        :fill-opacity="only && lit ? 0.3 : 0.12"
        :stroke="lit ? '#2563eb' : '#9ca3af'"
        stroke-width="0.25"
        stroke-linejoin="round"
      />
    </template>
    <g v-for="{ row, at, lit } in cameras" :key="row.view.id" :transform="`translate(${at[0]} ${at[1]})`">
      <circle r="2.6" :fill="lit ? '#1d4ed8' : '#9ca3af'" stroke="#fff" stroke-width="0.4" />
      <text y="1.05" font-size="3" font-weight="700" text-anchor="middle" fill="#fff">{{ row.number }}</text>
    </g>
  </PlanDrawing>
</template>
