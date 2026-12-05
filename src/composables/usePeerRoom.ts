import { computed, onBeforeUnmount, reactive } from "vue";
import { Peer, type DataConnection } from "peerjs";
import {
  createHostPeerId,
  createRoomId,
  normalizeMemberColor,
  pickRandomColor,
  type Member,
  type RoomMode,
  type RoomStatus,
} from "../lib/room";
import {
  createInitialTripState,
  drawCity as transitionDrawCity,
  drawCounty as transitionDrawCounty,
  finishTrip as transitionFinishTrip,
  parseTripState,
  setTripScope as transitionSetTripScope,
  undoCity as transitionUndoCity,
  undoCounty as transitionUndoCounty,
  type TripScope,
  type TripState,
  type TripTransition,
} from "../lib/tripDraw";

interface HelloMessage {
  type: "hello";
  color: string;
}

interface SnapshotMessage {
  type: "snapshot";
  roomId: string;
  members: Member[];
  trip: TripState;
}

interface MembersUpdatedMessage {
  type: "members-updated";
  members: Member[];
  joinedId?: string;
}

interface TripStateMessage {
  type: "trip-state";
  trip: TripState;
}

interface RoomEndedMessage {
  type: "room-ended";
  reason?: string;
}

type HostMessage =
  | SnapshotMessage
  | MembersUpdatedMessage
  | TripStateMessage
  | RoomEndedMessage;

interface RoomState {
  status: RoomStatus;
  mode: RoomMode | null;
  roomId: string;
  selfId: string;
  members: Member[];
  trip: TripState;
  errorMessage: string;
  notice: string;
}

const initialState = (): RoomState => ({
  status: "idle",
  mode: null,
  roomId: "",
  selfId: "",
  members: [],
  trip: createInitialTripState(),
  errorMessage: "",
  notice: "",
});

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isMember(value: unknown): value is Member {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    (value.role === "host" || value.role === "guest") &&
    typeof value.label === "string" &&
    typeof value.color === "string"
  );
}

function parseMembers(value: unknown): Member[] | null {
  if (!Array.isArray(value) || !value.every(isMember)) {
    return null;
  }

  return value.map((member) => ({ ...member }));
}

function parseHello(raw: unknown): HelloMessage | null {
  if (!isRecord(raw) || raw.type !== "hello") {
    return null;
  }

  return {
    type: "hello",
    color: normalizeMemberColor(raw.color),
  };
}

function parseHostMessage(raw: unknown): HostMessage | null {
  if (!isRecord(raw)) {
    return null;
  }

  if (raw.type === "snapshot" && typeof raw.roomId === "string") {
    const members = parseMembers(raw.members);
    const trip = parseTripState(raw.trip);
    if (members && trip) {
      return { type: "snapshot", roomId: raw.roomId, members, trip };
    }
  }

  if (raw.type === "members-updated") {
    const members = parseMembers(raw.members);
    if (members) {
      return {
        type: "members-updated",
        members,
        joinedId: typeof raw.joinedId === "string" ? raw.joinedId : undefined,
      };
    }
  }

  if (raw.type === "trip-state") {
    const trip = parseTripState(raw.trip);
    if (trip) {
      return { type: "trip-state", trip };
    }
  }

  if (raw.type === "room-ended") {
    return {
      type: "room-ended",
      reason: typeof raw.reason === "string" ? raw.reason : undefined,
    };
  }

  return null;
}

function cloneTripForWire(trip: TripState): TripState {
  return JSON.parse(JSON.stringify(trip)) as TripState;
}
function peerErrorMessage(error: unknown): string {
  const type =
    isRecord(error) && typeof error.type === "string" ? error.type : "";

  switch (type) {
    case "peer-unavailable":
      return "房间不存在，或发起人已经关闭了页面。";
    case "unavailable-id":
      return "房间号刚刚被占用，请重新创建房间。";
    case "browser-incompatible":
      return "当前浏览器不支持 WebRTC，请更换新版浏览器。";
    case "network":
    case "server-error":
    case "socket-error":
    case "socket-closed":
      return "无法连接房间信令服务，请检查网络后重试。";
    default:
      return "房间连接失败，请稍后重试。";
  }
}

