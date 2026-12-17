<template>
  <q-layout view="lHh Lpr lFf">
    <q-header elevated class="bg-primary text-white">
      <q-toolbar class="soccer-toolbar">
        <q-toolbar-title class="soccer-toolbar-title"> Soccer Evolution Game </q-toolbar-title>
        <div class="soccer-dev-credit">Dev. Luis Manuel Gimón</div>
      </q-toolbar>
    </q-header>

    <q-page-container class="soccer-page-container">
      <router-view />
    </q-page-container>
  </q-layout>
</template>

<script setup lang="ts">
// Layout limpo sem menu lateral
</script>

<style scoped>
.soccer-toolbar {
  gap: 12px;
}

.soccer-toolbar-title {
  font-size: clamp(1rem, 2.2vw, 1.25rem);
}

.soccer-dev-credit {
  font-size: clamp(0.75rem, 1.5vw, 0.9rem);
  white-space: nowrap;
}

.soccer-page-container {
  overflow-x: auto;
}
</style>
