<script setup lang="ts">
import { computed, ref } from "vue";
import { toPng } from "html-to-image";
import { getDeepestDestination, type TripState } from "../lib/tripDraw";

const props = defineProps<{
  trip: TripState;
}>();

const cardElement = ref<HTMLElement | null>(null);
const exporting = ref(false);
const exportError = ref("");

const destination = computed(() => getDeepestDestination(props.trip));
const routeParts = computed(() => {
  const result = destination.value;
  if (!result) {
    return [];
  }

  return [
    result.province,
    result.city !== result.province ? result.city : "",
    result.county ?? "",
  ].filter(Boolean);
});

const headline = computed(() => destination.value?.county ?? destination.value?.city ?? "目的地");

async function downloadCard() {
  if (!cardElement.value || exporting.value) {
    return;
  }

  exporting.value = true;
  exportError.value = "";

  try {
    const dataUrl = await toPng(cardElement.value, {
      pixelRatio: 2,
      cacheBust: true,
      skipFonts: true,
      backgroundColor: "#f5f0e7",
    });

    const filenameBase = (destination.value?.county ?? destination.value?.city ?? "trip")
      .replace(/[\\/:*?"<>|]/g, "-")
      .trim();
    const link = document.createElement("a");
    link.download = `trip-challenge-${filenameBase || "destination"}.png`;
    link.href = dataUrl;
    document.body.appendChild(link);
    link.click();
    link.remove();
  } catch {
    exportError.value = "图片生成失败，请长按卡片或使用系统截图保存。";
  } finally {
    exporting.value = false;
  }
}
</script>

<template>
  <section class="result-section" aria-labelledby="result-title">
    <div ref="cardElement" class="result-card">
      <div class="result-card-pattern" aria-hidden="true"></div>
      <p class="result-brand">TRIP CHALLENGE</p>
      <p class="result-label">本次随机目的地</p>
      <h2 id="result-title">{{ headline }}</h2>
      <p class="result-route">{{ routeParts.join(" · ") }}</p>
      <div class="result-rule" aria-hidden="true"></div>
      <p class="result-caption">下一站，和同行的人一起出发。</p>
    </div>

    <div class="result-actions">
      <button
        class="button button-primary"
        type="button"
        :disabled="exporting"
        @click="downloadCard"
      >
        {{ exporting ? "正在生成图片…" : "保存图片" }}
      </button>
      <p class="result-hint">如果浏览器无法保存，请长按卡片或使用系统截图。</p>
      <p v-if="exportError" class="field-error" role="alert">{{ exportError }}</p>
    </div>
  </section>
</template>
