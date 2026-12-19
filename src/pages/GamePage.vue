<template>
  <q-page class="soccer-entry-page bg-grey-10">
    <SoccerGamePage />
  </q-page>
</template>

<script setup lang="ts">
import SoccerGamePage from 'pages/SoccerGamePage.vue';
</script>

<style scoped>
.soccer-entry-page {
  width: 100%;
  min-height: 100%;
  overflow: hidden;
}
</style>
