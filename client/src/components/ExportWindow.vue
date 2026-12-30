<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { cameraRows, cameraTable, lightRows, lightTable, toCsv, totalsBy } from '../domain/exportLists'
import { fitSheet, turnsForLights, type FloorPlan } from '../domain/plan'
import { useCatalog } from '../stores/catalog'
import { useLayout } from '../stores/layout'
import { useRig } from '../stores/rig'
import { useVenues } from '../stores/venues'
import { useViewer } from '../stores/viewer'
import { downloadBlob, fileName } from './download'
import ExportPages from './ExportPages.vue'
import type { ExportPart } from './exportParts'
import LightPlan from './LightPlan.vue'

/** What goes on paper: the plans, lists and camera pages as one PDF, and the lists as CSV. */

const layout = useLayout()
const venues = useVenues()
const viewer = useViewer()
const catalog = useCatalog()
const rig = useRig()

/** The part of an A3 page the plan is drawn on, mm, and the room around the venue for the grid's labels, m. */
const DRAWING = { width: 300, height: 276 }
const MARGIN = 1
/** The same for the small plan on a camera's own page; its room, for a camera at the edge, is a share of the venue's longer side. */
const SMALL = { width: 90, height: 56 }
const SMALL_MARGIN = 0.06

const root = ref<HTMLElement>()
const plan = shallowRef<FloorPlan | null>(null)
/** Quarter turns; until the plan is turned by hand, the side with most of the lights is up. */
const turnedTo = ref<number | null>(null)
const busy = ref('')
const error = ref('')
/** The pictures of the camera pages, as object URLs by camera; the pages are on paper once this is set. */
const pictures = shallowRef<Map<string, string> | null>(null)

const venue = computed(() => venues.current?.name ?? '')
const lights = computed(() => lightRows(rig.fixtures, catalog.profileFor, plan.value?.floorY ?? 0))
const cameras = computed(() => (viewer.api ? cameraRows(venues.currentViews, (point) => viewer.api?.groundAt(point) ?? null, viewer.api.freeLens()) : []))
const beams = computed(() => viewer.api?.beams() ?? new Map<string, [number, number, number]>())
/** A letter for each fixture type: A to Z, then AA, AB… */
const letters = computed(() => {
  const letter = (i: number): string => (i < 26 ? '' : letter(Math.floor(i / 26) - 1)) + String.fromCharCode(65 + (i % 26))
  return new Map(totalsBy(lights.value, 'type').map((type, i) => [type.name, letter(i)]))
})
const turns = computed(() => {
  if (turnedTo.value !== null || !plan.value) return turnedTo.value ?? 0
  return turnsForLights(
    plan.value.area,
    rig.fixtures.map((f) => f.position),
  )
})
function sheetOf({ area: { x0, z0, x1, z1 } }: FloorPlan, margin: number, { width, height }: typeof DRAWING) {
  return fitSheet({ x0: x0 - margin, z0: z0 - margin, x1: x1 + margin, z1: z1 + margin }, turns.value, width, height)
}
const sheet = computed(() => plan.value && sheetOf(plan.value, MARGIN, DRAWING))
const smallSheet = computed(() => {
  if (!plan.value) return null
  const { x0, z0, x1, z1 } = plan.value.area
  return sheetOf(plan.value, SMALL_MARGIN * Math.max(x1 - x0, z1 - z0), SMALL)
})

const PARTS: readonly { id: ExportPart; label: string; paper: string; of: 'lights' | 'cameras' }[] = [
  { id: 'lightPlan', label: 'Light plan', paper: 'A3', of: 'lights' },
  { id: 'lightList', label: 'Fixture list with totals', paper: 'A4', of: 'lights' },
  { id: 'cameraPlan', label: 'Camera plan', paper: 'A3', of: 'cameras' },
  { id: 'cameraSheets', label: 'Camera sheets with pictures', paper: 'A4', of: 'cameras' },
]
const has = computed(() => ({ lights: lights.value.length > 0, cameras: cameras.value.length > 0 }))
const picked = ref(new Set(PARTS.map((p) => p.id)))
const parts = computed(() => new Set(PARTS.filter((p) => picked.value.has(p.id) && has.value[p.of]).map((p) => p.id)))

