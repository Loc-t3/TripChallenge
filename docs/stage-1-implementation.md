# TripChallenge 第一阶段实现文档

- 阶段：第一阶段（临时房间与在线成员）
- 状态：已完成
- 更新时间：2026-12-05
- 相关代码：`src/lib/room.ts`、`src/composables/usePeerRoom.ts`、`src/App.vue`

## 1. 阶段目标

第一阶段只解决“朋友能否进入同一个临时房间，并实时看到彼此”的问题：

- 发起人可以创建房间。
- 发起人可以获得一个邀请链接。
- 参与者可以通过邀请链接或房间号加入。
- 房主可以实时看到在线成员。
- 参与者可以实时看到成员列表变化。
- 有人新进入时显示“有人新进入房间”。
- 每位成员使用默认圆形头像，并随机分配一种区分颜色。
- 房主关闭页面后，房间自然结束，不依赖数据库或业务后端。

第一阶段暂不包含：

- 中国地图和省市县选择。
- 随机目的地抽取。
- 最终结果卡片。
- 卡片动效和音效。
- 账号体系、历史记录和持久化房间。

## 2. 技术栈与运行边界

| 层 | 技术 | 职责 |
| --- | --- | --- |
| UI | Vue 3 + TypeScript | 页面状态、按钮、加入弹窗、成员列表 |
| 构建 | Vite | 开发服务器、生产构建 |
| 房间通信 | PeerJS + WebRTC DataChannel | 房主与参与者之间的实时消息 |
| 连接协商 | PeerJS Cloud / PeerServer | 交换 SDP、ICE，帮助双方建立连接 |
| 静态托管 | GitHub Pages | 提供构建后的 HTML、JS、CSS |
| CI/CD | GitHub Actions | 安装依赖、测试、构建、上传 `dist` 并部署 |

需要区分三种服务器：

1. GitHub Pages：只提供静态文件，不执行 Node.js 业务代码。
2. PeerJS 信令服务：只负责帮助浏览器发现对方和建立连接。
3. 房间业务状态：不存在中央业务服务器，由房主浏览器内存维护。

```mermaid
flowchart LR
    GH[GitHub Pages\n静态 HTML / JS / CSS] --> HOST[发起人浏览器]
    GH --> GUEST[参与者浏览器]
    SIGNAL[PeerJS 信令服务] -. SDP / ICE .- HOST
    SIGNAL -. SDP / ICE .- GUEST
    HOST <== WebRTC DataChannel ==> GUEST
```

连接建立后，成员列表、加入提示和后续抽签结果都通过 DataChannel 传输，不经过业务后端。

## 3. 房间角色与状态

### 3.1 角色

| 角色 | 说明 |
| --- | --- |
| `host` | 发起人，浏览器内存中的房间唯一状态源 |
| `guest` | 参与者，只连接房主，不与其他参与者建立应用层连接 |

房主浏览器维护所有连接：

```ts
const guestConnections = new Map<string, DataConnection>();
```

### 3.2 房间状态

```ts
type RoomStatus =
  | "idle"
  | "creating"
  | "joining"
  | "connected"
  | "ended"
  | "error";
```

```mermaid
stateDiagram-v2
    [*] --> idle
    idle --> creating: 创建房间
    idle --> joining: 加入房间
    creating --> connected: Peer 注册成功
    joining --> connected: 收到 snapshot
    connected --> ended: 房主关闭或连接断开
    creating --> error: PeerJS 异常
    joining --> error: 超时或房主不存在
    ended --> idle: 返回首页
    error --> idle: 返回首页
```

`RoomState` 同时保存当前模式、房间号、自己的 Peer ID、成员列表和提示信息：

```ts
interface RoomState {
  status: RoomStatus;
  mode: "host" | "guest" | null;
  roomId: string;
  selfId: string;
  members: Member[];
  errorMessage: string;
  notice: string;
}
```

## 4. 房间标识与邀请链接

房间号不使用 IP 地址，而是使用浏览器加密随机数生成 128 位随机值，并转换为 32 位十六进制字符串。

```ts
export function randomHex(bytes: number): string {
  const values = crypto.getRandomValues(new Uint8Array(bytes));
  return Array.from(values, (value) =>
    value.toString(16).padStart(2, "0"),
  ).join("");
}

export function createRoomId(): string {
  return randomHex(16);
}
```

