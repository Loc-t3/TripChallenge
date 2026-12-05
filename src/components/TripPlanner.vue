<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, watch } from "vue";
import ChinaProvinceMap from "./ChinaProvinceMap.vue";
import DrawRevealCard from "./DrawRevealCard.vue";
import TripResultCard from "./TripResultCard.vue";
import { CHINA_PROVINCES } from "../lib/regions";
import {
  canUndoCity,
  canUndoCounty,
  type TripScope,
  type TripSelectionMode,
  type TripState,
} from "../lib/tripDraw";

const props = defineProps<{
  trip: TripState;
  isHost: boolean;
}>();

const emit = defineEmits<{
  "update-scope": [scope: TripScope];
  "draw-city": [];
  "draw-county": [];
  "undo-city": [];
  "undo-county": [];
  "finish-trip": [];
}>();

const isSelecting = computed(() => props.trip.phase === "selecting");
const selectedProvinceCodes = computed(() => props.trip.scope.provinceCodes);
const selectedProvinceCount = computed(() => selectedProvinceCodes.value.length);
const mapInteractive = computed(
  () =>
    props.isHost &&
    isSelecting.value &&
    props.trip.scope.mode === "provinces",
);
const canDrawCity = computed(
  () =>
    props.trip.scope.mode === "nationwide" ||
    selectedProvinceCodes.value.length > 0,
);
const cityCounties = computed(() => props.trip.city?.counties ?? []);
const countySelection = computed(() => props.trip.county?.code ?? "");
const cityUndoAvailable = computed(() => canUndoCity(props.trip));
const countyUndoAvailable = computed(() => canUndoCounty(props.trip));

type RevealKind = "city" | "county";

interface RevealState {
  visible: boolean;
  revealed: boolean;
  kind: RevealKind;
}

const revealState = reactive<RevealState>({
  visible: false,
  revealed: false,
  kind: "city",
});
let revealTimer: ReturnType<typeof setTimeout> | null = null;

const revealKindLabel = computed(() =>
  revealState.kind === "city" ? "城市抽取" : "县区抽取",
);
const revealResultTitle = computed(() =>
  revealState.kind === "city"
    ? props.trip.city?.name ?? ""
    : props.trip.county?.name ?? "",
);
const revealResultSubtitle = computed(() =>
  revealState.kind === "city"
    ? props.trip.city?.provinceName ?? ""
    : props.trip.city
      ? `${props.trip.city.provinceName} · ${props.trip.city.name}`
      : "",
);
const mapResultProvinceCode = computed(() =>
  revealState.visible && !revealState.revealed
    ? undefined
    : props.trip.city?.provinceCode,
);

function clearReveal() {
  if (revealTimer) {
    clearTimeout(revealTimer);
    revealTimer = null;
  }
  revealState.visible = false;
  revealState.revealed = false;
}

function showReveal(kind: RevealKind) {
  clearReveal();
  revealState.kind = kind;
  revealState.visible = true;
}

function beginCityReveal() {
  if (!props.isHost || !canDrawCity.value || revealState.visible) {
    return;
  }
  showReveal("city");
  emit("draw-city");
}

function beginCountyReveal() {
  if (!props.isHost || cityCounties.value.length === 0 || revealState.visible) {
    return;
  }
  showReveal("county");
  emit("draw-county");
}

function revealCurrentCard() {
  if (!revealState.visible || revealState.revealed) {
    return;
  }

  revealState.revealed = true;
  if (revealTimer) {
    clearTimeout(revealTimer);
  }
  revealTimer = setTimeout(() => {
    revealState.visible = false;
    revealTimer = null;
  }, 3000);
}

watch(
  () => props.trip.phase,
  (phase) => {
    if (phase === "selecting") {
      clearReveal();
    }
  },
);

onBeforeUnmount(clearReveal);
const phaseLabel = computed(() => {
  switch (props.trip.phase) {
    case "selecting":
      return "选择范围";
    case "city-result":
      return "城市结果";
    case "county-result":
      return "县区结果";
    case "final":
      return "最终目的地";
  }
});

function setMode(mode: TripSelectionMode) {
  if (!props.isHost || !isSelecting.value || mode === props.trip.scope.mode) {
    return;
  }

  emit("update-scope", {
    mode,
    provinceCodes: [],
  });
}

function toggleProvince(provinceCode: string) {
  if (!props.isHost || !isSelecting.value) {
    return;
  }

  const nextCodes = new Set(selectedProvinceCodes.value);
  if (nextCodes.has(provinceCode)) {
    nextCodes.delete(provinceCode);
  } else {
    nextCodes.add(provinceCode);
  }

  emit("update-scope", {
    mode: "provinces",
    provinceCodes: [...nextCodes],
  });
}

function clearProvinces() {
  if (!props.isHost || !isSelecting.value) {
    return;
  }

  emit("update-scope", {
    mode: "provinces",
    provinceCodes: [],
  });
}

function finishTrip() {
  if (props.isHost) {
    emit("finish-trip");
  }
}
</script>

