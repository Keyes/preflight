<script setup lang="ts">
import { computed } from 'vue'
import { formatLength } from '../domain/camera'
import { totalOf, totalsBy, type CameraRow, type LightRow } from '../domain/exportLists'
import type { FloorPlan, Sheet } from '../domain/plan'
import CameraPlan from './CameraPlan.vue'
import LightPlan from './LightPlan.vue'
import LightSymbol from './LightSymbol.vue'
import type { ExportPart } from './exportParts'

/** The pages of the PDF, which only show in print: A3 for the plans, A4 for the lists and one page for each camera. */
const props = defineProps<{
  parts: ReadonlySet<ExportPart>
  venue: string
  plan: FloorPlan
  sheet: Sheet
  /** how the plan lies on a camera's own page */
  smallSheet: Sheet
  lights: readonly LightRow[]
  letters: ReadonlyMap<string, string>
  beams: ReadonlyMap<string, readonly [number, number, number]>
  cameras: readonly CameraRow[]
  /** the picture through each camera, by its id */
  pictures: ReadonlyMap<string, string>
}>()

/** How many rows fit beside a plan; the rest go on a page of their own. */
const LEGEND_ROWS = 24
const CAMERA_ROWS = 18

const date = new Date().toLocaleDateString(undefined, { dateStyle: 'long' })
const types = computed(() => totalsBy(props.lights, 'type').map((total) => ({ ...total, kind: props.lights.find((l) => l.type === total.name)!.body.kind })))
const totals = computed(() =>
  [
    { title: 'By fixture', rows: types.value },
    { title: 'By truss', rows: totalsBy(props.lights, 'truss') },
  ].filter((t) => t.rows.length),
)
const all = computed(() => totalOf('All lights', props.lights))

/** A sum with what it leaves out, so a missing value is never read as zero. */
const summed = (sum: number, unit: string, missing: number, count: number) =>
  missing === count ? 'unknown' : `${Math.round(sum * 10) / 10} ${unit}${missing ? ` + ${missing} unknown` : ''}`

const datum = computed(() => `Heights are in meters over the floor, which is at ${props.plan.floorY.toFixed(2)} m in the model.`)

function lines({ view, ...row }: CameraRow) {
  const { info } = view
  const degrees = (n: number) => `${Math.abs(Math.round(n))}°`
  return {
    crew: [
      ['Camera', info?.body],
      ['Lens', info?.lens],
      ['Support', info?.support],
      ['Operator', info?.operator],
      ['Settings', info?.settings],
    ].filter(([, value]) => value),
    position: [
      [
        'Height',
        row.height === undefined ? 'nothing below to measure from' : `${formatLength(row.height)} over ${row.above ? `“${row.above}”` : 'what is below'}`,
      ],
      ['On the plan', `x ${view.position[0].toFixed(2)}, z ${view.position[2].toFixed(2)}`],
      ['Tilt', Math.round(row.tilt) ? `${degrees(row.tilt)} ${row.tilt > 0 ? 'up' : 'down'}` : 'level'],
      ['Roll', Math.round(row.roll) ? `${degrees(row.roll)} ${row.roll > 0 ? 'clockwise' : 'counterclockwise'}` : 'level'],
      ['Planned zoom', `${Math.round(row.focalLength)} mm (full-frame equivalent)`],
      ['Angle', `${Math.round(row.wide)}° wide, ${Math.round(row.high)}° high`],
      ['Focus', view.focus ? formatLength(view.focus) : 'not set'],
      ...(row.sharp
        ? [['Sharp at f/2.8', row.sharp[1] < 1000 ? `${formatLength(row.sharp[0])} to ${formatLength(row.sharp[1])}` : `from ${formatLength(row.sharp[0])} on`]]
        : []),
    ],
  }
}
</script>