房主 Peer ID 由房间号派生：

```ts
export function createHostPeerId(roomId: string): string {
  return `tripchallenge${roomId}`;
}
```

邀请链接使用 URL hash：

```ts
export function buildInviteUrl(roomId: string, currentUrl: string): string {
  const url = new URL(currentUrl);
  url.hash = `/join/${roomId}`;
  return url.href;
}
```

例如：

```text
https://loc-t3.github.io/TripChallenge/#/join/<roomId>
```

使用 hash 的原因：

- GitHub Pages 不需要服务器回退路由。
- 邀请参数不会发送到静态文件服务器。
- 刷新页面时仍可以由前端读取房间号。

房间号本质上是一个临时的“持有即可尝试加入”的凭证，不是账号身份，也不是安全认证。

## 5. 房主创建房间

### 5.1 创建流程

1. 生成 32 位十六进制 `roomId`。
2. 派生房主 `hostPeerId`。
3. 创建房主自己的成员记录和随机头像颜色。
4. 使用 `new Peer(hostPeerId)` 注册到 PeerJS 信令服务。
5. Peer 成功打开后，将状态切换为 `connected`。
6. 监听新的 DataConnection。

关键代码：

```ts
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

roomPeer.on("open", (id) => {
  state.selfId = id;
  state.status = "connected";
});

roomPeer.on("connection", (connection) => {
  attachHostConnection(connection, session);
});
```

### 5.2 房主状态源

房间内只有一个地方可以修改成员列表，即房主浏览器。参与者只能发送自己的加入信息，不能直接修改其他人的状态。

这样可以避免多个浏览器同时写入造成冲突，也不需要引入 CRDT、数据库事务或服务端锁。

## 6. 参与者加入房间

参与者打开邀请链接后，页面从 URL hash 中解析房间号，然后：

1. 创建普通 Peer：`new Peer()`。
2. 通过房主 Peer ID 连接房主。
3. 使用可靠有序数据通道。
4. 连接成功后发送 `hello`。
5. 收到房主的 `snapshot` 后进入 `connected`。

```ts
const guestPeer = new Peer();

guestPeer.on("open", (id) => {
  state.selfId = id;

  const connection = guestPeer.connect(hostPeerId, {
    reliable: true,
  });

  connection.on("open", () => {
    connection.send({
      type: "hello",
      color,
    });
  });
});
```

参与者如果没有在 12 秒内收到快照，会结束等待并显示超时提示：

```ts
joinTimeout = setTimeout(() => {
  if (session === sessionVersion && state.status === "joining") {
    settle("error", "连接房间超时，请确认发起人仍停留在房间页面。");
  }
}, 12000);
```

## 7. 加入时序

```mermaid
sequenceDiagram
    participant H as 房主浏览器
    participant S as PeerJS 信令
    participant G as 参与者浏览器

    H->>S: 注册 hostPeerId
    G->>S: 注册临时 Peer ID
    G->>S: 请求连接 hostPeerId
    S-->>H: 交换连接协商信息
    S-->>G: 交换连接协商信息
    H<==>G: 建立 WebRTC DataChannel
    G->>H: hello { color }
    H->>H: 添加成员并更新成员列表
    H->>G: snapshot { roomId, members }
    H->>G: members-updated { members, joinedId }
    G->>G: 更新成员列表并切换为 connected
```

## 8. 消息协议

当前业务消息是普通的 JavaScript 对象，通过 DataConnection 发送。接收方会做基础运行时校验，不直接信任网络消息。

| 消息 | 方向 | 作用 |
| --- | --- | --- |
| `hello` | 参与者 → 房主 | 携带参与者头像颜色，表示请求加入 |
| `snapshot` | 房主 → 新参与者 | 加入时的完整房间成员快照 |
| `members-updated` | 房主 → 所有参与者 | 成员增加或离开后的最新成员列表 |
| `room-ended` | 房主 → 所有参与者 | 房主主动结束时通知房间关闭 |

核心类型：

```ts
interface HelloMessage {
  type: "hello";
  color: string;
}

interface SnapshotMessage {
  type: "snapshot";
  roomId: string;
  members: Member[];
}

interface MembersUpdatedMessage {
  type: "members-updated";
  members: Member[];
  joinedId?: string;
}

interface RoomEndedMessage {
  type: "room-ended";
  reason?: string;
}
```

消息解析示意：

