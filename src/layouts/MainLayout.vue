<template>
  <q-layout view="lHh Lpr lFf" class="soccer-layout">
    <q-header elevated class="bg-primary text-white soccer-header">
      <q-toolbar class="soccer-toolbar">
        <q-toolbar-title class="soccer-toolbar-title">Football Legends Game</q-toolbar-title>
        <div class="soccer-dev-credit">Dev. Luis Manuel Gimón</div>
      </q-toolbar>
    </q-header>

    <q-page-container class="soccer-page-container">
      <router-view />
    </q-page-container>
  </q-layout>
</template>

<script setup lang="ts">
// Clean layout without side drawer
</script>

<style scoped>
.soccer-layout {
  width: 100%;
  height: 100%;
  min-height: 0;
  max-height: 100%;
  overflow: hidden;
}

.soccer-toolbar {
  min-height: 44px;
  gap: 12px;
}

.soccer-toolbar-title {
  font-size: clamp(0.95rem, 2vw, 1.2rem);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.soccer-dev-credit {
  font-size: clamp(0.7rem, 1.4vw, 0.88rem);
  white-space: nowrap;
}

.soccer-page-container {
  height: 100%;
  min-height: 0;
  overflow: hidden;
}

@media (max-height: 460px) {
  .soccer-header {
    display: none;
  }

  .soccer-page-container {
    padding-top: 0 !important;
  }
}
</style>