<template>
  <section class="planner-panel" aria-labelledby="planner-title">
    <div class="planner-heading">
      <div>
        <p class="eyebrow">{{ phaseLabel }}</p>
        <h2 id="planner-title">
          {{ isSelecting ? "先把范围画出来。" : trip.city?.name }}
        </h2>
      </div>
    </div>

    <div v-if="isSelecting" class="scope-controls-layout">
      <div class="scope-controls">
        <div class="scope-primary-row">
          <div class="scope-switch" role="group" aria-label="抽取范围">
            <button
              class="scope-option"
              :class="{ 'is-selected': trip.scope.mode === 'nationwide' }"
              type="button"
              :disabled="!isHost"
              :aria-pressed="trip.scope.mode === 'nationwide'"
              @click="setMode('nationwide')"
            >
              全国
            </button>
            <button
              class="scope-option"
              :class="{ 'is-selected': trip.scope.mode === 'provinces' }"
              type="button"
              :disabled="!isHost"
              :aria-pressed="trip.scope.mode === 'provinces'"
              @click="setMode('provinces')"
            >
              指定省份
            </button>
          </div>

          <button
            v-if="isHost"
            class="button button-primary draw-city-button"
            type="button"
            :disabled="!canDrawCity"
            @click="beginCityReveal"
          >
            抽取城市
          </button>
        </div>

        <p class="scope-description">
          {{
            trip.scope.mode === "nationwide"
              ? "从全国所有可抽取城市中随机选择。"
              : selectedProvinceCount > 0
                ? `已选择 ${selectedProvinceCount} 个省份，城市将在这些省份中随机产生。`
                : "点击地图上的省份进行多选。"
          }}
        </p>

        <div v-if="trip.scope.mode === 'provinces'" class="scope-tools">
          <span>{{ selectedProvinceCount }} 个省份</span>
          <button
            class="text-action"
            type="button"
            :disabled="!isHost || selectedProvinceCount === 0"
            @click="clearProvinces"
          >
            清空
          </button>
        </div>
      </div>

      <span class="scope-controls-spacer" aria-hidden="true"></span>
    </div>
    <div class="planner-map-layout">
      <div class="planner-map-column">
        <ChinaProvinceMap
          :provinces="CHINA_PROVINCES"
          :selected-province-codes="selectedProvinceCodes"
          :nationwide="trip.scope.mode === 'nationwide'"
          :interactive="mapInteractive"
          :active-province-code="mapResultProvinceCode"
          @toggle-province="toggleProvince"
        />
      </div>

      <aside class="planner-sidebar">
        <slot name="sidebar" />
      </aside>
    </div>

    <div v-if="isSelecting && !isHost" class="planner-actions">
      <p class="guest-status">房主正在选择抽取范围，结果会实时同步到这里。</p>
    </div>

    <section
      v-else-if="trip.phase === 'city-result' && trip.city"
      class="draw-result-stage"
    >

      <div
        v-if="!revealState.visible || revealState.revealed"
        class="draw-result-panel"
        aria-live="polite"
      >
        <div class="draw-result-heading">
          <p class="card-kicker">{{ trip.city.provinceName }} - {{ trip.city.name }}</p>
          <h3>{{ trip.city.name }}</h3>
        </div>

        <div class="county-heading">
          <span>县区列表</span>
          <span>{{ cityCounties.length }} 个</span>
        </div>
        <div class="county-grid">
          <span
            v-for="county in cityCounties"
            :key="county.code"
            class="county-chip"
          >
            {{ county.name }}
          </span>
        </div>

        <div v-if="isHost" class="phase-actions">
          <button
            class="button button-secondary"
            type="button"
            :disabled="!cityUndoAvailable"
            @click="emit('undo-city')"
          >
            {{ cityUndoAvailable ? "回溯城市" : "城市回溯已用" }}
          </button>
          <button class="button button-secondary" type="button" @click="finishTrip">
            结束并生成卡片
          </button>
          <button
            class="button button-primary"
            type="button"
            :disabled="cityCounties.length === 0"
            @click="beginCountyReveal"
          >
            继续抽取县区
          </button>
        </div>
        <p v-else class="guest-status">房主可以选择继续抽县区，或结束并生成最终卡片。</p>
      </div>
    </section>

    <section
      v-else-if="trip.phase === 'county-result' && trip.city && trip.county"
      class="draw-result-stage"
    >

      <div
        v-if="!revealState.visible || revealState.revealed"
        class="draw-result-panel"
        aria-live="polite"
      >
        <div class="draw-result-heading">
          <p class="card-kicker">县区已抽出</p>
          <h3>{{ trip.county.name }}</h3>
          <p>{{ trip.city.provinceName }} · {{ trip.city.name }}</p>
        </div>

        <div class="county-heading">
          <span>本轮县区范围</span>
          <span>{{ cityCounties.length }} 个</span>
        </div>
        <div class="county-grid">
          <span
            v-for="county in cityCounties"
            :key="county.code"
            class="county-chip"
            :class="{ 'is-selected': county.code === countySelection }"
          >
            {{ county.name }}
          </span>
        </div>

        <div v-if="isHost" class="phase-actions">
          <button
            class="button button-secondary"
            type="button"
            :disabled="!countyUndoAvailable"
            @click="emit('undo-county')"
          >
            {{ countyUndoAvailable ? "回溯县区" : "县区回溯已用" }}
          </button>
          <button class="button button-primary" type="button" @click="finishTrip">
            结束并生成卡片
          </button>
        </div>
        <p v-else class="guest-status">房主正在确认最终目的地。</p>
      </div>
    </section>

    <section v-else-if="trip.phase === 'final'" class="draw-result-stage">

      <TripResultCard
        v-if="!revealState.visible"
        :trip="trip"
      />
    </section>
    <div
      v-if="revealState.visible"
      class="draw-reveal-overlay"
      :class="{ 'is-revealed': revealState.revealed }"
    >
      <DrawRevealCard
        :kind-label="revealKindLabel"
        :result-title="revealResultTitle"
        :result-subtitle="revealResultSubtitle"
        :revealed="revealState.revealed"
        @reveal="revealCurrentCard"
      />
    </div>
  </section>
</template>