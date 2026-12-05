<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { usePeerRoom } from "./composables/usePeerRoom";
import type { TripScope } from "./lib/tripDraw";
import { buildInviteUrl, normalizeRoomId } from "./lib/room";

const TripPlanner = defineAsyncComponent(() => import("./components/TripPlanner.vue"));

const {
  state: roomState,
  isBusy,
  isConnected,
  createRoom: connectAsHost,
  joinRoom: connectAsGuest,
  leaveRoom,
  dismissNotice,
  updateTripScope,
  drawCity,
  drawCounty,
  undoCity,
  undoCounty,
  finishTrip,
} = usePeerRoom();

const joinDialogOpen = ref(false);
const joinInput = ref("");
const joinError = ref("");
const joinInputElement = ref<HTMLInputElement | null>(null);
const copyFeedback = ref("复制邀请链接");
const membersExpanded = ref(false);
let copyFeedbackTimer: ReturnType<typeof setTimeout> | null = null;

const inviteUrl = computed(() => {
  if (!roomState.roomId) {
    return "";
  }

  return buildInviteUrl(roomState.roomId, window.location.href);
});

const roomCode = computed(() => {
  const groups = roomState.roomId.match(/.{1,8}/g);
  return groups ? groups.join(" ") : roomState.roomId;
});

const statusLabel = computed(() => {
  switch (roomState.status) {
    case "creating":
      return "正在创建";
    case "joining":
      return "正在加入";
    case "connected":
      return "房间在线";
    case "ended":
      return "已结束";
    case "error":
      return "连接异常";
    default:
      return "准备中";
  }
});

const selfLabel = computed(() =>
  roomState.mode === "host" ? "你是发起人" : "你是参与者",
);

const showMembersToggle = computed(() => roomState.members.length > 4);
const memberListScrollable = computed(
  () => showMembersToggle.value && membersExpanded.value,
);

function openJoinDialog() {
  if (isBusy.value) {
    return;
  }

  joinError.value = "";
  joinDialogOpen.value = true;
  void nextTick(() => joinInputElement.value?.focus());
}

function closeJoinDialog() {
  if (!isBusy.value) {
    joinDialogOpen.value = false;
  }
}

function createRoom() {
  membersExpanded.value = false;
  joinDialogOpen.value = false;
  connectAsHost();
}

function submitJoin() {
  const roomId = normalizeRoomId(joinInput.value);
  if (!roomId) {
    joinError.value = "请输入有效的房间号或邀请链接。";
    void nextTick(() => joinInputElement.value?.focus());
    return;
  }

  joinError.value = "";
  membersExpanded.value = false;
  joinDialogOpen.value = false;
  connectAsGuest(roomId);
}

