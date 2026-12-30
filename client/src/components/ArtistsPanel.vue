<script setup lang="ts">
import { ref } from 'vue'
import { useArtists } from '../stores/artists'
import { useInteraction } from '../stores/interaction'
import { useVenues } from '../stores/venues'
import ContextMenu from './ContextMenu.vue'
import type { MenuItem } from './contextMenu'
import InlineRename from './InlineRename.vue'
import SidebarSection from './SidebarSection.vue'

const store = useVenues()
const artists = useArtists()
const interaction = useInteraction()

const menu = ref<{ x: number; y: number; id: string } | null>(null)
const renamingId = ref<string | null>(null)

function openMenu(event: MouseEvent, id: string) {
  event.preventDefault()
  artists.select(id)
  menu.value = { x: event.clientX, y: event.clientY, id }
}

const menuItems = (id: string): MenuItem[] => [
  { label: 'Rename', action: () => (renamingId.value = id) },
  { label: 'Duplicate', action: () => artists.duplicate(id) },
  { label: 'Delete artist', danger: true, action: () => artists.remove(id) },
]

function commitRename(id: string, value: string) {
  renamingId.value = null
  artists.rename(id, value)
}

const eye = 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Zm10 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z'
</script>

<template>
  <SidebarSection
    v-if="store.current?.status === 'ready'"
    id="artists"
    title="Artists"
    tip="The people on stage. “+ Place artist”, then click where they stand: on the floor, the stage or a riser. Drag an artist in the view to move them; the panel on the right sets which way they face and how tall they are. Right-click an artist to rename, duplicate or delete them."
    :count="artists.list.length || undefined"
  >
    <template #actions>
      <button class="link" @click="artists.togglePlacing()">{{ interaction.is('artist') ? 'Cancel' : '+ Place artist' }}</button>
    </template>

    <p v-if="!artists.list.length && !interaction.is('artist')" class="hint">No artists yet. “+ Place artist”, then click the stage.</p>

    <ul v-if="artists.list.length">
      <li v-for="artist in artists.list" :key="artist.id" @contextmenu="openMenu($event, artist.id)">
        <button
          class="eye"
          :class="{ off: !artist.shown }"
          :title="`${artist.shown ? 'Hide' : 'Show'} ${artist.name}`"
          :aria-label="`${artist.shown ? 'Hide' : 'Show'} ${artist.name}`"
          @click="artists.setShown(artist.id, !artist.shown)"
        >
          <svg
            viewBox="0 0 24 24"
            width="14"
            height="14"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path :d="eye" />
            <path v-if="!artist.shown" d="M3 3l18 18" />
          </svg>
        </button>
        <InlineRename v-if="renamingId === artist.id" :initial="artist.name" @commit="commitRename(artist.id, $event)" @cancel="renamingId = null" />
        <button
          v-else
          class="main"
          :class="{ active: artists.selectedId === artist.id }"
          :aria-pressed="artists.selectedId === artist.id"
          @click="artists.select(artists.selectedId === artist.id ? null : artist.id)"
        >
          <span class="name">{{ artist.name }}</span>
          <span v-if="!artist.shown" class="hidden">hidden</span>
        </button>
      </li>
    </ul>

    <ContextMenu v-if="menu" :x="menu.x" :y="menu.y" :items="menuItems(menu.id)" @close="menu = null" />
  </SidebarSection>
</template>

<style scoped>
.hint {
  margin: 0;
  color: var(--text-muted);
  font-size: 13px;
}
ul {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
li {
  display: flex;
  align-items: center;
  gap: 2px;
}
.eye {
  flex: none;
  display: grid;
  place-items: center;
  width: 24px;
  height: 28px;
  padding: 0;
  color: var(--text-soft);
  background: none;
  border: 0;
  border-radius: 4px;
  cursor: pointer;
}
.eye:hover {
  color: var(--text-bright);
  background: var(--surface);
}
.eye.off {
  color: var(--text-disabled);
}
.main {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  text-align: left;
  background: none;
  border: 0;
  color: inherit;
  font: inherit;
  cursor: pointer;
  padding: 7px 10px;
  border-radius: 4px;
}
.main:hover {
  background: var(--surface);
}
.main.active {
  background: var(--selected);
}
.name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.hidden {
  flex: none;
  color: var(--text-muted);
  font-size: 12px;
}
</style>
