<script setup lang="ts">
import type { NuGridColumn } from '#nu-grid/types'

interface Repo {
  id: number
  name: string
  owner: string
  language: string
  updated: string
}

const languages = ['TypeScript', 'C#', 'Go', 'Rust']
const data = ref<Repo[]>(
  Array.from({ length: 12 }, (_, i) => ({
    id: i + 1,
    name: `repository-${i + 1}`,
    owner: `owner-${(i % 5) + 1}`,
    language: languages[i % languages.length]!,
    updated: `2026-11-${String((i % 28) + 1).padStart(2, '0')}`,
  })),
)

// Sizes add up to 710px: each is a column's minimum width with fillMode 'grow'
const columns: NuGridColumn<Repo>[] = [
  { accessorKey: 'id', header: 'ID', size: 70, grow: false },
  { accessorKey: 'name', header: 'Repository', size: 200 },
  { accessorKey: 'owner', header: 'Owner', size: 140 },
  { accessorKey: 'language', header: 'Language', size: 120 },
  { accessorKey: 'updated', header: 'Updated', size: 120 },
  { id: 'actions', header: '', size: 60, grow: false, cell: () => '⋮' },
]

const columnPinning = ref({ left: ['id'], right: ['actions'] })
const width = ref(100)
</script>

<template>
  <div class="w-full space-y-3">
    <div class="flex items-center gap-3 text-sm">
      <span class="text-muted shrink-0">Container width {{ width }}%</span>
      <USlider v-model="width" :min="40" :max="100" class="max-w-xs" />
    </div>
    <div class="h-80" :style="{ width: `${width}%` }">
      <NuGrid
        v-model:column-pinning="columnPinning"
        :data="data"
        :columns="columns"
        theme="compact"
        :layout="{ autoSize: 'fill', fillMode: 'grow', stickyHeaders: true }"
      />
    </div>
  </div>
</template>
