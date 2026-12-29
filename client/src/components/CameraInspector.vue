<script setup lang="ts">
import { computed } from 'vue'
import {
  FOCUS_MAX,
  FOCUS_MIN,
  formatLength,
  fromLogScale,
  heightRange,
  LENS_MAX,
  LENS_MIN,
  lengthUnit,
  lensFov,
  parseLength,
  rollDegrees,
  sharpRange,
  SHOT_ASPECT,
  snapToLevel,
  toLogScale,
} from '../domain/camera'
import { useCameras } from '../stores/cameras'
import { useInteraction } from '../stores/interaction'
import ValueField from './ValueField.vue'

// The saved camera looked through: its height over what is below it, its rotation, zoom and focus, and what the crew needs
// to know about it. It is moved and aimed in the view itself.

const cameras = useCameras()
const interaction = useInteraction()

/** Where the focus slider starts on a camera that has everything sharp, meters. */
const FOCUS_START = 3

const INFO = [
  { key: 'body', label: 'Camera', example: 'e.g. Sony FX3' },
  { key: 'lens', label: 'Lens', example: 'e.g. 24-70 mm f/2.8' },
  { key: 'support', label: 'Support', example: 'e.g. tripod, clamp' },
  { key: 'operator', label: 'Operator', example: 'Name, or unattended' },
  { key: 'settings', label: 'Settings', example: 'e.g. 25p, 1/50, 5600 K' },
] as const

const entered = (event: Event) => (event.target as HTMLInputElement | HTMLTextAreaElement).value || undefined
const place = (event: Event) => Number((event.target as HTMLInputElement).value)
/** How many of a length's unit a meter has. */
const perMeter = (meters: number) => (lengthUnit(meters) === 'cm' ? 100 : 1)

const height = computed(() => cameras.height ?? 0)
const heights = computed(() => (cameras.ground ? heightRange(cameras.ground) : ([0, 1] as const)))
const above = computed(() => (cameras.ground?.part ? `above “${cameras.ground.part}”` : 'above the surface below'))
const heightPlace = computed(() => (height.value - heights.value[0]) / (heights.value[1] - heights.value[0] || 1))
const heightAt = (at: number) => heights.value[0] + at * (heights.value[1] - heights.value[0])

const roll = computed(() => (cameras.setup ? rollDegrees(cameras.setup.rotation) : 0))

const focalLength = computed(() => cameras.setup?.focalLength ?? LENS_MIN)
const degrees = (radians: number) => Math.round((radians * 180) / Math.PI)
const angles = computed(() => {
  const fov = lensFov(focalLength.value)
  return `${degrees(2 * Math.atan(Math.tan(fov / 2) * SHOT_ASPECT))}° wide, ${degrees(fov)}° high`
})

const focus = computed(() => cameras.setup?.focus)
const focusPlace = computed(() => toLogScale(focus.value ?? FOCUS_START, FOCUS_MIN, FOCUS_MAX))
const focusAt = (at: number) => fromLogScale(at, FOCUS_MIN, FOCUS_MAX)
const sharp = computed(() => {
  if (!focus.value) return 'Everything is sharp until you set it.'
  const [near, far] = sharpRange(focalLength.value, focus.value)
  return `sharp from ${formatLength(near)} ${far < 1000 ? `to ${formatLength(far)}` : 'on'}`
})
</script>

