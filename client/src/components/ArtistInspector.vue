<script setup lang="ts">
import { computed } from 'vue'
import { formatLength, parseLength } from '../domain/camera'
import { useArtists } from '../stores/artists'
import ValueField from './ValueField.vue'

// The selected artist: the way they face and how tall they are. They are moved in the view itself.

const artists = useArtists()

/** The heights the slider offers, meters. */
const SHORTEST = 1.2
const TALLEST = 2.2

const degrees = computed(() => ((artists.selected?.yaw ?? 0) * 180) / Math.PI)
const height = computed(() => artists.selected?.height ?? SHORTEST)
const entered = (event: Event) => Number((event.target as HTMLInputElement).value)

function face(to: number) {
  if (artists.selected) artists.turn(artists.selected.id, (to * Math.PI) / 180)
}
function setHeight(to: number) {
  if (artists.selected) artists.setHeight(artists.selected.id, to)
}
</script>

<template>
  <div v-if="artists.selected" class="inspector" @pointerdown.stop>
    <header>
      <div>
        <strong>{{ artists.selected.name }}</strong>
        <small>Artist, {{ formatLength(height) }} tall</small>
      </div>
      <button class="close" title="Deselect" aria-label="Deselect" @click="artists.select(null)">×</button>
    </header>

    <label class="row">
      <span class="label"
        >Facing
        <ValueField
          label="Facing in degrees"
          :value="(degrees + 180) / 360"
          :to-unit="(at) => at * 360 - 180"
          :from-unit="(typed) => (typed + 180) / 360"
          unit="°"
          @set="face($event * 360 - 180)"
      /></span>
      <input type="range" min="-180" max="180" step="1" :value="degrees" @input="face(entered($event))" />
    </label>

    <label class="row">
      <span class="label"
        >Height
        <ValueField
          label="Height in meters"
          :value="(height - SHORTEST) / (TALLEST - SHORTEST)"
          :to-unit="(at) => SHORTEST + at * (TALLEST - SHORTEST)"
          :from-unit="(typed) => (typed - SHORTEST) / (TALLEST - SHORTEST)"
          :parse="(text) => parseLength(text, 'm')"
          :digits="2"
          unit="m"
          @set="setHeight(SHORTEST + $event * (TALLEST - SHORTEST))"
      /></span>
      <input type="range" :min="SHORTEST" :max="TALLEST" step="0.01" :value="height" @input="setHeight(entered($event))" />
    </label>

    <footer>
      <button @click="artists.duplicate(artists.selected.id)">Duplicate</button>
      <button class="danger" @click="artists.remove(artists.selected.id)">Delete</button>
    </footer>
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
input[type='range'] {
  width: 100%;
  margin: 0;
  accent-color: var(--accent);
}
footer {
  display: flex;
  gap: 8px;
}
footer button {
  background: var(--surface-2);
  border: 1px solid var(--border);
  border-radius: 4px;
  color: inherit;
  font: inherit;
  padding: 4px 10px;
  cursor: pointer;
}
footer button:hover {
  background: var(--border);
}
footer .danger {
  color: var(--danger);
}
</style>
