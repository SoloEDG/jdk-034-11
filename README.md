# CRUX 攀岩路线挑战

需要 Node.js 22.12 或更新版本。

```sh
npm ci
npm run dev
```

访问终端显示的地址。

```sh
npm run typecheck
npm run build
docker compose up --build
```

Docker 地址为 http://127.0.0.1:8034 。

## 动作复原工具

点击顶部「动作复原工具」进入。内置一份雪松脊线的教练手记：多个离散时间点的四肢/体力区间、两条只确认“是手换点”的模糊动作。

复原引擎位于 `src/features/reconstruction/`：

- `solveReconstruction` 用 BFS + 反向 good-state 剪枝枚举所有满足观测的最少动作解；相同姿态但不同历史不会合并。
- `buildAmbiguityReport` 只把不同候选中确实出现不同 hold 的接触标为歧义，并计算共享前/后缀。
- `recommendActionQuery` 按 `总候选数 - 最大结果分支` 最大化最坏情况下可排除的解数。
- `findConflictCore` 用逐条删除得到足以无解的极小观测核心。
- `diagnoseContactOrders` 逐步验算相同终点姿势背后的不同换脚次序，展示被支撑/触及/体力规则排除的历史；不会在线性时间点之间插值。
- 确认候选后可在岩壁和控制台中逐步试爬；完成的挑战记录会保存「原观测 / 补录目击 / 推断步骤」来源标记。
