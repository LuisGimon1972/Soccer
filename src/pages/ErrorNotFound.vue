<template>
  <div class="fullscreen error-not-found text-white text-center q-pa-md flex flex-center">
    <div class="error-content">
      <div class="error-code">404</div>

      <div class="text-h5 q-mt-sm opacity-75">Page not found</div>

      <q-btn
        class="error-cta q-mt-lg"
        color="amber"
        text-color="dark"
        unelevated
        to="/"
        label="Back to home"
        no-caps
      />
    </div>
  </div>
</template>

<script setup lang="ts">
defineOptions({
  name: 'ErrorNotFound',
});
</script>

<style scoped>
.error-not-found {
  overflow: hidden;
  background: radial-gradient(circle at top, #13294b 0%, #0b1726 70%);
}

.error-code {
  font-size: clamp(4.5rem, 22vh, 14rem);
  font-weight: 900;
  line-height: 1;
  opacity: 0.9;
}

@media (max-height: 420px) {
  .error-cta {
    margin-top: 10px !important;
  }
}
</style>
