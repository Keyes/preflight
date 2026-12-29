<script setup lang="ts">
import { computed } from 'vue'
import type { LightRow } from '../domain/exportLists'
import { placeLabels, type FloorPlan, type Sheet } from '../domain/plan'
import LightSymbol from './LightSymbol.vue'
import PlanDrawing from './PlanDrawing.vue'

/** The light plan: every light with its number, its height over the floor and the way it points. `letters` names each fixture type. */
const props = defineProps<{
  plan: FloorPlan
  sheet: Sheet
  rows: readonly LightRow[]
  beams: ReadonlyMap<string, readonly [number, number, number]>
  letters: ReadonlyMap<string, string>
}>()

/** The smallest a symbol is drawn, mm; a light that is larger at the plan's scale is drawn at its real size. */
const MIN_SIZE = 3.4
/** Lights closer than this on paper are one symbol with a line for each in its label, mm (a tower seen from above). */
const SAME_SPOT = 1
/** A beam closer to straight up or down than this gets no arrow (the horizontal part of its direction). */
const STEEP = 0.15

const FONT = 2
const LINE = 2.2

const lights = computed(() => {
  const { scale, toPage } = props.sheet
  const [ox, oy] = toPage(0, 0)
  const onPage = (dx: number, dz: number) => {
    const [x, y] = toPage(dx, dz)
    const length = Math.hypot(x - ox, y - oy) || 1
    return [(x - ox) / length, (y - oy) / length] as [number, number]
  }
  const spots: { at: [number, number]; rows: LightRow[] }[] = []
  for (const row of props.rows) {
    const at = toPage(row.position[0], row.position[2])
    const spot = spots.find((s) => Math.hypot(s.at[0] - at[0], s.at[1] - at[1]) < SAME_SPOT)
    if (spot) spot.rows.push(row)
    else spots.push({ at, rows: [row] })
  }
  const drawn = spots.map(({ at, rows }) => {
    const [row] = rows
    const real = (meters: number) => Math.max(MIN_SIZE, (meters * 1000) / scale)
    const width = real(row.body.size[0])
    const depth = row.body.kind === 'bar' ? Math.max(2.4, (row.body.size[2] * 1000) / scale) : real(row.body.size[2])
    const [ax, ay] = onPage(...row.across)
    const beam = props.beams.get(row.id)
    const flat = beam ? Math.hypot(beam[0], beam[2]) : 0
    const aim = beam && flat > STEEP ? onPage(beam[0], beam[2]) : undefined
    const lines =
      rows.length === 1 ? [{ number: row.number }, { height: row.height.toFixed(2) }] : rows.map((r) => ({ number: r.number, height: r.height.toFixed(2) }))
    const [cos, sin] = row.body.kind === 'bar' || row.body.kind === 'panel' ? [Math.abs(ax), Math.abs(ay)] : [1, 0]
    // how far the turned symbol reaches from its middle, across and down the page
    const extent = [(cos * width + sin * depth) / 2, (sin * width + cos * depth) / 2] as [number, number]
    const edge = aim ? Math.min(extent[0] / Math.abs(aim[0]), extent[1] / Math.abs(aim[1])) : 0 // where the arrow leaves it
    return { at, row, width, depth, extent, turn: (Math.atan2(ay, ax) * 180) / Math.PI, aim, arrow: edge + 2 + 5 * flat, lines }
  })
  const labels = placeLabels(
    drawn.map(({ at, extent, aim, lines }) => ({
      at,
      reach: extent,
      label: [
        Math.max(...lines.map((l) => `${'number' in l ? l.number : ''} ${'height' in l ? l.height : ''}`.trim().length)) * FONT * 0.6,
        lines.length * LINE,
      ],
      avoid: aim,
    })),
  )
  return drawn.map((light, i) => ({ ...light, label: labels[i] }))
})
</script>

<template>
  <PlanDrawing :plan="plan" :sheet="sheet">
    <!-- arrows first, so symbols and labels lie over them -->
    <g v-for="{ row, at, aim, arrow } in lights" :key="row.id" stroke="#c2410c" stroke-width="0.3" fill="none">
      <path
        v-if="aim"
        :transform="`translate(${at[0]} ${at[1]}) rotate(${(Math.atan2(aim[1], aim[0]) * 180) / Math.PI})`"
        :d="`M0 0H${arrow}m-1.2 -0.7l1.2 0.7l-1.2 0.7`"
      />
    </g>
    <g v-for="{ row, at, width, depth, turn } in lights" :key="row.id" :transform="`translate(${at[0]} ${at[1]})`">
      <LightSymbol :kind="row.body.kind" :letter="letters.get(row.type) ?? ''" :width="width" :depth="depth" :turn="turn" />
    </g>
    <!-- a white edge keeps a label readable over lines -->
    <g fill="#111" stroke="#fff" stroke-width="0.6" paint-order="stroke" text-anchor="middle" :font-size="FONT">
      <text v-for="{ row, label, lines } in lights" :key="row.id">
        <tspan v-for="(line, i) in lines" :key="i" :x="label[0]" :y="label[1] + (i - lines.length / 2) * LINE + 1.7">
          <tspan v-if="'number' in line" font-weight="700">{{ line.number }}</tspan>
          {{ 'height' in line ? line.height : '' }}
        </tspan>
      </text>
    </g>
  </PlanDrawing>
</template>