function handleTripScope(scope: TripScope) {
  updateTripScope(scope);
}
function returnHome() {
  membersExpanded.value = false;
  leaveRoom();
  joinDialogOpen.value = false;
  joinError.value = "";

  if (window.location.hash.startsWith("#/join/")) {
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${window.location.search}`,
    );
  }
}

watch(showMembersToggle, (visible) => {
  if (!visible) {
    membersExpanded.value = false;
  }
});
function toggleMemberList() {
  membersExpanded.value = !membersExpanded.value;
}
function fallbackCopy(text: string) {
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.select();

  const copied = document.execCommand("copy");
  textarea.remove();

  if (!copied) {
    throw new Error("Copy failed");
  }
}

async function copyInviteLink() {
  if (!inviteUrl.value) {
    return;
  }

  try {
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(inviteUrl.value);
    } else {
      fallbackCopy(inviteUrl.value);
    }
    copyFeedback.value = "已复制";
  } catch {
    try {
      fallbackCopy(inviteUrl.value);
      copyFeedback.value = "已复制";
    } catch {
      copyFeedback.value = "复制失败";
    }
  }

  if (copyFeedbackTimer) {
    clearTimeout(copyFeedbackTimer);
  }
  copyFeedbackTimer = setTimeout(() => {
    copyFeedback.value = "复制邀请链接";
    copyFeedbackTimer = null;
  }, 1800);
}

function handleKeydown(event: KeyboardEvent) {
  if (event.key === "Escape") {
    closeJoinDialog();
  }
}

onMounted(() => {
  const roomIdFromLink = normalizeRoomId(window.location.hash);
  if (roomIdFromLink) {
    joinInput.value = roomIdFromLink;
    openJoinDialog();
  }

  window.addEventListener("keydown", handleKeydown);
});

onBeforeUnmount(() => {
  window.removeEventListener("keydown", handleKeydown);
  if (copyFeedbackTimer) {
    clearTimeout(copyFeedbackTimer);
  }
});
</script>

<template>
  <main class="app-shell">
    <section v-if="roomState.status === 'idle'" class="landing">
      <div class="brand-mark" aria-hidden="true">
        <span></span>
        <span></span>
        <span></span>
      </div>

      <p class="eyebrow">TRIP CHALLENGE · 好友出游挑战</p>
      <h1>下一站，<br /><em>交给随机。</em></h1>
      <p class="lead">
        创建一间临时房间，把邀请链接发给同行的朋友。无需注册，数据只留在发起人的浏览器里。
      </p>

      <div class="landing-actions">
        <button class="button button-primary" type="button" @click="createRoom">
          创建房间
        </button>
        <button class="button button-secondary" type="button" @click="openJoinDialog">
          加入房间
        </button>
      </div>

      <p class="landing-note">房主关闭页面 · 房间自动结束 · 不保存房间数据</p>
    </section>

    <section v-else class="room-page">
      <header class="room-header">
        <button class="back-button" type="button" @click="returnHome">
          <span aria-hidden="true">←</span>
          返回首页
        </button>
        <span class="status-pill" :class="`status-${roomState.status}`">
          {{ statusLabel }}
        </span>
      </header>

      <div v-if="isBusy" class="state-card" aria-live="polite">
        <span class="spinner" aria-hidden="true"></span>
        <p class="eyebrow">{{ roomState.mode === "host" ? "CREATING ROOM" : "JOINING ROOM" }}</p>
        <h1>{{ roomState.mode === "host" ? "正在创建房间" : "正在连接房间" }}</h1>
        <p>正在通过信令服务连接浏览器，请稍候。</p>
      </div>

      <div
        v-else-if="roomState.status === 'error' || roomState.status === 'ended'"
        class="state-card"
        aria-live="polite"
      >
        <div class="state-symbol" aria-hidden="true">
          {{ roomState.status === "ended" ? "—" : "!" }}
        </div>
        <p class="eyebrow">
          {{ roomState.status === "ended" ? "ROOM CLOSED" : "CONNECTION ERROR" }}
        </p>
        <h1>{{ roomState.status === "ended" ? "房间已结束" : "没能进入房间" }}</h1>
        <p>{{ roomState.errorMessage }}</p>
        <button class="button button-primary compact" type="button" @click="returnHome">
          回到首页
        </button>
      </div>

      <div v-else-if="isConnected" class="room-layout map-room-layout">
        <section class="room-content">
          <div class="room-top-layout">
          <div class="room-intro">
            <p class="eyebrow">{{ roomState.mode === "host" ? "YOUR ROOM" : "ROOM CONNECTED" }}</p>
            <h1>选一个范围，<br /><em>把下一站交给随机。</em></h1>
            <p class="lead room-lead">
              {{ selfLabel }}。{{ roomState.mode === "host" ? "选择全国或指定省份，然后逐级抽取。" : "房主的范围选择与抽取结果会实时同步到这里。" }}
            </p>
          </div>

          <section v-if="roomState.mode === 'host'" class="invite-card room-access-card">
            <div class="invite-heading">
              <div>
                <p class="card-kicker">邀请链接</p>
                <p class="invite-help">把这个链接发送给同行的朋友</p>
              </div>
              <span class="host-badge">房主</span>
            </div>

            <div class="invite-row">
              <input
                class="invite-input"
                type="text"
                :value="inviteUrl"
                readonly
                aria-label="邀请链接"
                @focus="($event.target as HTMLInputElement).select()"
              />
              <button class="button button-primary copy-button" type="button" @click="copyInviteLink">
                {{ copyFeedback }}
              </button>
            </div>

            <p class="room-code">房间号 <span>{{ roomCode }}</span></p>
          </section>

          <section v-else class="guest-note room-access-card">
            <span class="note-dot" aria-hidden="true"></span>
            <div>
              <strong>你已经进入房间</strong>
              <p>地图由房主操作，你可以实时看到范围和抽取结果。</p>
            </div>
          </section>

          </div>

          <TripPlanner
            :trip="roomState.trip"
            :is-host="roomState.mode === 'host'"
            @update-scope="handleTripScope"
            @draw-city="drawCity"
            @draw-county="drawCounty"
            @undo-city="undoCity"
            @undo-county="undoCounty"
            @finish-trip="finishTrip"
          >
            <template #sidebar>
              <aside class="members-card" aria-labelledby="members-title">
                <div class="members-heading">
                  <div>
                    <p class="card-kicker">此刻在线</p>
                    <h2 id="members-title">房间成员</h2>
                  </div>
                  <span class="member-count">{{ roomState.members.length }} 人</span>
                </div>

                <div
                  class="member-list-viewport"
                  :class="{ 'is-scrollable': memberListScrollable }"
                >
                  <ul class="member-list">
                    <li v-for="member in roomState.members" :key="member.id" class="member-item">
                      <span
                        class="member-avatar"
                        :style="{ backgroundColor: member.color }"
                        aria-hidden="true"
                      ></span>
                      <span class="member-copy">
                        <span class="member-name-row">
                          <strong>{{ member.label }}</strong>
                          <span class="member-role-inline">- {{ member.role === "host" ? "房主操作" : "实时观看" }}</span>
                        </span>
                      </span>
                      <span v-if="member.id === roomState.selfId" class="you-badge">我</span>
                    </li>
                  </ul>
                </div>

                <p class="members-footnote">
                  在线状态由发起人浏览器的实时连接决定，不代表账号登录状态。
                </p>

                <button
                  v-if="showMembersToggle"
                  class="members-toggle"
                  type="button"
                  :aria-expanded="memberListScrollable"
                  @click="toggleMemberList"
                >
                  <span>{{ memberListScrollable ? "收起人员列表" : "查看全部成员" }}</span>
                  <span aria-hidden="true">{{ memberListScrollable ? "↑" : "↓" }}</span>
                </button>
              </aside>
            </template>
          </TripPlanner>
        </section>
      </div>
    </section>

    <Transition name="toast">
      <button
        v-if="roomState.notice"
        class="toast"
        type="button"
        role="status"
        @click="dismissNotice"
      >
        <span class="toast-dot" aria-hidden="true"></span>
        {{ roomState.notice }}
      </button>
    </Transition>

    <div
      v-if="joinDialogOpen"
      class="dialog-backdrop"
      role="presentation"
      @click.self="closeJoinDialog"
    >
      <form class="join-dialog" role="dialog" aria-modal="true" aria-labelledby="join-title" @submit.prevent="submitJoin">
        <button
          class="dialog-close"
          type="button"
          aria-label="关闭加入房间窗口"
          @click="closeJoinDialog"
        >
          ×
        </button>
        <p class="eyebrow">JOIN A ROOM</p>
        <h2 id="join-title">加入好友的房间</h2>
        <p class="dialog-description">粘贴邀请链接，或输入 32 位房间号。</p>

        <label class="field-label" for="room-input">房间号 / 邀请链接</label>
        <input
          id="room-input"
          ref="joinInputElement"
          v-model="joinInput"
          class="text-input"
          type="text"
          autocomplete="off"
          spellcheck="false"
          placeholder="粘贴邀请链接或房间号"
          @input="joinError = ''"
        />
        <p v-if="joinError" class="field-error" role="alert">{{ joinError }}</p>

        <div class="dialog-actions">
          <button class="button button-secondary" type="button" @click="closeJoinDialog">
            取消
          </button>
          <button class="button button-primary" type="submit">加入房间</button>
        </div>
      </form>
    </div>
  </main>
</template>
