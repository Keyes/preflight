<template>
  <!-- What a saved camera films: the 16:9 middle of the view, as in a screenshot, with the rest of the view darkened. -->
  <div class="around" aria-hidden="true"><div class="picture" /></div>
</template>

<style scoped>
.around {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  overflow: hidden;
  container-type: size;
  pointer-events: none;
}
.picture {
  width: min(100cqw, 100cqh * 16 / 9);
  aspect-ratio: 16 / 9;
  box-sizing: border-box;
  border: 1px solid rgba(255, 255, 255, 0.35);
  box-shadow: 0 0 0 100vmax rgba(5, 5, 10, 0.6);
}
</style>
