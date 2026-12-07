<script setup lang="ts">
import type { NuGridColumn, NuGridLayoutMode } from '#nu-grid/types'

// A long grid with sticky headers, for e2e/sticky-header.spec.ts.
// Query: ?theme=default|compact&mode=div|group&virtual=1&offset=<px above the grid, may be fractional>
//        &kicker=1 (header text on a 1.2 line height, as Zoo UI's Forest theme sets it: a fractional header height)
definePageMeta({ layout: false })

interface Repo {
  id: number
  name: string
  owner: string
  language: string
  stars: number
}

const route = useRoute()
const theme = computed(() => (route.query.theme === 'compact' ? 'compact' : 'default'))
const mode = computed<NuGridLayoutMode>(() => (route.query.mode === 'group' ? 'group' : 'div'))
const virtual = computed(() => route.query.virtual === '1')
const offset = computed(() => Number(route.query.offset) || 0)
const kicker = computed(() => route.query.kicker === '1')

const languages = ['TypeScript', 'C#', 'Go', 'Rust']
const data = ref<Repo[]>(
  Array.from({ length: 200 }, (_, i) => ({
    id: i + 1,
    name: `repository-${i + 1}`,
    owner: `owner-${(i % 7) + 1}`,
    language: languages[i % languages.length]!,
    stars: (i * 37) % 1000,
  })),
)

const columns: NuGridColumn<Repo>[] = [
  { accessorKey: 'id', header: 'ID', size: 80, grow: false },
  { accessorKey: 'name', header: 'Repository', size: 240 },
  { accessorKey: 'owner', header: 'Owner', size: 140 },
  { accessorKey: 'language', header: 'Language', size: 140 },
  { accessorKey: 'stars', header: 'Stars', size: 100 },
]

const grouping = ref<string[]>(mode.value === 'group' ? ['language'] : [])
</script>

<template>
  <div class="bg-default h-screen overflow-auto">
    <div :style="{ height: `${offset}px` }" />
    <div data-testid="grid-container" class="h-[400px] w-[900px] p-4">
      <NuGrid
        v-model:grouping="grouping"
        :data="data"
        :columns="columns"
        :theme="theme"
        :row-selection="{ mode: 'multi' }"
        :ui="
          kicker ? { th: 'font-mono text-xs leading-[1.2] tracking-[0.08em] uppercase' } : undefined
        "
        :virtualization="virtual ? { enabled: true, estimateSize: 40 } : false"
        :layout="{
          mode,
          stickyHeaders: true,
          autoSize: 'fill',
          fillMode: 'grow',
          resizeMode: 'expand',
        }"
      />
    </div>
  </div>
</template>