<template>
  <div v-if="cameras.active && cameras.setup" class="inspector" @pointerdown.stop>
    <header>
      <div>
        <strong>{{ cameras.active.name }}</strong>
        <small role="status">{{ cameras.moved ? 'You moved away from this camera' : 'Saved with the venue' }}</small>
      </div>
      <button class="close" title="Leave this camera" aria-label="Leave this camera" @click="cameras.leave()">×</button>
    </header>
    <div v-if="cameras.moved" class="buttons">
      <button class="primary" title="Save where the view is now as this camera" @click="cameras.update(cameras.active.id)">Update camera</button>
      <button @click="cameras.goBack()">Go back</button>
    </div>

    <h3 class="part">Position</h3>
    <label class="row">
      <span class="label"
        >Height
        <ValueField
          v-if="cameras.ground"
          label="Height above the surface below"
          :value="heightPlace"
          :to-unit="(at) => heightAt(at) * perMeter(height)"
          :from-unit="(typed) => (typed / perMeter(height) - heights[0]) / (heights[1] - heights[0] || 1)"
          :parse="(text) => parseLength(text, lengthUnit(height))"
          :digits="lengthUnit(height) === 'cm' ? 0 : 2"
          :unit="lengthUnit(height)"
          @set="cameras.setHeight(heightAt($event))"
      /></span>
      <input
        type="range"
        :min="heights[0]"
        :max="heights[1]"
        step="0.01"
        :disabled="!cameras.ground"
        :value="height"
        @input="cameras.setHeight(place($event))"
      />
      <small>{{ cameras.ground ? above : 'There is nothing below this camera to measure from.' }}</small>
    </label>

    <label class="row">
      <span class="label"
        >Rotation
        <ValueField
          label="Rotation in degrees"
          :value="(roll + 90) / 180"
          :to-unit="(at) => at * 180 - 90"
          :from-unit="(typed) => (typed + 90) / 180"
          unit="°"
          @set="cameras.setRoll($event * 180 - 90)"
      /></span>
      <input type="range" min="-90" max="90" step="1" :value="roll" @input="cameras.setRoll(snapToLevel(place($event), roll))" />
      <small class="scale" aria-hidden="true"><span>−90°</span><span>level</span><span>90°</span></small>
    </label>

    <h3 class="part">Lens</h3>
    <label class="row">
      <span class="label"
        >Zoom
        <ValueField
          label="Focal length in millimeters"
          :value="toLogScale(focalLength, LENS_MIN, LENS_MAX)"
          :to-unit="(at) => fromLogScale(at, LENS_MIN, LENS_MAX)"
          :from-unit="(typed) => toLogScale(Math.max(typed, LENS_MIN), LENS_MIN, LENS_MAX)"
          unit="mm"
          @set="cameras.adjust({ focalLength: fromLogScale($event, LENS_MIN, LENS_MAX) })"
      /></span>
      <input
        type="range"
        min="0"
        max="1"
        step="0.001"
        :value="toLogScale(focalLength, LENS_MIN, LENS_MAX)"
        @input="cameras.adjust({ focalLength: fromLogScale(place($event), LENS_MIN, LENS_MAX) })"
      />
      <small>{{ angles }}</small>
    </label>

    <label class="row">
      <span class="label"
        >Focus
        <ValueField
          v-if="focus"
          label="Focus distance"
          :value="focusPlace"
          :to-unit="(at) => focusAt(at) * perMeter(focus!)"
          :from-unit="(typed) => toLogScale(Math.max(typed / perMeter(focus!), FOCUS_MIN), FOCUS_MIN, FOCUS_MAX)"
          :parse="(text) => parseLength(text, lengthUnit(focus!))"
          :digits="lengthUnit(focus) === 'cm' ? 0 : 2"
          :unit="lengthUnit(focus)"
          @set="cameras.adjust({ focus: focusAt($event) })"
        />
        <output v-else>off</output></span
      >
      <input type="range" min="0" max="1" step="0.001" :value="focusPlace" @input="cameras.adjust({ focus: focusAt(place($event)) })" />
      <small>{{ sharp }}</small>
    </label>
    <div class="buttons">
      <button :class="{ on: interaction.is('focus') }" :aria-pressed="interaction.is('focus')" @click="cameras.toggleFocusClick()">Click to focus</button>
      <button v-if="focus" title="No blur: everything is sharp" @click="cameras.adjust({ focus: undefined })">Turn off</button>
    </div>

    <h3 class="part">Info</h3>
    <label v-for="{ key, label, example } in INFO" :key="key" class="info">
      {{ label }}
      <input type="text" maxlength="80" :placeholder="example" :value="cameras.active.info?.[key]" @input="cameras.setInfo({ [key]: entered($event) })" />
    </label>
    <label class="row">
      Notes
      <textarea
        rows="3"
        maxlength="500"
        placeholder="Power, cables, what to film"
        :value="cameras.active.info?.notes"
        @input="cameras.setInfo({ notes: entered($event) })"
      />
    </label>
  </div>
</template>

<style scoped>
/* Fills the dock beside the view (App.vue), like the inspector for lights. */
.inspector {
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 12px 16px 16px;
  color: var(--text);
  font: 13px/1.4 var(--font-sans);
}
header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  padding-right: 22px; /* room for the dock's fold button */
}
header div {
  min-width: 0;
  display: flex;
  flex-direction: column;
}
strong {
  overflow-wrap: anywhere;
}
small {
  color: var(--text-muted);
  font-size: 12px;
}
.close {
  background: none;
  border: 0;
  color: var(--text-muted);
  font-size: 18px;
  line-height: 1;
  cursor: pointer;
  padding: 0 2px;
}
.close:hover {
  color: var(--text);
}
.part {
  margin: 6px 0 -4px;
  padding-top: 10px;
  border-top: 1px solid var(--line);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--text-muted);
}
.row {
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.label {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
}
output {
  color: var(--accent-text);
}
input[type='range'] {
  width: 100%;
  margin: 0;
  accent-color: var(--accent);
}
.info {
  display: grid;
  grid-template-columns: 64px 1fr;
  align-items: center;
}
.info input,
textarea {
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
  padding: 4px 6px;
  color: inherit;
  background: var(--surface-2);
  border: 1px solid var(--border);
  border-radius: 4px;
  font: inherit;
}
textarea {
  resize: vertical;
}
.info input:focus,
textarea:focus {
  outline: none;
  border-color: var(--accent);
}
.info input::placeholder,
textarea::placeholder {
  color: var(--text-muted);
}
.scale {
  display: flex;
  justify-content: space-between;
}
.scale span {
  flex: 1;
}
.scale span:nth-child(2) {
  text-align: center;
}
.scale span:last-child {
  text-align: right;
}
.buttons {
  display: flex;
  gap: 8px;
}
.buttons button {
  background: var(--surface-2);
  border: 1px solid var(--border);
  border-radius: 4px;
  color: inherit;
  font: inherit;
  padding: 4px 10px;
  cursor: pointer;
}
.buttons button:hover {
  background: var(--border);
}
.buttons button.on {
  color: var(--text-bright);
  background: var(--selected);
  border-color: var(--accent);
}
.buttons .primary {
  color: var(--text-bright);
  background: var(--accent-strong);
  border-color: var(--accent-strong);
}
.buttons .primary:hover {
  background: var(--accent-strong-hover);
}
</style>
