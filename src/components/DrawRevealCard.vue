<!--
From Uiverse.io by IWhat1 - https://uiverse.io/IWhat1/strange-panther-78
MIT License, Copyright (c) IWhat1, IWhat1 (CHINTA JAYA KRISHNA), IWhat1 (CHINTA JAYA KRISHNA)
-->
<script setup lang="ts">
const props = defineProps<{
  kindLabel: string;
  resultTitle: string;
  resultSubtitle: string;
  revealed: boolean;
}>();

const emit = defineEmits<{
  reveal: [];
}>();

function revealCard() {
  if (!props.revealed) {
    emit("reveal");
  }
}
</script>

<template>
  <div
    class="draw-reveal-container"
    :class="{ 'is-revealed': revealed }"
    role="button"
    tabindex="0"
    :aria-label="`${kindLabel}卡片，悬浮或点击翻牌揭晓`"
    @mouseenter="revealCard"
    @click="revealCard"
    @keydown.enter.prevent="revealCard"
    @keydown.space.prevent="revealCard"
  >
    <div class="draw-reveal-card">
      <div class="draw-reveal-front">
        <div class="draw-reveal-card-top">
          <p class="draw-reveal-top-label">{{ kindLabel }}</p>
        </div>

        <svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" fill="currentColor" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M8 16s6-5.686 6-10A6 6 0 0 0 2 6c0 4.314 6 10 6 10Zm0-7a3 3 0 1 1 0-6 3 3 0 0 1 0 6Z"></path>
        </svg>

        <p class="draw-reveal-heading">等待揭晓</p>
        <p class="draw-reveal-follow">悬浮或点击翻牌</p>
      </div>

      <div class="draw-reveal-back">
        <p class="draw-reveal-heading">{{ resultTitle }}</p>

        <svg xmlns="http://www.w3.org/2000/svg" width="86" height="86" fill="currentColor" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M8 16s6-5.686 6-10A6 6 0 0 0 2 6c0 4.314 6 10 6 10Zm0-7a3 3 0 1 1 0-6 3 3 0 0 1 0 6Z"></path>
        </svg>

        <p class="draw-reveal-subtitle">{{ resultSubtitle }}</p>
      </div>
    </div>
  </div>
</template>

<style scoped>
.draw-reveal-container {
  width: 240px;
  height: 294px;
  color: white;
  perspective: 800px;
  cursor: pointer;
  user-select: none;
}

.draw-reveal-container:focus-visible {
  border-radius: 2rem;
  outline: 3px solid #e8c78d;
  outline-offset: 5px;
}

.draw-reveal-card {
  position: relative;
  width: 100%;
  height: 100%;
  border-radius: 2rem;
  background: black;
  transform-style: preserve-3d;
  transition: transform 1500ms;
}

.draw-reveal-container:hover > .draw-reveal-card,
.draw-reveal-container.is-revealed > .draw-reveal-card {
  transform: rotateX(180deg) rotateZ(-180deg);
}

.draw-reveal-front,
.draw-reveal-back {
  position: absolute;
  display: flex;
  width: 100%;
  height: 100%;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 20px;
  border-radius: 2rem;
  box-shadow: 0 0 10px 5px rgb(255 255 255 / 70%);
  backface-visibility: hidden;
}

.draw-reveal-front {
  background: black;
}

.draw-reveal-back {
  background: black;
  transform: rotateX(180deg) rotateZ(-180deg);
}

.draw-reveal-card-top {
  position: absolute;
  top: 0;
  display: flex;
  width: 50%;
  height: 10%;
  align-items: center;
  justify-content: center;
  border: 2px solid black;
  border-top: none;
  border-radius: 0 0 1rem 1rem;
  background-color: transparent;
  box-shadow: 0 0 10px 5px rgb(255 255 255 / 70%);
}

.draw-reveal-top-label {
  margin: 0;
  font-size: 16px;
  font-weight: bold;
}

.draw-reveal-heading {
  max-width: 86%;
  margin: 0;
  text-align: center;
  font-size: 22px;
  font-weight: bold;
  line-height: 1.15;
  overflow-wrap: anywhere;
}

.draw-reveal-follow,
.draw-reveal-subtitle {
  max-width: 84%;
  margin: 0;
  color: rgb(255 255 255 / 68%);
  font-size: 16px;
  font-weight: 500;
  text-align: center;
  line-height: 1.4;
  overflow-wrap: anywhere;
}

@media (prefers-reduced-motion: reduce) {
  .draw-reveal-card {
    transition-duration: 0.01ms;
  }
}
</style>
