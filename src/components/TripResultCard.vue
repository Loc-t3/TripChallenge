<!--
From Uiverse.io by dexter-st - https://uiverse.io/dexter-st/slippery-bird-76
MIT License, Copyright (c) dexter-st

From Uiverse.io by barisdogansutcu - https://uiverse.io/barisdogansutcu/big-moose-69
MIT License, Copyright (c) barisdogansutcu (Barış Doğan Sütçü)

From Uiverse.io by javierBarroso - https://uiverse.io/javierBarroso/swift-newt-55
MIT License, Copyright (c) simontheonlyone (justsimon), javierBarroso (Javier Barroso)
-->
<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { toPng } from "html-to-image";
import { getDeepestDestination, type TripState } from "../lib/tripDraw";

const props = defineProps<{
  trip: TripState;
}>();

const ticketElement = ref<HTMLElement | null>(null);
const exporting = ref(false);
const exportError = ref("");
const dismissed = ref(false);

const destination = computed(() => getDeepestDestination(props.trip));
const headline = computed(
  () => destination.value?.county ?? destination.value?.city ?? "下一站",
);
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

const ticketCode = computed(() => {
  const source = [
    props.trip.city?.code ?? "000000",
    props.trip.county?.code ?? "000000",
    String(props.trip.revision),
  ].join("-");
  let hash = 2166136261;

  for (let index = 0; index < source.length; index += 1) {
    hash ^= source.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }

  return `TRIP-${(hash >>> 0).toString(36).toUpperCase().padStart(5, "0").slice(-5)}`;
});

