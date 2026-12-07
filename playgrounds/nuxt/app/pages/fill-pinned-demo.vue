<script setup lang="ts">
import type { NuGridColumn, NuGridFillMode, NuGridLayoutMode } from '#nu-grid/types'

// Fill mode 'grow' with columns pinned left and right, for e2e/fill-pinned.spec.ts.
// Query: ?theme=default|compact&width=<container px>&fillMode=fit|grow&virtual=1&mode=div|group
definePageMeta({ layout: false })

interface Repo {
  id: number
  name: string
  owner: string
  language: string
  stars: number
  updated: string
}

const route = useRoute()
const theme = computed(() => (route.query.theme === 'compact' ? 'compact' : 'default'))
const width = computed(() => Number(route.query.width) || 1200)
const fillMode = computed<NuGridFillMode>(() => (route.query.fillMode === 'fit' ? 'fit' : 'grow'))
const virtual = computed(() => route.query.virtual === '1')
const mode = computed<NuGridLayoutMode>(() => (route.query.mode === 'group' ? 'group' : 'div'))

const languages = ['TypeScript', 'C#', 'Go', 'Rust']
const data = ref<Repo[]>(
  Array.from({ length: 40 }, (_, i) => ({
    id: i + 1,
    name: `repository-with-a-long-name-${i + 1}`,
    owner: `owner-${(i % 7) + 1}`,
    language: languages[i % languages.length]!,
    stars: (i * 37) % 1000,
    updated: `2026-11-${String((i % 28) + 1).padStart(2, '0')}`,
  })),
)

// Sizes add up to 900px: narrower than the 1200px container, wider than the 600px one
const columns: NuGridColumn<Repo>[] = [
  { accessorKey: 'id', header: 'ID', size: 80, grow: false },
  { accessorKey: 'name', header: 'Repository', size: 240 },
  { accessorKey: 'owner', header: 'Owner', size: 140 },
  { accessorKey: 'language', header: 'Language', size: 140 },
  { accessorKey: 'stars', header: 'Stars', size: 100 },
  { accessorKey: 'updated', header: 'Updated', size: 150 },
  { id: 'actions', header: '', size: 50, grow: false, cell: () => '⋮' },
]

const columnPinning = ref({ left: ['id'], right: ['actions'] })
const grouping = ref<string[]>(mode.value === 'group' ? ['language'] : [])
// Row 3 is selected; the app themes selected rows through the row background token
const selectedRows = ref<Record<string, boolean>>({ '3': true })
</script>

<template>
  <div class="bg-default min-h-screen p-4">
    <div data-testid="grid-container" class="h-[400px]" :style="{ width: `${width}px` }">
      <NuGrid
        v-model:column-pinning="columnPinning"
        v-model:grouping="grouping"
        v-model:selected-rows="selectedRows"
        :data="data"
        :columns="columns"
        :theme="theme"
        :focus="{ mode: 'row' }"
        :row-selection="{ mode: 'multi', hidden: true }"
        :virtualization="virtual"
        :layout="{ mode, autoSize: 'fill', fillMode, stickyHeaders: true }"
        :ui="{
          tr: 'data-[selected=true]:[--nugrid-row-bg:color-mix(in_oklab,var(--ui-primary)_20%,transparent)]',
        }"
      />
    </div>
  </div>
</template>