function toggle(id: ExportPart) {
  if (!picked.value.delete(id)) picked.value.add(id)
}

async function drawPlan(floorY: number | null) {
  error.value = ''
  try {
    plan.value = (await viewer.api?.floorPlan(floorY)) ?? null
    if (!plan.value) error.value = 'The venue has no model to draw a plan of.'
  } catch (e) {
    error.value = `The plan could not be drawn: ${(e as Error).message}`
  }
}

function setFloor(event: Event) {
  const { value, valueAsNumber } = event.target as HTMLInputElement
  if (value === '' || Number.isFinite(valueAsNumber)) void drawPlan(value === '' ? null : valueAsNumber) // emptied: found again
}

function dropPictures() {
  for (const url of pictures.value?.values() ?? []) URL.revokeObjectURL(url)
  pictures.value = null
}

async function savePdf() {
  if (busy.value || !viewer.api) return
  error.value = ''
  busy.value = 'Making the PDF…'
  dropPictures()
  const title = document.title
  const name = fileName(venue.value, 'plans')
  try {
    const taken = new Map<string, string>()
    for (const [i, { view }] of parts.value.has('cameraSheets') ? cameras.value.entries() : []) {
      busy.value = `Taking picture ${i + 1} of ${cameras.value.length}…`
      taken.set(view.id, URL.createObjectURL(await viewer.api.cameraPicture(view)))
    }
    busy.value = 'Making the PDF…'
    pictures.value = taken
    await nextTick()
    // the plans' images are SVG ones, which can be waited for the same way
    await Promise.all(Array.from(document.querySelectorAll<HTMLImageElement>('.print-pages :is(img, image)'), (image) => image.decode()))
    if (window.preflightDesktop) {
      downloadBlob(new Blob([await window.preflightDesktop.printToPdf()], { type: 'application/pdf' }), `${name}.pdf`)
    } else {
      document.title = name // the name the browser suggests for the file
      window.addEventListener('afterprint', () => (document.title = title), { once: true })
      window.print()
    }
  } catch (e) {
    error.value = `The PDF could not be made: ${(e as Error).message}`
  } finally {
    busy.value = ''
    root.value?.focus() // the button was off meanwhile, which takes the focus, and Esc with it, out of the window
  }
}

/** Starts as the browser's language has it, which is not always what the spreadsheet expects. */
const decimalComma = ref((1.5).toLocaleString().includes(','))

function saveCsv(what: 'lights' | 'cameras') {
  const table = what === 'lights' ? lightTable(lights.value) : cameraTable(cameras.value)
  downloadBlob(new Blob([toCsv(table, decimalComma.value)], { type: 'text/csv' }), `${fileName(venue.value, what)}.csv`)
}

function close() {
  if (!busy.value) layout.exportOpen = false
}
function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') close()
}

const desktop = !!window.preflightDesktop
onMounted(() => {
  root.value?.focus()
  void drawPlan(null)
})
onBeforeUnmount(dropPictures)
</script>

