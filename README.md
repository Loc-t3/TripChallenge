# TripChallenge

好友出游挑战 MVP。当前已实现临时房间创建、邀请链接加入、在线成员同步和随机颜色圆形头像；地图、随机目的地、卡片与音效将在后续迭代接入。

## 项目文档

- [第一阶段实现文档](docs/stage-1-implementation.md)

## 本地运行

```bash
npm install
npm run dev
```

打开终端输出的本地地址，例如 `http://localhost:4173/`。

## 验证

```bash
npm test
npm run build
```

## GitHub Pages

仓库已包含 `.github/workflows/deploy.yml`。推送到 `main` 分支后，工作流会自动执行：

1. 安装依赖。
2. 运行单元测试。
3. 构建生产静态文件。
4. 发布 `dist` 到 GitHub Pages。

首次发布前，需要在 GitHub 仓库中打开：

`Settings` → `Pages` → `Build and deployment` → `Source` 选择 `GitHub Actions`。

部署成功后的地址通常为：

```text
https://loc-t3.github.io/TripChallenge/
```

## 架构说明

- 前端：Vue 3 + TypeScript + Vite。
- 房间通信：PeerJS + WebRTC DataChannel。
- 发起人浏览器是房间的唯一状态来源，负责成员列表和后续抽签结果广播。
- 参与者只连接发起人，不互连，因此发起人关闭页面后房间自动结束。
- PeerJS 信令服务只负责建立连接，房间业务数据不经过业务后端。
- 当前依赖 PeerJS 公共信令服务；若部分网络无法直连，后续需要配置 TURN 或自建信令服务。
