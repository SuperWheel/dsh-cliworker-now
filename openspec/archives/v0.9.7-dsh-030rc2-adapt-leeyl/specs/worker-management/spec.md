# Spec Delta

## ADDED Requirements

### Requirement: 主对话工作目录提示不被 Worker 面板遮挡

右侧停靠 CLI Worker 面板时，主对话标题栏「环境」浮层中工作区行的工作目录提示 SHALL 完整显示在 Worker 面板之上。兼容调整 MUST 只在提示与可见 Worker 停靠区域实际相交时生效，保留宿主的 sticky 定位、滚动容器、React 节点与内联样式；不处理 Worker 面板以外的原生右栏。

#### Scenario: 提示伸入 Worker 面板

- **WHEN** 右侧 CLI Worker 停靠打开，用户在主对话「环境」浮层中悬停工作区行，提示向右伸入 Worker 面板
- **THEN** 提示完整可见，不被 Worker 面板或停靠分隔条遮挡

#### Scenario: 不再相交时还原

- **WHEN** 提示消失、浮层关闭、右栏收起、右栏切到非 Worker 页面，或提示改向左侧显示
- **THEN** 插件移除临时层级标记，宿主原生层级恢复

#### Scenario: 停用插件清理

- **WHEN** 插件被停用或客户端销毁
- **THEN** 插件注入的样式与全部临时属性被移除，宿主「后台任务」菜单的既有兼容处理不受影响