export function usePeerRoom() {
  const state = reactive<RoomState>(initialState());

  let sessionVersion = 0;
  let peer: Peer | null = null;
  let guestConnection: DataConnection | null = null;
  let joinTimeout: ReturnType<typeof setTimeout> | null = null;
  let noticeTimeout: ReturnType<typeof setTimeout> | null = null;
  const guestConnections = new Map<string, DataConnection>();

  const isBusy = computed(
    () => state.status === "creating" || state.status === "joining",
  );
  const isConnected = computed(() => state.status === "connected");

  function clearTimers() {
    if (joinTimeout) {
      clearTimeout(joinTimeout);
      joinTimeout = null;
    }

    if (noticeTimeout) {
      clearTimeout(noticeTimeout);
      noticeTimeout = null;
    }
  }

  function disposeTransport() {
    clearTimers();

    for (const connection of guestConnections.values()) {
      connection.close();
    }
    guestConnections.clear();

    if (guestConnection) {
      guestConnection.close();
      guestConnection = null;
    }

    if (peer && !peer.destroyed) {
      peer.destroy();
    }
    peer = null;
  }

  function showNotice(message: string) {
    state.notice = message;
    if (noticeTimeout) {
      clearTimeout(noticeTimeout);
    }

    noticeTimeout = setTimeout(() => {
      state.notice = "";
      noticeTimeout = null;
    }, 2600);
  }

  function reset() {
    sessionVersion += 1;
    disposeTransport();
    Object.assign(state, initialState());
  }

  function settle(status: "ended" | "error", message: string) {
    sessionVersion += 1;
    disposeTransport();
    state.status = status;
    state.errorMessage = message;
  }

  function send(connection: DataConnection, message: HostMessage) {
    if (!connection.open) {
      return;
    }

    try {
      connection.send(message);
    } catch {
      // A closing connection is removed by its close handler.
    }
  }

  function broadcast(message: HostMessage) {
    for (const connection of guestConnections.values()) {
      send(connection, message);
    }
  }

  function commitTrip(nextTrip: TripState) {
    if (state.mode !== "host" || nextTrip.revision <= state.trip.revision) {
      return;
    }

    state.trip = nextTrip;
    broadcast({ type: "trip-state", trip: cloneTripForWire(nextTrip) });
  }

  function applyHostTransition(transition: TripTransition) {
    if (state.mode !== "host" || state.status !== "connected") {
      return;
    }

    if (transition.error) {
      showNotice(transition.error);
      return;
    }

    commitTrip(transition.state);
  }

  function guestLabel(): string {
    const used = new Set(
      state.members
        .filter((member) => member.role === "guest")
        .map((member) => member.label),
    );

    let index = 1;
    while (used.has(`参与者 ${index}`)) {
      index += 1;
    }

    return `参与者 ${index}`;
  }

  function addGuest(connection: DataConnection, message: HelloMessage) {
    if (state.members.some((member) => member.id === connection.peer)) {
      return;
    }

    const member: Member = {
      id: connection.peer,
      role: "guest",
      label: guestLabel(),
      color: message.color,
    };

    state.members = [...state.members, member];
    send(connection, {
      type: "snapshot",
      roomId: state.roomId,
      members: state.members,
      trip: cloneTripForWire(state.trip),
    });
    broadcast({
      type: "members-updated",
      members: state.members,
      joinedId: member.id,
    });
    showNotice("有人新进入房间");
  }

  function attachHostConnection(connection: DataConnection, session: number) {
    connection.on("open", () => {
      if (session !== sessionVersion) {
        return;
      }
      guestConnections.set(connection.peer, connection);
    });

    connection.on("data", (raw: unknown) => {
      if (session !== sessionVersion) {
        return;
      }

      const message = parseHello(raw);
      if (message) {
        addGuest(connection, message);
      }
    });

    connection.on("close", () => {
      if (session !== sessionVersion) {
        return;
      }

      if (!guestConnections.delete(connection.peer)) {
        return;
      }

      const hadMember = state.members.some(
        (member) => member.id === connection.peer,
      );
      if (!hadMember) {
        return;
      }

      state.members = state.members.filter(
        (member) => member.id !== connection.peer,
      );
      broadcast({ type: "members-updated", members: state.members });
    });

    connection.on("error", () => {
      if (session === sessionVersion) {
        guestConnections.delete(connection.peer);
      }
    });
  }

  function createRoom() {
    reset();
    const session = sessionVersion;
    const roomId = createRoomId();
    const hostPeerId = createHostPeerId(roomId);

    state.mode = "host";
    state.status = "creating";
    state.roomId = roomId;
    state.selfId = hostPeerId;
    state.members = [
      {
        id: hostPeerId,
        role: "host",
        label: "发起人",
        color: pickRandomColor(),
      },
    ];

    const roomPeer = new Peer(hostPeerId);
    peer = roomPeer;

    roomPeer.on("open", (id) => {
      if (session !== sessionVersion) {
        return;
      }

      state.selfId = id;
      state.status = "connected";
    });

    roomPeer.on("connection", (connection) => {
      if (session !== sessionVersion) {
        connection.close();
        return;
      }
      attachHostConnection(connection, session);
    });

    roomPeer.on("disconnected", () => {
      if (session === sessionVersion && !roomPeer.destroyed) {
        roomPeer.reconnect();
      }
    });

    roomPeer.on("close", () => {
      if (session === sessionVersion && state.status === "connected") {
        settle("ended", "房间连接已关闭。");
      }
    });

    roomPeer.on("error", (error) => {
      if (session === sessionVersion) {
        settle("error", peerErrorMessage(error));
      }
    });
  }

  function joinRoom(roomId: string) {
    reset();
    const session = sessionVersion;
    const hostPeerId = createHostPeerId(roomId);
    const color = pickRandomColor();

    state.mode = "guest";
    state.status = "joining";
    state.roomId = roomId;

    const guestPeer = new Peer();
    peer = guestPeer;

    guestPeer.on("open", (id) => {
      if (session !== sessionVersion) {
        return;
      }

      state.selfId = id;
      const connection = guestPeer.connect(hostPeerId, { reliable: true });
      guestConnection = connection;

      joinTimeout = setTimeout(() => {
        if (session === sessionVersion && state.status === "joining") {
          settle("error", "连接房间超时，请确认发起人仍停留在房间页面。");
        }
      }, 12000);

      connection.on("open", () => {
        if (session !== sessionVersion) {
          return;
        }
        connection.send({ type: "hello", color } satisfies HelloMessage);
      });

      connection.on("data", (raw: unknown) => {
        if (session !== sessionVersion) {
          return;
        }

        const message = parseHostMessage(raw);
        if (!message) {
          return;
        }

        if (message.type === "snapshot") {
          if (joinTimeout) {
            clearTimeout(joinTimeout);
            joinTimeout = null;
          }
          state.roomId = message.roomId;
          state.members = message.members;
          state.trip = message.trip;
          state.status = "connected";
          return;
        }

        if (message.type === "members-updated") {
          if (state.status === "connected") {
            state.members = message.members;
            if (message.joinedId && message.joinedId !== state.selfId) {
              showNotice("有人新进入房间");
            }
          }
          return;
        }

        if (message.type === "trip-state") {
          if (
            state.status === "connected" &&
            message.trip.revision >= state.trip.revision
          ) {
            state.trip = message.trip;
          }
          return;
        }

        settle("ended", message.reason ?? "发起人已关闭房间。");
      });

      connection.on("close", () => {
        if (
          session === sessionVersion &&
          (state.status === "joining" || state.status === "connected")
        ) {
          settle("ended", "发起人已关闭房间，本次房间已结束。");
        }
      });

      connection.on("error", () => {
        if (session === sessionVersion) {
          settle("error", "与发起人的连接失败，请稍后重试。");
        }
      });
    });

    guestPeer.on("disconnected", () => {
      if (session === sessionVersion && !guestPeer.destroyed) {
        guestPeer.reconnect();
      }
    });

    guestPeer.on("close", () => {
      if (
        session === sessionVersion &&
        (state.status === "joining" || state.status === "connected")
      ) {
        settle("ended", "房间连接已关闭。");
      }
    });

    guestPeer.on("error", (error) => {
      if (session === sessionVersion) {
        settle("error", peerErrorMessage(error));
      }
    });
  }

  function updateTripScope(scope: TripScope) {
    applyHostTransition(
      transitionSetTripScope(state.trip, scope.mode, scope.provinceCodes),
    );
  }

  function drawCity() {
    applyHostTransition(transitionDrawCity(state.trip));
  }

  function drawCounty() {
    applyHostTransition(transitionDrawCounty(state.trip));
  }

  function undoCity() {
    applyHostTransition(transitionUndoCity(state.trip));
  }

  function undoCounty() {
    applyHostTransition(transitionUndoCounty(state.trip));
  }

  function finishTrip() {
    applyHostTransition(transitionFinishTrip(state.trip));
  }

  function leaveRoom() {
    if (state.mode === "host") {
      broadcast({ type: "room-ended", reason: "发起人已关闭房间。" });
    }
    reset();
  }

  function dismissNotice() {
    state.notice = "";
    if (noticeTimeout) {
      clearTimeout(noticeTimeout);
      noticeTimeout = null;
    }
  }

  onBeforeUnmount(() => {
    sessionVersion += 1;
    disposeTransport();
  });

  return {
    state,
    isBusy,
    isConnected,
    createRoom,
    joinRoom,
    leaveRoom,
    dismissNotice,
    updateTripScope,
    drawCity,
    drawCounty,
    undoCity,
    undoCounty,
    finishTrip,
  };
}
