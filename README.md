# Gradient Studio · 通用渐变工作台

用浏览器打开 [gradient-studio.html](./gradient-studio.html) 就能离线编辑渐变。页面没有运行时依赖，也无需启动本地服务。

## 试一次从调色到交付

打开后可以直接编辑「暮光海岸」的四个图层。左下角可切换六套渐变背景。「方案库」还收录了原有的十二个组件预设和空白画板。「使用指南」可随时打开。

1. 点「导入」后选择示例，或者粘贴下面这段 CSS，按「应用渐变」。
2. 将第三个粉色色标从 42% 拖到 68%。按住 Shift 拖动可吸附到 5% 的整数倍。选中色标后还可用左右方向键微调，按住 Shift 每次移动 5%。
3. 点「复制 CSS」，确认输出里有 `#fa4285 68%`。也可在「导出」里检查、复制或下载 CSS、HTML、Agent 交接说明、框架片段和 JSON。需要保留图层名称、选中项及画布配置时，使用 JSON。

```css
background-image: linear-gradient(115deg, #182cff 0%, #974bff 19%, #fa4285 42%, #ff6b33 82%, #ffd992 100%);
```

| 操作 | 按键 |
| --- | --- |
| 专注预览，返回编辑器 | `F` 进入，`Esc` 返回 |
| 显示几何手柄，打开分屏对比 | `G`，`C` |
| 适应可用空间，恢复原尺寸 | `0`，`1` |
| 撤销，重做 | `Ctrl / ⌘ + Z`，`Ctrl / ⌘ + Shift + Z` |
| 保存方案，查看全部快捷键 | `Ctrl / ⌘ + S`，`?` |

在 720 像素及以下的视口中，画布和色带位于上方，下方可在「图层」「画布」「颜色」「参数」「代码」间切换。点选色带上的色标即可调色，角度、圆心、半径及全部色标在「参数」里。

## 本地方案与备份

点「保存」把方案写入当前浏览器的 `ugcs_saved_schemes_v1`。新版沿用这个键。直接双击 HTML 时，浏览器可能按文件路径或用户资料隔离本地存储。换电脑、浏览器、文件位置或清理存储前，可在「方案库」中使用「备份导出」，再用「导入方案集」恢复。

## 测试

`npm test` 会运行核心引擎的 Node 测试。若能解析 `playwright-core` 并找到 Chromium 可执行文件，也会运行 [离线工作台测试](./tests/gradient-studio.browser.test.mjs)。缺少浏览器环境时，该组会标为跳过。

如需复用已有安装，可以通过环境变量指定模块目录与可执行文件。以下两个路径请替换为本机路径。

```sh
GRADIENT_STUDIO_PLAYWRIGHT=/path/to/node_modules/playwright-core \
GRADIENT_STUDIO_CHROMIUM=/path/to/chromium \
npm test
```

浏览器测试在隔离的无头 Chromium 中打开单文件，禁用网络，拦截复制请求以比较文本。测试不会写系统剪贴板。触摸操作由浏览器模拟，实机和其他浏览器需单独验收。

## 仓库与下游移植

- [gradient-studio.html](./gradient-studio.html) 包含工作台界面、内联解析编译逻辑和预设，可独立分发。
- [src/core/gradientEngine.js](./src/core/gradientEngine.js) 是独立维护的渐变引擎，供下游工程移植。工作台界面改动不会自动写入这个模块。
- [scripts/sync-port-manifest.mjs](./scripts/sync-port-manifest.mjs) 用于生成下游移植的 SHA-256 来源校验清单。运行 `npm run manifest`，将引擎和工作台的校验值与移植记录一起保存。下游可在自己的项目里维护预设和主题变量。