<template>
  <div class="backdrop" @pointerdown.self="close">
    <div ref="root" class="window" role="dialog" aria-modal="true" aria-label="Export" tabindex="-1" @keydown.stop="onKeydown" @pointerdown.stop>
      <header>
        <h2>Export</h2>
        <button class="close" title="Close (Esc)" aria-label="Close" @click="close">×</button>
      </header>

      <div class="body">
        <div class="options">
          <section>
            <h3>PDF</h3>
            <label v-for="part in PARTS" :key="part.id" :class="{ off: !has[part.of] }">
              <input type="checkbox" :checked="parts.has(part.id)" :disabled="!has[part.of]" @change="toggle(part.id)" />
              <span>{{ part.label }}</span>
              <small>{{ has[part.of] ? part.paper : `no ${part.of}` }}</small>
            </label>
            <button class="primary" :disabled="!!busy || !plan || !parts.size" @click="savePdf">{{ busy || 'Save PDF' }}</button>
            <p v-if="!desktop" class="note">Your browser's print window opens: choose “Save as PDF” there.</p>
          </section>
          <section>
            <h3>Lists for a spreadsheet</h3>
            <div class="buttons">
              <button :disabled="!has.lights || !plan" @click="saveCsv('lights')">Fixtures (CSV)</button>
              <button :disabled="!has.cameras" @click="saveCsv('cameras')">Cameras (CSV)</button>
            </div>
            <label title="For a spreadsheet that writes 1,5 and not 1.5, as in German or French. Otherwise it can take heights for dates.">
              <input v-model="decimalComma" type="checkbox" />
              Decimal comma (1,5)
            </label>
          </section>
          <p v-if="error" class="error" role="alert">{{ error }}</p>
        </div>

        <div class="preview">
          <LightPlan v-if="plan && sheet" :plan="plan" :sheet="sheet" :rows="lights" :beams="beams" :letters="letters" />
          <p v-else-if="!error" class="note">Drawing the plan…</p>
          <div v-if="plan" class="adjust">
            <button @click="turnedTo = (turns + 1) % 4">Turn the plan</button>
            <label title="The light heights count from here. Empty the field to find the floor again.">
              Floor at
              <input type="number" step="0.01" :value="plan.floorY.toFixed(2)" aria-label="Height of the floor in the model, in meters" @change="setFloor" />
              m
            </label>
          </div>
        </div>
      </div>
    </div>
    <Teleport v-if="pictures && plan && sheet && smallSheet" to="body">
      <ExportPages
        :parts="parts"
        :venue="venue"
        :plan="plan"
        :sheet="sheet"
        :small-sheet="smallSheet"
        :lights="lights"
        :letters="letters"
        :beams="beams"
        :cameras="cameras"
        :pictures="pictures"
      />
    </Teleport>
  </div>
</template>

<style scoped>
.backdrop {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: var(--scrim);
  font: 14px/1.4 var(--font-sans);
  color: var(--text);
}
.window {
  display: flex;
  flex-direction: column;
  width: min(860px, 100%);
  max-height: 100%;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 8px;
  box-shadow: var(--shadow-lg);
  overflow: hidden;
  outline: none;
}
header {
  display: flex;
  align-items: center;
  padding: 14px 16px;
  border-bottom: 1px solid var(--border);
}
h2 {
  margin: 0;
  margin-right: auto;
  font-size: 16px;
}
h3 {
  margin: 0 0 8px;
  font-size: 11px;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--text-muted);
  font-weight: 600;
}
.close {
  background: none;
  border: 0;
  color: var(--text-muted);
  font-size: 22px;
  line-height: 1;
  padding: 0 4px;
  cursor: pointer;
}
.close:hover {
  color: var(--text-bright);
}
.body {
  display: flex;
  flex-wrap: wrap;
  gap: 24px;
  padding: 16px;
  overflow-y: auto;
  min-height: 0;
}
.options {
  flex: 1 1 260px;
  display: flex;
  flex-direction: column;
  gap: 24px;
}
.options label {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 0;
}
.options .off {
  color: var(--text-disabled);
}
small {
  margin-left: auto;
  color: var(--text-muted);
  font-size: 12px;
}
.note {
  margin: 8px 0 0;
  color: var(--text-muted);
  font-size: 12px;
}
.error {
  margin: 0;
  color: var(--danger);
}
button {
  font: inherit;
  cursor: pointer;
}
button:disabled {
  opacity: 0.5;
  cursor: default;
}
.primary {
  width: 100%;
  margin-top: 8px;
  padding: 7px 14px;
  color: var(--text-bright);
  background: var(--accent-strong);
  border: 0;
  border-radius: 4px;
}
.buttons {
  display: flex;
  gap: 8px;
}
.buttons button,
.adjust button {
  padding: 6px 12px;
  color: var(--text-2);
  background: var(--surface-2);
  border: 1px solid var(--border);
  border-radius: 4px;
}
.preview {
  flex: 1 1 420px;
  min-width: 0;
}
.preview .drawing {
  display: block;
  width: 100%;
  border-radius: 4px;
}
.adjust {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 10px;
  color: var(--text-muted);
}
.adjust input {
  width: 72px;
  padding: 4px 6px;
  color: var(--text);
  background: var(--surface-2);
  border: 1px solid var(--border);
  border-radius: 4px;
  font: inherit;
}
</style>