<template>
  <div class="print-pages">
    <section v-if="parts.has('lightPlan')" class="page plan">
      <LightPlan :plan="plan" :sheet="sheet" :rows="lights" :beams="beams" :letters="letters" />
      <aside>
        <h1>{{ venue }}</h1>
        <h2>Light plan</h2>
        <p>{{ date }} · 1:{{ sheet.scale }} on A3, printed at 100 %</p>
        <p>{{ datum }}</p>
        <table>
          <thead>
            <tr>
              <th></th>
              <th>Fixture</th>
              <th class="number">Count</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="t in types.slice(0, LEGEND_ROWS)" :key="t.name">
              <td class="symbol">
                <svg viewBox="-3 -3 6 6"><LightSymbol :kind="t.kind" :letter="letters.get(t.name) ?? ''" :depth="t.kind === 'bar' ? 2.4 : 3.6" /></svg>
              </td>
              <td>{{ t.name }}</td>
              <td class="number">{{ t.count }}</td>
            </tr>
          </tbody>
        </table>
        <p>Beside each light: its number, and its height below that. The arrow is the way it points; no arrow means straight down or up.</p>
        <p v-if="types.length > LEGEND_ROWS">The other fixtures are on the next page.</p>
      </aside>
    </section>
    <section v-if="parts.has('lightPlan') && types.length > LEGEND_ROWS" class="page flow">
      <h2>{{ venue }}: light plan, more fixtures</h2>
      <table>
        <tbody>
          <tr v-for="t in types.slice(LEGEND_ROWS)" :key="t.name">
            <td>{{ letters.get(t.name) }}</td>
            <td>{{ t.name }}</td>
            <td class="number">{{ t.count }}</td>
          </tr>
        </tbody>
      </table>
    </section>

    <section v-if="parts.has('lightList')" class="page flow">
      <h1>{{ venue }}</h1>
      <h2>Fixture list</h2>
      <p>{{ date }} · {{ datum }}</p>
      <table>
        <thead>
          <tr>
            <th>No.</th>
            <th>Name</th>
            <th>Fixture</th>
            <th>Mode</th>
            <th>DMX</th>
            <th>Truss</th>
            <th class="number">Height</th>
            <th class="number">x</th>
            <th class="number">z</th>
            <th class="number">Power</th>
            <th class="number">Weight</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="l in lights" :key="l.id">
            <td>
              <b>{{ l.number }}</b>
            </td>
            <td>{{ l.name }}</td>
            <td>{{ l.type }}</td>
            <td>{{ l.mode }}</td>
            <td>{{ l.universe === undefined ? '' : `${l.universe}.${l.address}` }}</td>
            <td>{{ l.truss }}</td>
            <td class="number">{{ l.height.toFixed(2) }}</td>
            <td class="number">{{ l.position[0].toFixed(2) }}</td>
            <td class="number">{{ l.position[2].toFixed(2) }}</td>
            <td class="number">{{ l.powerW === undefined ? '?' : `${l.powerW} W` }}</td>
            <td class="number">{{ l.weightKg === undefined ? '?' : `${l.weightKg} kg` }}</td>
          </tr>
        </tbody>
      </table>
      <table v-for="group in totals" :key="group.title" class="totals">
        <thead>
          <tr>
            <th>{{ group.title }}</th>
            <th class="number">Lights</th>
            <th class="number">Power</th>
            <th class="number">Weight</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="t in [...group.rows, all]" :key="t.name" :class="{ sum: t === all }">
            <td>{{ t.name }}</td>
            <td class="number">{{ t.count }}</td>
            <td class="number">{{ summed(t.powerW, 'W', t.noPower, t.count) }}</td>
            <td class="number">{{ summed(t.weightKg, 'kg', t.noWeight, t.count) }}</td>
          </tr>
        </tbody>
      </table>
      <p>Power and weight are the fixture library's figures for the lights alone, without clamps, cables or safeties. Check them before you rig.</p>
    </section>

    <section v-if="parts.has('cameraPlan')" class="page plan">
      <CameraPlan :plan="plan" :sheet="sheet" :rows="cameras" />
      <aside>
        <h1>{{ venue }}</h1>
        <h2>Camera plan</h2>
        <p>{{ date }} · 1:{{ sheet.scale }} on A3, printed at 100 %</p>
        <p>A cone shows the angle a camera films, not how far it sees. Heights are over what is right below the camera.</p>
        <table class="crew">
          <thead>
            <tr>
              <th></th>
              <th>Name<br />Height, zoom</th>
              <th>Camera<br />Lens</th>
              <th>Support<br />Operator</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="c in cameras.slice(0, CAMERA_ROWS)" :key="c.view.id">
              <td>
                <b>{{ c.number }}</b>
              </td>
              <td>
                <span>{{ c.view.name }}</span>
                <span>{{ c.height === undefined ? '' : `${formatLength(c.height)}, ` }}{{ Math.round(c.focalLength) }} mm</span>
              </td>
              <td>
                <span>{{ c.view.info?.body }}</span>
                <span>{{ c.view.info?.lens }}</span>
              </td>
              <td>
                <span>{{ c.view.info?.support }}</span>
                <span>{{ c.view.info?.operator }}</span>
              </td>
            </tr>
          </tbody>
        </table>
        <p v-if="cameras.length > CAMERA_ROWS">The other cameras are on the next page.</p>
      </aside>
    </section>
    <section v-if="parts.has('cameraPlan') && cameras.length > CAMERA_ROWS" class="page flow">
      <h2>{{ venue }}: camera plan, more cameras</h2>
      <table>
        <thead>
          <tr>
            <th>No.</th>
            <th>Name</th>
            <th>Camera</th>
            <th>Lens</th>
            <th>Support</th>
            <th>Operator</th>
            <th class="number">Height</th>
            <th class="number">Zoom</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="c in cameras.slice(CAMERA_ROWS)" :key="c.view.id">
            <td>
              <b>{{ c.number }}</b>
            </td>
            <td>{{ c.view.name }}</td>
            <td>{{ c.view.info?.body }}</td>
            <td>{{ c.view.info?.lens }}</td>
            <td>{{ c.view.info?.support }}</td>
            <td>{{ c.view.info?.operator }}</td>
            <td class="number">{{ c.height === undefined ? '' : formatLength(c.height) }}</td>
            <td class="number">{{ Math.round(c.focalLength) }} mm</td>
          </tr>
        </tbody>
      </table>
    </section>

    <template v-if="parts.has('cameraSheets')">
      <section v-for="c in cameras" :key="c.view.id" class="page camera">
        <header>
          <h1>{{ c.number }} · {{ c.view.name }}</h1>
          <p>{{ venue }} · {{ date }}</p>
        </header>
        <div class="shot">
          <img :src="pictures.get(c.view.id)" alt="" />
          <div>
            <h3>Camera plan</h3>
            <CameraPlan :plan="plan" :sheet="smallSheet" :rows="cameras" :only="c.view.id" />
          </div>
          <div v-if="c.view.info?.notes">
            <h3>Notes</h3>
            <p class="notes">{{ c.view.info.notes }}</p>
          </div>
        </div>
        <div>
          <template v-for="(list, title) in { 'For the crew': lines(c).crew, Setup: lines(c).position }" :key="title">
            <template v-if="list.length">
              <h3>{{ title }}</h3>
              <dl>
                <template v-for="[label, value] in list" :key="label">
                  <dt>{{ label }}</dt>
                  <dd>{{ value }}</dd>
                </template>
              </dl>
            </template>
          </template>
        </div>
      </section>
    </template>
  </div>