```ts
function parseHostMessage(raw: unknown): HostMessage | null {
  if (!isRecord(raw)) return null;

  if (raw.type === "snapshot" && typeof raw.roomId === "string") {
    const members = parseMembers(raw.members);
    if (members) {
      return { type: "snapshot", roomId: raw.roomId, members };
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

  return null;
}
```

## 9. 成员同步与进入提示

房主收到 `hello` 后，以 `connection.peer` 作为成员 ID，创建成员记录：

```ts
const member: Member = {
  id: connection.peer,
  role: "guest",
  label: guestLabel(),
  color: message.color,
};

state.members = [...state.members, member];
```

随后执行三步：

1. 给新参与者发送完整快照。
2. 给所有参与者广播最新成员列表。
3. 在房主页面显示“有人新进入房间”。

```ts
send(connection, {
  type: "snapshot",
  roomId: state.roomId,
  members: state.members,
});

broadcast({
  type: "members-updated",
  members: state.members,
  joinedId: member.id,
});

showNotice("有人新进入房间");
```

参与者收到成员更新时，如果 `joinedId` 不是自己，也显示同样的提示：

```ts
if (message.type === "members-updated") {
  state.members = message.members;

  if (message.joinedId && message.joinedId !== state.selfId) {
    showNotice("有人新进入房间");
  }
}
```

`joinedId` 的作用是避免新进入者自己重复收到“有人新进入房间”的提示。

## 10. 随机颜色圆形头像

参与者加入时随机选择一种颜色：

```ts
export function pickRandomColor(): string {
  const index =
    crypto.getRandomValues(new Uint32Array(1))[0] % MEMBER_COLORS.length;
  return MEMBER_COLORS[index];
}
```

房主收到颜色后会校验是否属于共享色板，非法值会重新分配：

```ts
export function normalizeMemberColor(value: unknown): string {
  return typeof value === "string" &&
    MEMBER_COLORS.includes(value as (typeof MEMBER_COLORS)[number])
    ? value
    : pickRandomColor();
}
```

前端渲染时，成员头像使用该颜色：

```html
<span
  class="member-avatar"
  :style="{ backgroundColor: member.color }"
  aria-hidden="true"
></span>
```

当前头像只用于视觉区分，不代表用户身份或权限。

## 11. 成员离开与房间结束

### 11.1 参与者离开

房主监听 DataConnection 的 `close` 事件，删除对应成员并广播最新列表：

```ts
connection.on("close", () => {
  guestConnections.delete(connection.peer);

  state.members = state.members.filter(
    (member) => member.id !== connection.peer,
  );

  broadcast({
    type: "members-updated",
    members: state.members,
  });
});
```

### 11.2 房主主动离开

房主返回首页时，先广播 `room-ended`，再清理连接和本地状态：

```ts
function leaveRoom() {
  if (state.mode === "host") {
    broadcast({
      type: "room-ended",
      reason: "发起人已关闭房间。",
    });
  }

  reset();
}
```

### 11.3 直接关闭页面

如果房主直接关闭浏览器，无法保证 `beforeunload` 消息送达，但浏览器会断开 DataChannel。参与者通过连接关闭事件结束房间：

```ts
connection.on("close", () => {
  if (
    session === sessionVersion &&
    (state.status === "joining" || state.status === "connected")
  ) {
    settle("ended", "发起人已关闭房间，本次房间已结束。");
  }
});
```

## 12. 异常处理与资源清理

实现中使用 `sessionVersion` 防止旧连接或延迟回调修改新房间状态：

- 重置房间时递增版本号。
- 异常结束时递增版本号。
- 所有异步回调先比较捕获的 session 和当前版本。

清理逻辑：

```ts
function disposeTransport() {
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
```

另外处理了：

- PeerJS `disconnected` 时尝试 `reconnect()`。
- `peer-unavailable` 时提示房间不存在或已关闭。
- 浏览器不支持 WebRTC 时提示更换浏览器。
- 加入超时后停止等待。
- 组件卸载时关闭连接并销毁 Peer。

## 13. 文件职责

