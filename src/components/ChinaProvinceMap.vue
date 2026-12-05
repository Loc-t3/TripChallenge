<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { MapChart } from "echarts/charts";
import { TooltipComponent } from "echarts/components";
import * as echarts from "echarts/core";
import { CanvasRenderer } from "echarts/renderers";
import { CHINA_GEO_JSON } from "../lib/mapGeoJson";
import type { ProvinceOption } from "../lib/regions";

echarts.use([MapChart, TooltipComponent, CanvasRenderer]);
echarts.registerMap(
  "trip-china",
  CHINA_GEO_JSON as unknown as Parameters<typeof echarts.registerMap>[1],
);

const props = defineProps<{
  provinces: ProvinceOption[];
  selectedProvinceCodes: string[];
  nationwide: boolean;
  interactive: boolean;
}>();

const emit = defineEmits<{
  "toggle-province": [provinceCode: string];
}>();

const chartElement = ref<HTMLDivElement | null>(null);
let chart: ReturnType<typeof echarts.init> | null = null;
let resizeObserver: ResizeObserver | null = null;

const selectedCodes = computed(() => new Set(props.selectedProvinceCodes));
const selectedNames = computed(() => {
  if (props.nationwide) {
    return new Set(props.provinces.map((province) => province.name));
  }

  return new Set(
    props.provinces
      .filter((province) => selectedCodes.value.has(province.code))
      .map((province) => province.name),
  );
});

const mapDescription = computed(() => {
  if (props.nationwide) {
    return "中国地图，当前选择全国范围，全部省级区域高亮。";
  }

  const names = props.provinces
    .filter((province) => selectedCodes.value.has(province.code))
    .map((province) => province.name);

  return names.length > 0
    ? `中国地图，已选择：${names.join("、")}。`
    : "中国地图，当前尚未选择省份。";
});

function renderChart() {
  if (!chart) {
    return;
  }

  chart.setOption(
    {
      animation: false,
      tooltip: {
        trigger: "item",
        backgroundColor: "rgba(36, 40, 31, 0.92)",
        borderWidth: 0,
        textStyle: {
          color: "#f9f5ed",
          fontSize: 12,
        },
      },
      series: [
        {
          type: "map",
          map: "trip-china",
          roam: false,
          layoutCenter: ["50%", "51%"],
          layoutSize: "108%",
          selectedMode: false,
          label: {
            show: false,
            color: "#f9f5ed",
            fontSize: 10,
          },
          itemStyle: {
            areaColor: "#ddd8ca",
            borderColor: "#f7f2e8",
            borderWidth: 0.8,
          },
          emphasis: {
            label: {
              show: true,
              color: "#f9f5ed",
              fontSize: 11,
            },
            itemStyle: {
              areaColor: "#6d8d75",
              borderColor: "#f7f2e8",
            },
          },
          data: props.provinces.map((province) => {
            const selected = selectedNames.value.has(province.name);

            return {
              name: province.name,
              itemStyle: {
                areaColor: selected ? "#4f8f6f" : "#e5dfd1",
                borderColor: "#f7f2e8",
              },
            };
          }),
        },
      ],
    },
    true,
  );
}

function handleMapClick(params: { name?: string }) {
  if (!props.interactive || props.nationwide || typeof params.name !== "string") {
    return;
  }

  const province = props.provinces.find((item) => item.name === params.name);
  if (province) {
    emit("toggle-province", province.code);
  }
}

function toggleProvince(province: ProvinceOption) {
  if (!props.interactive || props.nationwide) {
    return;
  }
  emit("toggle-province", province.code);
}

onMounted(async () => {
  await nextTick();
  if (!chartElement.value) {
    return;
  }

  chart = echarts.init(chartElement.value);
  chart.on("click", handleMapClick);
  renderChart();

  resizeObserver = new ResizeObserver(() => chart?.resize());
  resizeObserver.observe(chartElement.value);
});

watch(
  () => [props.nationwide, props.selectedProvinceCodes.join(",")],
  () => renderChart(),
);

onBeforeUnmount(() => {
  resizeObserver?.disconnect();
  chart?.dispose();
  chart = null;
});
</script>

<template>
  <div class="china-map-panel">
    <div
      ref="chartElement"
      class="china-map-chart"
      role="img"
      :aria-label="mapDescription"
    ></div>

    <div class="province-picker">
      <div class="province-picker-heading">
        <span class="card-kicker">省级范围</span>
        <span class="province-picker-hint">
          {{ nationwide ? "全国范围" : interactive ? "点击地图或按钮选择" : "房主正在选择" }}
        </span>
      </div>

      <div class="province-chip-grid" role="group" aria-label="省份选择">
        <button
          v-for="province in provinces"
          :key="province.code"
          class="province-chip"
          :class="{ 'is-selected': selectedNames.has(province.name) }"
          type="button"
          :disabled="!interactive || nationwide"
          :aria-pressed="selectedNames.has(province.name)"
          @click="toggleProvince(province)"
        >
          {{ province.name }}
        </button>
      </div>
    </div>
  </div>
</template>
