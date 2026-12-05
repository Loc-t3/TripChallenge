# TripChallenge 第二阶段实现文档

- 阶段：第二阶段（地图选择、目的地抽取与结果卡片）
- 状态：已实现，待合并
- 更新时间：2026-12-05
- 功能分支：`codex/map-draw-flow`
- 需求文档：[stage-2-map-draw-requirements.md](./stage-2-map-draw-requirements.md)

## 1. 阶段目标

第二阶段在临时房间能力之上增加完整的随机目的地流程：

- 房主可以查看中国省级地图。
- 房主可以选择全国范围。
- 房主可以在多省模式中通过地图选择多个省份，并同步高亮。
- 房主可以随机抽取一个城市。
- 抽中北京、天津、上海、重庆时直接进入最终卡片。
- 城市结果会列出该城市下辖的正式县区。
- 房主可以结束流程并生成城市级结果，或继续抽取县区。
- 城市轮和县区轮各拥有一次回溯机会。
- 所有参与者实时看到房主的范围、城市、县区和最终卡片。
- 最终卡片可以导出为 PNG；导出失败时提示用户截图保存。

本轮不包含：

- 省份到城市 Polygon 的下钻地图。
- 抽签滚动动画或音效。
- 账号、历史记录、服务端持久化。
- 城市和县区的路线、景点或旅行推荐。

## 2. 用户流程

```mermaid
flowchart TD
    A[进入房间] --> B[选择全国或多省]
    B --> C[抽取城市]
    C -->|直辖市| E[生成城市级卡片]
    C --> D{城市结果}
    D -->|回溯城市| B
    D -->|结束| E[生成城市级卡片]
    D -->|继续抽县区| F[抽取县区]
    F --> G{县区结果}
    G -->|回溯县区| D
    G -->|结束| H[生成省/市/县卡片]
    E --> I[参与者同步与 PNG 下载]
    H --> I
```

### 2.1 范围规则

- 默认范围为全国。
- 全国模式使用所有具有完整城市/县区数据的城市作为候选池。
- 指定省份模式支持多选，切换模式时清空旧省份选择。
- 至少选择一个省份后才能抽城市。
- 城市候选池合并后完全等概率抽取，城市数量多的省份命中概率更高。

### 2.2 回溯规则

- 城市结果阶段：可以回溯一次，回到范围选择阶段，同时清空城市和县区结果。
- 县区结果阶段：可以回溯一次，回到城市结果阶段，只清空县区结果。
- 两级回溯独立计数，使用后永久禁用。
- 城市回溯后重新抽城市，不会恢复城市回溯次数。

## 3. 状态模型

核心状态定义位于 [`src/lib/tripDraw.ts`](../src/lib/tripDraw.ts)：

```ts
type TripSelectionMode = "nationwide" | "provinces";

type TripPhase = "selecting" | "city-result" | "county-result" | "final";

interface TripScope {
  mode: TripSelectionMode;
  provinceCodes: string[];
}

interface TripState {
  revision: number;
  phase: TripPhase;
  scope: TripScope;
  city?: CityOption;
  county?: CountyOption;
  cityUndoUsed: boolean;
  countyUndoUsed: boolean;
}
```

`city` 由城市编码、名称、所属省份和县区列表组成。`county` 是城市结果中选中的县区。

状态转换使用纯函数：

- `setTripScope`
- `drawCity`
- `drawCounty`
- `undoCity`
- `undoCounty`
- `finishTrip`
- `parseTripState`

房主浏览器调用这些函数，参与者只接收和渲染结果。

## 4. 数据与地图

### 4.1 本地数据

地图和行政区划数据全部打包在 [`src/data`](../src/data)，运行时不请求外部地图 API：

| 文件 | 用途 |
| --- | --- |
| `china-provinces.json` | 省级中国地图 GeoJSON |
| `pca-code.json` | 省/市/县编码与名称树 |
| `hk-mo-tw.json` | 港澳台补充行政区划数据 |

地图使用 ECharts 的省级 `map` series，选中的省份用绿色区域高亮。省份选择通过地图点击完成，高亮由当前选中的省份编码驱动。

### 4.2 数据来源