| 文件 | 职责 |
| --- | --- |
| [`src/lib/room.ts`](../src/lib/room.ts) | 房间号、邀请链接、Peer ID、成员类型、色板 |
| [`src/composables/usePeerRoom.ts`](../src/composables/usePeerRoom.ts) | PeerJS 生命周期、消息协议、成员同步、错误处理 |
| [`src/App.vue`](../src/App.vue) | 创建/加入按钮、加入弹窗、邀请复制、成员列表、提示 |
| [`src/style.css`](../src/style.css) | 页面布局、头像、弹窗和状态反馈样式 |
| [`.github/workflows/deploy.yml`](../.github/workflows/deploy.yml) | 测试、构建和 GitHub Pages 部署 |
| [`vite.config.ts`](../vite.config.ts) | Vue 插件与相对静态资源路径 |

## 14. 构建与部署

### 14.1 本地开发

```bash
npm run dev
```

Vite 开发服务器直接读取 `src/`，按需编译 Vue 和 TypeScript，不使用 `dist`。

### 14.2 生产构建

```bash
npm test
npm run build
```

构建后生成 `dist/`，其中包含静态 HTML、带哈希的 JS 和 CSS。

### 14.3 GitHub Actions

工作流执行：

1. `actions/checkout` 获取源码。
2. `actions/setup-node` 安装 Node.js 22。
3. `npm ci` 根据 `package-lock.json` 安装依赖。
4. `npm test` 运行单元测试。
5. `npm run build` 生成 `dist`。
6. `actions/upload-pages-artifact` 上传唯一的 Pages artifact。
7. `actions/deploy-pages` 发布到 GitHub Pages。

```yaml
- run: npm ci
- run: npm test
- run: npm run build
- uses: actions/upload-pages-artifact@v3
  with:
    name: github-pages-${{ github.run_id }}-${{ github.run_attempt }}
    path: dist
- uses: actions/deploy-pages@v4
  with:
    artifact_name: github-pages-${{ github.run_id }}-${{ github.run_attempt }}
```

`node_modules` 不提交、不上传；构建环境会在 Actions runner 中临时安装。

GitHub 仓库的 Pages 发布源必须设置为 **GitHub Actions**。如果仍使用 **Deploy from a branch**，Pages 会直接发布仓库根目录源码，浏览器可能请求 `/src/main.ts` 并返回 404。

## 15. 测试与验收

### 15.1 自动化检查

当前单元测试覆盖：

- 128 位房间号格式。
- 原始房间号和完整邀请链接解析。
- 房主 Peer ID 派生。
- 邀请链接 hash 生成。
- 头像颜色白名单与随机颜色。

执行：

```bash
npm test
npm run build
```

### 15.2 手工验收清单

- [ ] 房主点击“创建房间”后生成邀请链接。
- [ ] 参与者打开邀请链接后可以加入。
- [ ] 房主与参与者的成员列表都显示两人。
- [ ] 第二位参与者进入时，房主和其他参与者看到“有人新进入房间”。
- [ ] 每位成员显示不同随机颜色的圆形头像。
- [ ] 参与者关闭页面后，房主成员列表更新。
- [ ] 房主关闭页面后，参与者显示房间结束。
- [ ] 无效房间号显示错误，不会停留在加载状态。
- [ ] 手机窄屏下按钮、成员列表和弹窗不溢出。

## 16. 已知限制

- 房主页面必须保持打开，关闭或刷新后旧房间失效。
- 手机切后台、锁屏或网络切换可能导致连接中断。
- 在线成员指当前 DataConnection，不是账号登录状态。
- 没有身份认证，拿到邀请链接的人都可以尝试加入。
- 依赖 PeerJS 公共信令服务，没有 SLA。
- 没有配置 TURN，部分校园网、公司网络或运营商网络可能无法直连。
- 当前没有持久化房间、历史记录或服务端清理任务。
- 房主浏览器是信任中心，不能防止房主篡改后续抽签结果。

## 17. 下一阶段建议

1. 引入省、市、县行政区划树和选择范围模型。
2. 房主统一计算随机目的地。
3. 增加新的广播消息：

```ts
broadcast({
  type: "draw-result",
  revision: ++state.revision,
  drawId: crypto.randomUUID(),
  result: {
    province,
    city,
    county,
  },
  revealInMs: 2000,
});
```

4. 所有客户端收到同一个结果后再执行卡片动画和音效。
5. 音效需要由用户首次点击解锁浏览器音频权限。
6. 最终目的地卡片使用浏览器 Canvas 或 HTML 转图片库导出。
7. 视网络覆盖情况增加 TURN 或自建 PeerServer。