const filenameBase = computed(() =>
  (destination.value?.county ?? destination.value?.city ?? "trip")
    .replace(/[\\/:*?"<>|]/g, "-")
    .trim(),
);

function dismiss() {
  dismissed.value = true;
}

function downloadDataUrl(dataUrl: string) {
  const link = document.createElement("a");
  link.download = `trip-challenge-${filenameBase.value || "destination"}.png`;
  link.href = dataUrl;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

async function saveTicket() {
  if (!ticketElement.value || exporting.value) {
    return;
  }

  exporting.value = true;
  exportError.value = "";

  try {
    const dataUrl = await toPng(ticketElement.value, {
      pixelRatio: 2,
      cacheBust: true,
      skipFonts: true,
      backgroundColor: "#121612",
    });

    downloadDataUrl(dataUrl);
    dismiss();
  } catch {
    exportError.value = "保存失败，请长按票根或使用系统截图。";
  } finally {
    exporting.value = false;
  }
}

watch(
  () => props.trip.revision,
  () => {
    dismissed.value = false;
    exportError.value = "";
  },
);
</script>

<template>
  <div v-if="!dismissed" class="ticket-overlay" role="dialog" aria-modal="true" aria-labelledby="ticket-destination">
    <div class="ticket-shell">
      <p class="ticket-save-hint">建议先保存这张目的地票根，再关闭。</p>

      <div class="ticket-card-wrap">
        <div ref="ticketElement" class="holographic-ticket-card">
        <div class="ticket-notes">♪♪♪♪♪</div>
        <div class="ticket-notes">♪♪♪♪</div>
        <div class="ticket-notes">♪♪♪♪♪</div>

        <div class="ticket-header">
          TRIP TICKET
          <span class="ticket-symbol" aria-hidden="true">✁</span>
        </div>

        <div class="ticket-body">
          <p class="ticket-kicker">DESTINATION UNLOCKED</p>
          <h2 id="ticket-destination">{{ headline }}</h2>
          <p class="ticket-route">{{ routeParts.join(" · ") }}</p>
          <p class="ticket-valid">有效期 · 直到下次心动</p>

          <div class="ticket-meta">
            <span>GATE<br /><strong>LUCK</strong></span>
            <span>SEAT<br /><strong>NEXT</strong></span>
          </div>

          <p class="ticket-caption">请带着好心情出发，允许途中临时改变计划。</p>
        </div>

        <div class="ticket-footer">
          <div class="ticket-number">票号 <span>{{ ticketCode }}</span></div>
          <div class="ticket-barcode"></div>
        </div>

        <div class="ticket-bg"></div>
        <svg class="ticket-filter" aria-hidden="true">
          <filter id="holographic-ticket-bump">
            <feTurbulence result="noise" numOctaves="3" baseFrequency="0.7" type="fractalNoise"></feTurbulence>
            <feSpecularLighting
              in="noise"
              result="specular"
              lighting-color="#fffffc"
              specularExponent="25"
              specularConstant="0.8"
              surfaceScale="0.15"
            >
              <fePointLight z="210" y="100" x="100"></fePointLight>
            </feSpecularLighting>
            <feComposite result="noise2" operator="in" in="specular" in2="SourceGraphic"></feComposite>
            <feBlend mode="screen" in2="noise2" in="SourceGraphic"></feBlend>
          </filter>
        </svg>
      </div>

        <button
          class="ticket-close-button"
          type="button"
          aria-label="关闭目的地票根"
          @click="dismiss"
        >
          <span class="ticket-close-x"></span>
          <span class="ticket-close-y"></span>
          <span class="ticket-close-label">Close</span>
        </button>
      </div>
      <div class="ticket-actions">
        <button
          class="ticket-save-button"
          type="button"
          :disabled="exporting"
          :aria-busy="exporting"
          @click="saveTicket"
        >
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36" width="36px" height="36px" aria-hidden="true">
            <rect width="36" height="36" x="0" y="0" fill="#fdd835"></rect>
            <path fill="#e53935" d="M38.67,42H11.52C11.27,40.62,11,38.57,11,36c0-5,0-11,0-11s1.44-7.39,3.22-9.59c1.67-2.06,2.76-3.48,6.78-4.41c3-0.7,7.13-0.23,9,1c2.15,1.42,3.37,6.67,3.81,11.29c1.49-0.3,5.21,0.2,5.5,1.28C40.89,30.29,39.48,38.31,38.67,42z"></path>
            <path fill="#b71c1c" d="M39.02,42H11.99c-0.22-2.67-0.48-7.05-0.49-12.72c0.83,4.18,1.63,9.59,6.98,9.79c3.48,0.12,8.27,0.55,9.83-2.45c1.57-3,3.72-8.95,3.51-15.62c-0.19-5.84-1.75-8.2-2.13-8.7c0.59,0.66,3.74,4.49,4.01,11.7c0.03,0.83,0.06,1.72,0.08,2.66c4.21-0.15,5.93,1.5,6.07,2.35C40.68,33.85,39.8,38.9,39.02,42z"></path>
            <path fill="#212121" d="M35,27.17c0,3.67-0.28,11.2-0.42,14.83h-2C32.72,38.42,33,30.83,33,27.17c0-5.54-1.46-12.65-3.55-14.02c-1.65-1.08-5.49-1.48-8.23-0.85c-3.62,0.83-4.57,1.99-6.14,3.92L15,16.32c-1.31,1.6-2.59,6.92-3,8.96v10.8c0,2.58,0.28,4.61,0.54,5.92H10.5c-0.25-1.41-0.5-3.42-0.5-5.92l0.02-11.09c0.15-0.77,1.55-7.63,3.43-9.94l0.08-0.09c1.65-2.03,2.96-3.63,7.25-4.61c3.28-0.76,7.67-0.25,9.77,1.13C33.79,13.6,35,22.23,35,27.17z"></path>
            <path fill="#01579b" d="M17.165,17.283c5.217-0.055,9.391,0.283,9,6.011c-0.391,5.728-8.478,5.533-9.391,5.337c-0.913-0.196-7.826-0.043-7.696-5.337C9.209,18,13.645,17.32,17.165,17.283z"></path>
            <path fill="#212121" d="M40.739,37.38c-0.28,1.99-0.69,3.53-1.22,4.62h-2.43c0.25-0.19,1.13-1.11,1.67-4.9c0.57-4-0.23-11.79-0.93-12.78c-0.4-0.4-2.63-0.8-4.37-0.89l0.1-1.99c1.04,0.05,4.53,0.31,5.71,1.49C40.689,24.36,41.289,33.53,40.739,37.38z"></path>
            <path fill="#81d4fa" d="M10.154,20.201c0.261,2.059-0.196,3.351,2.543,3.546s8.076,1.022,9.402-0.554c1.326-1.576,1.75-4.365-0.891-5.267C19.336,17.287,12.959,16.251,10.154,20.201z"></path>
            <path fill="#212121" d="M17.615,29.677c-0.502,0-0.873-0.03-1.052-0.069c-0.086-0.019-0.236-0.035-0.434-0.06c-5.344-0.679-8.053-2.784-8.052-6.255c0.001-2.698,1.17-7.238,8.986-7.32l0.181-0.002c3.444-0.038,6.414-0.068,8.272,1.818c1.173,1.191,1.712,3,1.647,5.53c-0.044,1.688-0.785,3.147-2.144,4.217C22.785,29.296,19.388,29.677,17.615,29.677z M17.086,17.973c-7.006,0.074-7.008,4.023-7.008,5.321c-0.001,3.109,3.598,3.926,6.305,4.27c0.273,0.035,0.48,0.063,0.601,0.089c0.563,0.101,4.68,0.035,6.855-1.732c0.865-0.702,1.299-1.57,1.326-2.653c0.051-1.958-0.301-3.291-1.073-4.075c-1.262-1.281-3.834-1.255-6.825-1.222L17.086,17.973z"></path>
            <path fill="#e1f5fe" d="M15.078,19.043c1.957-0.326,5.122-0.529,4.435,1.304c-0.489,1.304-7.185,2.185-7.185,0.652C12.328,19.467,15.078,19.043,15.078,19.043z"></path>
          </svg>
          <span class="ticket-save-now" aria-hidden="true">save</span>
          <span class="ticket-save-play">save</span>
        </button>


      </div>

      <p v-if="exportError" class="ticket-error" role="alert">{{ exportError }}</p>
    </div>
  </div>
</template>

<style scoped>
.ticket-overlay {
  position: fixed;
  z-index: 1000;
  inset: 0;
  display: grid;
  overflow-y: auto;
  padding: 24px;
  place-items: center;
  background: rgb(14 19 14 / 58%);
  backdrop-filter: blur(8px);
}

.ticket-shell {
  display: flex;
  width: min(100%, 360px);
  flex-direction: column;
  align-items: center;
  gap: 18px;
  padding: 8px 12px 16px;
}

.ticket-save-hint {
  margin: 0;
  color: rgb(255 255 255 / 74%);
  font-size: 0.78rem;
  letter-spacing: 0.04em;
}

.holographic-ticket-card {
  --width: 250px;
  --height: 445px;
  --perforation-size: 12px;
  --cutouts-adjust: 74px;

  position: relative;
  display: grid;
  width: var(--width);
  height: var(--height);
  grid-template-areas:
    "header"
    "body"
    "footer";
  grid-template-rows: auto 1fr auto;
  gap: 1rem;
  padding: var(--perforation-size) 0;
  overflow: hidden;
  color: #0b0d0c;
  font-family: "Inter", "PingFang SC", "Microsoft YaHei", sans-serif;
  font-size: 1rem;
  user-select: none;
  filter: drop-shadow(0 2px 1px #00000025) drop-shadow(0 4px 3px #00000025)
    drop-shadow(0 10px 9px #00000025) drop-shadow(0 20px 20px #00000025)
    drop-shadow(0 40px 40px #00000025);
  animation: ticket-hover 3s ease infinite;
  will-change: transform, filter;
}

@keyframes ticket-hover {
  50% {
    filter: drop-shadow(0 4px 3px #00000015) drop-shadow(0 6px 6px #00000015)
      drop-shadow(0 16px 14px #00000015) drop-shadow(0 30px 28px #00000015)
      drop-shadow(0 60px 60px #00000015);
    transform: translateY(-7px) scale(1.02);
  }
}

.ticket-filter {
  position: absolute;
}

.ticket-bg {
  position: absolute;
  inset: 0;
  border-radius: inherit;
  background-color: #fff;
  background-image:
    linear-gradient(to bottom, #fe58, 90%, #0002),
    conic-gradient(
      at 60% 50%,
      #ccc,
      #ff6bfe,
      #00f9f8,
      #ddd,
      #0081fd,
      #eef0bc,
      #0081fd,
      #ff6bfe,
      #0002,
      #0081fd,
      #ddd,
      #01fefb,
      #ccc
    );
  filter: url(#holographic-ticket-bump);
  mask:
    radial-gradient(
      circle at 50% 0,
      #fff0 calc(var(--perforation-size) - 5px),
      #000 calc(var(--perforation-size) - 4px)
    ),
    radial-gradient(
      circle at 50% 100%,
      #fff0 calc(var(--perforation-size) - 5px),
      #000 calc(var(--perforation-size) - 4px)
    ),
    radial-gradient(circle 8px at left center, #000 98%, #0000 100%),
    radial-gradient(circle 8px at right center, #000 98%, #0000 100%),
    repeating-linear-gradient(
      90deg,
      #000 10px,
      #000 15px,
      #0000 16px,
      #0000 24px
    );
  mask-repeat: repeat-x, repeat-x, no-repeat, no-repeat, repeat-x;
  mask-size:
    calc(var(--perforation-size) * 2) 100%,
    calc(var(--perforation-size) * 2) 100%,
    16px 16px,
    16px 16px,
    10px 2px;
  mask-position:
    calc(0.5 * var(--perforation-size)) top,
    calc(0.5 * var(--perforation-size)) bottom,
    left var(--cutouts-adjust),
    right var(--cutouts-adjust),
    0 calc(var(--cutouts-adjust) + 7px);
  mask-composite: intersect, exclude, add, add;
}

.ticket-bg::before {
  position: absolute;
  inset: 0;
  border-radius: inherit;
  background:
    radial-gradient(circle at 70% 20%, #f0f, #0000),
    repeating-radial-gradient(circle at 30% 80%, #fff, #f4a 48px, #eeeeee 150px);
  content: "";
  mix-blend-mode: color-burn;
}

.ticket-bg::after {
  position: absolute;
  inset: 0;
  border-radius: inherit;
  background: linear-gradient(to bottom, #f205, #f00, #0f0, #f205);
  background-position: 0 0;
  background-repeat: repeat;
  background-size: 100% 300%;
  content: "";
  mix-blend-mode: difference;
  animation: ticket-bg-pos 3s ease-in-out infinite alternate;
}

@keyframes ticket-bg-pos {
  to {
    background-position: 0 500px;
  }
}

.ticket-header {
  position: relative;
  z-index: 1;
  grid-area: header;
  margin: 0 8px;
  color: #ffffff9f;
  font-family: "Impact", "Arial Black", sans-serif;
  font-size: 2.15rem;
  letter-spacing: 2px;
  text-align: center;
  text-shadow: 0 0 0 #000;
  -webkit-text-stroke: #fff 0.5px;
  mix-blend-mode: difference;
}

.ticket-symbol {
  position: absolute;
  top: 1.3em;
  right: 0;
  color: #fff;
  font-size: 1.1em;
  line-height: 0.5;
  opacity: 0.2;
  rotate: 185deg;
}

.ticket-body {
  position: relative;
  z-index: 1;
  grid-area: body;
  margin: 0 1.05em;
  padding: 0.5em;
  font-weight: 300;
}

.ticket-kicker {
  margin: 0;
  font-size: 0.58rem;
  font-weight: 700;
  letter-spacing: 0.16em;
}

.ticket-body h2 {
  max-width: 100%;
  margin: 8px 0 0;
  font-family: "Songti SC", "STSong", "Noto Serif CJK SC", serif;
  font-size: 1.95rem;
  font-weight: 600;
  letter-spacing: -0.04em;
  line-height: 1.02;
  overflow-wrap: anywhere;
}

.ticket-route {
  margin: 8px 0 0;
  font-size: 0.72rem;
  line-height: 1.45;
  overflow-wrap: anywhere;
}

.ticket-valid {
  margin: 14px 0 0;
  font-size: 0.66rem;
  font-weight: 600;
}

.ticket-meta {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
  margin-top: 12px;
  font-size: 0.58rem;
  letter-spacing: 0.09em;
}

.ticket-meta span {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.ticket-meta strong {
  font-size: 0.8rem;
  letter-spacing: 0.04em;
}

.ticket-caption {
  margin: 14px 0 0;
  font-size: 0.62rem;
  line-height: 1.5;
}

.ticket-footer {
  position: relative;
  z-index: 1;
  grid-area: footer;
  margin: 0 1em 1em;
}

.ticket-number {
  margin-bottom: 0.7rem;
  border-radius: 999px 0;
  color: #000;
  font-size: 0.62rem;
  font-weight: 300;
  text-align: center;
}

.ticket-number span {
  font-weight: 700;
  letter-spacing: 0.06em;
}

.ticket-barcode {
  width: 0;
  height: 32px;
  justify-self: center;
  box-shadow:
    0 0 0 1px #000,
    5px 0 0 1px #000,
    7px 0 0 1px #000,
    11px 0 0 1px #000,
    15px 0 0 1px #000,
    16px 0 0 1px #000,
    22px 0 0 1px #000,
    27px 0 0 1px #000,
    30px 0 0 1px #000,
    35px 0 0 1px #000,
    36px 0 0 1px #000,
    39px 0 0 1px #000,
    43px 0 0 1px #000,
    47px 0 0 1px #000,
    50px 0 0 1px #000,
    55px 0 0 1px #000,
    59px 0 0 1px #000,
    60px 0 0 1px #000,
    64px 0 0 1px #000,
    69px 0 0 1px #000,
    70px 0 0 1px #000,
    74px 0 0 1px #000;
  transform: translateX(37px);
}

.ticket-notes {
  position: absolute;
  z-index: 1;
  inset: 0;
  overflow: hidden;
  color: #e7e7e7;
  font-size: 5rem;
  mix-blend-mode: color-burn;
  transform: translateY(20%);
}

.ticket-notes:nth-child(2) {
  transform: translateY(40%);
}

.ticket-notes:nth-child(3) {
  transform: translateY(60%);
}

.ticket-card-wrap {
  position: relative;
  flex: none;
}

.ticket-actions {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 22px;
}

.ticket-save-button {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  overflow: hidden;
  padding: 0 10px;
  border: solid 2px black;
  border-radius: 50px;
  color: white;
  background-color: hsl(49deg 98% 60%);
  cursor: pointer;
  font-size: 17px;
  font-weight: 600;
  letter-spacing: 1px;
  text-shadow: 2px 2px rgb(116 116 116);
  text-transform: uppercase;
  transition: all 0.5s ease;
}

.ticket-save-button:active {
  transform: scale(0.9);
  transition: all 100ms ease;
}

.ticket-save-button:disabled {
  cursor: wait;
  opacity: 0.7;
}

.ticket-save-button svg {
  z-index: 2;
  transition: all 0.5s ease;
}

.ticket-save-play {
  position: relative;
  z-index: 2;
  transition: all 0.5s ease;
  transition-delay: 300ms;
}

.ticket-save-now {
  position: absolute;
  left: 0;
  z-index: 2;
  transform: translateX(-100%);
  transition: all 0.5s ease;
}

.ticket-save-button:hover svg {
  transform: scale(3) translate(50%);
}

.ticket-save-button:hover .ticket-save-now {
  transform: translateX(10px);
  transition-delay: 300ms;
}

.ticket-save-button:hover .ticket-save-play {
  transform: translateX(200%);
  transition-delay: 300ms;
}

.ticket-close-button {
  position: absolute;
  z-index: 2;
  top: -14px;
  right: -46px;
  width: 4em;
  height: 4em;
  border: none;
  border-radius: 5px;
  background: rgb(180 83 107 / 11%);
  cursor: pointer;
  transition: background 0.5s;
}

.ticket-close-x,
.ticket-close-y {
  position: absolute;
  top: 50%;
  left: 50%;
  width: 2em;
  height: 1.5px;
  background-color: #fff;
  content: "";
}

.ticket-close-x {
  transform: translateX(-50%) rotate(45deg);
}

.ticket-close-y {
  transform: translateX(-50%) rotate(-45deg);
}

.ticket-close-label {
  position: absolute;
  top: -70%;
  left: 50%;
  display: flex;
  width: 3em;
  height: 1.7em;
  align-items: center;
  justify-content: center;
  border-radius: 3px;
  color: rgb(187 229 236);
  background-color: rgb(19 22 24);
  font-size: 12px;
  opacity: 0;
  pointer-events: none;
  transform: translateX(-50%);
}

.ticket-close-button:hover {
  background-color: rgb(211 21 21);
}

.ticket-close-button:active {
  background-color: rgb(130 0 0);
}

.ticket-close-button:hover .ticket-close-label {
  animation: ticket-close-tip 0.2s forwards 0.25s;
}

@keyframes ticket-close-tip {
  to {
    opacity: 1;
  }
}

.ticket-error {
  margin: 0;
  color: #ffd6d6;
  font-size: 0.76rem;
  text-align: center;
}

@media (max-width: 480px) {
  .holographic-ticket-card {
    --width: 220px;
    --height: 392px;
    --cutouts-adjust: 65px;
  }

  .ticket-header {
    font-size: 1.85rem;
  }

  .ticket-body h2 {
    font-size: 1.7rem;
  }

  .ticket-close-button {
    top: -8px;
    right: -32px;
  }

  .ticket-actions {
    gap: 14px;
  }

  .ticket-save-button {
    font-size: 15px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .holographic-ticket-card,
  .ticket-bg::after {
    animation-duration: 0.01ms;
  }
}
</style>