- 省级地图：阿里云 DataV 行政区划边界数据，下载后作为静态资源打包。
- 省/市/县数据：[`modood/Administrative-divisions-of-China`](https://github.com/modood/Administrative-divisions-of-China)，MIT License。
- 港澳台补充数据来自同一数据仓库。
- 区县数据中的高新技术开发区、管理区、工业园区、保税区、示范区等非正式功能区在归一化时过滤，保留正式区、县和县级市。

### 4.3 直辖市处理

北京、天津、上海、重庆的原始数据使用“市辖区/县”作为第二级节点。实现将其折叠成一个城市结果：

- 北京 → 北京市 → 16 个区
- 天津 → 天津市 → 16 个区
- 上海 → 上海市 → 16 个区
- 重庆 → 重庆市 → 区县列表

这样城市结果不会显示为“市辖区”这种非旅行目的地名称。

抽取阶段通过 `isMunicipalityCity` 识别四个直辖市。抽中后直接进入 `final` 状态并展示最终卡片，不进入县区列表和回溯流程。

## 5. PeerJS 同步

房间协议新增：

```ts
interface SnapshotMessage {
  type: "snapshot";
  roomId: string;
  members: Member[];
  trip: TripState;
}

interface TripStateMessage {
  type: "trip-state";
  trip: TripState;
}
```

规则：

- 房主是唯一状态修改者。
- 每次范围变化、抽取、回溯或结束都会递增 `revision`。
- 房主广播完整 `trip-state`，参与者只接受 revision 不旧于当前状态的消息。
- 新参与者加入时通过 `snapshot` 获得成员列表和完整抽取进度。
- 传输前使用 JSON 纯对象复制，避免 Vue reactive proxy 和 `undefined` 可选字段影响 PeerJS 序列化。
- 参与者所有地图和按钮控件只读。

## 6. 随机算法

城市和县区均使用浏览器加密随机数：

```ts
function cryptoRandomIndex(exclusiveMax: number): number {
  const range = 0x1_0000_0000;
  const limit = range - (range % exclusiveMax);
  const values = new Uint32Array(1);

  do {
    crypto.getRandomValues(values);
  } while (values[0] >= limit);

  return values[0] % exclusiveMax;
}
```

使用拒绝采样避免简单取模造成的轻微分布偏差。单元测试通过注入 `RandomIndex` 实现确定性结果。

## 7. 结果卡片

`TripResultCard.vue` 负责：

- 展示当前最深层级结果。
- 城市级结果展示“省 · 市”。
- 县区级结果展示“省 · 市 · 县区”。
- 使用 `html-to-image` 的 `toPng` 导出 2 倍像素图片。
- 下载文件名为 `trip-challenge-<目的地>.png`。
- 导出异常时显示“请长按卡片或使用系统截图保存”。

所有已连接参与者都可以导出当前卡片。

## 8. 主要文件

| 文件 | 职责 |
| --- | --- |
| [`src/lib/regions.ts`](../src/lib/regions.ts) | 行政区划归一化、省级列表、城市候选池 |
| [`src/lib/tripDraw.ts`](../src/lib/tripDraw.ts) | 抽取状态机、随机选择、回溯和消息校验 |
| [`src/composables/usePeerRoom.ts`](../src/composables/usePeerRoom.ts) | 房主状态广播、参与者同步、PeerJS 生命周期 |
| [`src/components/ChinaProvinceMap.vue`](../src/components/ChinaProvinceMap.vue) | ECharts 地图和省份选择 |
| [`src/components/TripPlanner.vue`](../src/components/TripPlanner.vue) | 抽取流程、县区列表和房主控制 |
| [`src/components/TripResultCard.vue`](../src/components/TripResultCard.vue) | 最终卡片和 PNG 导出 |

## 9. 测试与验收

自动化测试覆盖：

- 34 个省级区域及其可抽取数据。
- 全国城市池和多省城市池。
- 城市抽取和县区抽取。
- 城市级与县区级独立回溯。
- 最终状态和非法消息拒绝。
- 房间 ID、邀请链接和头像颜色。

手工验收已验证：

- 房主创建房间后地图正常渲染。
- 全国和指定省份模式切换正常。
- 地图选中编码与当前范围状态同步高亮。
- 城市结果和县区列表正确显示。
- 抽中北京、天津、上海、重庆时直接显示最终卡片。
- 回溯后进入正确阶段且机会只使用一次。
- 房主抽城市后参与者实时更新。
- 房主继续抽县区后参与者实时更新。
- 城市结果标题显示“省份 - 城市”，且不再显示县区数量摘要。
- 抽中城市后对应省份在地图中联动高亮。
- 在线成员行显示房主操作/实时观看身份。
- 地图画布完整位于容器内并与成员卡底边对齐。
- 在线成员超过 4 人时可展开并在卡片内部滚动。
- 邀请链接与文字介绍同行，宽度与在线成员卡一致。
- 卡片导出按钮可以执行且没有运行时错误。

## 10. 后续交互优化实现

- `drawCity` 使用 `isMunicipalityCity` 识别四个直辖市，抽中后直接返回 `final` 状态。
- 删除 `planner-role` 徽标，成员卡中的身份文案改为“姓名 - 房主操作/实时观看”。
- 城市结果顶部显示“省份 - 城市”，移除“下辖 X 个县区”摘要。
- `ChinaProvinceMap` 使用 `layoutCenter: [50%, 50%]` 和 `layoutSize: 96%`，并通过 `activeProvinceCode` 高亮抽中城市所在省份。
- 地图与成员卡使用统一的 520px 桌面工作区；邀请链接与文字介绍使用相同的两列网格宽度。
- 成员卡默认显示前 4 人，超过 4 人显示展开按钮；展开后启用成员列表内部滚动。

## 11. 已知限制

- 地图只展示省级边界，不展示城市级 Polygon。
- 公共 PeerJS 信令在部分网络下可能连接失败，仍需要 TURN 或自建 PeerServer 提升成功率。
- GitHub Pages 是静态托管，不提供业务后端或持久化房间。
- ECharts、地图和行政区划数据使房间页异步 chunk 较大；当前已与首页主包拆分，但仍可继续优化地图数据压缩。
- 当前没有抽签音效和逐帧动画。
- 房主浏览器仍是信任中心，无法防止房主篡改抽取结果。