</template>

<!-- Not scoped: it also takes the app itself off the paper. -->
<style>
@page plan {
  size: 420mm 297mm;
  margin: 0;
}
@page flow {
  size: 297mm 210mm;
  margin: 12mm;
}
@page camera {
  size: 297mm 210mm;
  margin: 0;
}
.print-pages {
  display: none;
}
@media print {
  html:has(.print-pages),
  body:has(> .print-pages) {
    height: auto;
    background: #fff;
  }
  body:has(> .print-pages) > #app {
    display: none;
  }
  .print-pages {
    display: block;
    color: #111;
    font: 9pt/1.35 var(--font-sans);
    print-color-adjust: exact;
    -webkit-print-color-adjust: exact;
  }
}
.print-pages .page {
  break-after: page;
}
.print-pages .page:last-child {
  break-after: auto;
}
.print-pages .plan,
.print-pages .camera {
  box-sizing: border-box;
  overflow: hidden;
  display: grid;
}
.print-pages .plan {
  page: plan;
  width: 420mm;
  height: 296.9mm; /* a hair under the page, so rounding never makes a second one */
  padding: 10mm;
  grid-template-columns: 300mm 1fr;
  gap: 4mm;
}
.print-pages .plan .drawing {
  width: 300mm;
  height: 276mm;
}
.print-pages .flow {
  page: flow;
}
.print-pages .camera {
  page: camera;
  width: 297mm;
  height: 209.9mm;
  padding: 12mm;
  grid-template: auto 1fr / 180mm 1fr;
  gap: 5mm 8mm;
}
.print-pages .camera header {
  grid-column: 1 / -1;
}
.print-pages .shot {
  display: grid;
  grid-template: auto 1fr / 90mm 1fr;
  gap: 4mm 6mm;
}
.print-pages .shot .drawing {
  display: block;
  width: 90mm;
  height: 56mm;
  outline: 0.2mm solid #ccc;
}
.print-pages .shot img {
  display: block;
  grid-column: 1 / -1;
  width: 180mm;
  aspect-ratio: 16 / 9;
  background: #eee;
}
.print-pages .notes {
  white-space: pre-line;
  overflow-wrap: anywhere;
}
.print-pages h1 {
  margin: 0;
  font-size: 15pt;
  line-height: 1.2;
  overflow-wrap: anywhere;
}
.print-pages h2 {
  margin: 0 0 1mm;
  font-size: 11pt;
}
.print-pages h3 {
  margin: 4mm 0 1.5mm;
  font-size: 9pt;
}
.print-pages .camera h3:first-child {
  margin-top: 0;
}
.print-pages p {
  margin: 0 0 2.5mm;
}
.print-pages table {
  width: 100%;
  margin: 2mm 0 4mm;
  border-collapse: collapse;
  font-size: 8pt;
}
.print-pages th,
.print-pages td {
  padding: 0.8mm 1.5mm 0.8mm 0;
  text-align: left;
  vertical-align: top;
  overflow-wrap: anywhere;
  border-bottom: 0.2mm solid #ccc;
}
.print-pages th {
  border-bottom-color: #111;
}
.print-pages tr {
  break-inside: avoid;
}
.print-pages .number {
  padding-left: 1.5mm;
  text-align: right;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.print-pages .symbol {
  width: 7mm;
}
.print-pages .symbol svg {
  display: block;
  width: 6mm;
}
.print-pages .totals {
  width: 60%;
  break-inside: avoid;
}
.print-pages .sum td {
  font-weight: 700;
}
/* long texts are cut to a line beside the plan; the camera's own page and the CSV have them in full */
.print-pages .crew {
  table-layout: fixed;
}
.print-pages .crew th:first-child {
  width: 6mm;
}
.print-pages .crew td span {
  display: block;
  min-height: 1.35em;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.print-pages dl {
  display: grid;
  grid-template-columns: 27mm 1fr;
  gap: 1.2mm 2mm;
  margin: 0;
}
.print-pages dt {
  color: #555;
}
.print-pages dd {
  margin: 0;
  overflow-wrap: anywhere;
}
</style>
