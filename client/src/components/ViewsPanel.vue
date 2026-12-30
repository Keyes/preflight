<script setup lang="ts">
import { nextTick, ref } from 'vue'
import type { CameraView } from '@preflight/shared'
import { useArtists } from '../stores/artists'
import { useCameras } from '../stores/cameras'
import { useRig } from '../stores/rig'
import { useVenues } from '../stores/venues'
import ContextMenu from './ContextMenu.vue'
import type { MenuItem } from './contextMenu'
import SidebarSection from './SidebarSection.vue'

const store = useVenues()
const cameras = useCameras()
const rig = useRig()
const artists = useArtists()

const menu = ref<{ x: number; y: number; id: string } | null>(null)
const renamingId = ref<string | null>(null)
const renameText = ref('')
const renameInput = ref<HTMLInputElement[]>()

function saveCurrent() {
  const view = cameras.add()
  if (view) void startRename(view)
}

/** A click here is about the camera, so its panel takes the place of a selected light's or artist's (the number keys leave the selection). */
function open(view: CameraView) {
  rig.select(null)
  artists.select(null)
  cameras.open(view.id)
}

function openMenu(event: MouseEvent, id: string) {
  event.preventDefault()
  menu.value = { x: event.clientX, y: event.clientY, id }
}

function menuItems(id: string): MenuItem[] {
  const view = store.currentViews.find((v) => v.id === id)
  if (!view) return []
  return [
    { label: 'Rename', action: () => void startRename(view) },
    { label: 'Update to the current view', action: () => cameras.update(id) },
    { label: 'Delete', danger: true, action: () => cameras.remove(id) },
  ]
}

async function startRename(view: CameraView) {
  renamingId.value = view.id
  renameText.value = view.name
  await nextTick()
  renameInput.value?.[0]?.focus()
  renameInput.value?.[0]?.select()
}

function commitRename() {
  const id = renamingId.value
  if (!id) return
  renamingId.value = null // also guards against the blur that follows Enter
  const name = renameText.value.trim()
  const view = store.currentViews.find((v) => v.id === id)
  if (!view || !name || name === view.name) return
  store.setViews(store.currentViews.map((v) => (v.id === id ? { ...v, name } : v)))
}
</script>

<template>
  <SidebarSection
    v-if="store.current?.status === 'ready'"
    id="views"
    title="Cameras"
    tip="Fly to a spot and save it with “+ Save current”. A click on a camera looks through it, and the panel on the right sets its height, rotation, zoom and focus and keeps notes on its gear and operator. The number keys 1 to 9 open the first nine. Right-click a camera for more."
    :count="store.currentViews.length || undefined"
  >
    <template #actions><button class="link" @click="saveCurrent">+ Save current</button></template>

    <ul>
      <li v-for="(view, i) in store.currentViews" :key="view.id" @contextmenu="openMenu($event, view.id)">
        <input
          v-if="renamingId === view.id"
          ref="renameInput"
          v-model="renameText"
          class="rename"
          type="text"
          maxlength="80"
          @keydown.enter.prevent="commitRename"
          @keydown.esc.prevent="renamingId = null"
          @blur="commitRename"
        />
        <button v-else :class="{ on: view.id === cameras.activeId }" :aria-pressed="view.id === cameras.activeId" @click="open(view)">
          <span class="name">{{ view.name }}</span>
          <kbd v-if="i < 9">{{ i + 1 }}</kbd>
        </button>
      </li>
    </ul>

    <ContextMenu v-if="menu" :x="menu.x" :y="menu.y" :items="menuItems(menu.id)" @close="menu = null" />
  </SidebarSection>
</template>

<style scoped>
.link {
  background: none;
  border: 0;
  color: var(--accent);
  padding: 0;
  font: inherit;
  cursor: pointer;
}
ul {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
li > button {
  width: 100%;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  text-align: left;
  background: none;
  border: 0;
  color: inherit;
  font: inherit;
  cursor: pointer;
  padding: 8px 10px;
  border-radius: 4px;
}
li > button:hover {
  background: var(--surface);
}
li > button.on {
  color: var(--text-bright);
  background: var(--selected);
}
.name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
kbd {
  font: 11px var(--font-mono);
  padding: 0 6px;
  border-radius: 4px;
  background: var(--surface-2);
  color: var(--text-muted);
}
.rename {
  width: 100%;
  box-sizing: border-box;
  background: var(--surface);
  border: 1px solid var(--accent);
  color: inherit;
  padding: 7px 9px;
  border-radius: 4px;
  font: inherit;
}
.hint {
  margin: 0;
  color: var(--text-muted);
  font-size: 13px;
}
</style>
