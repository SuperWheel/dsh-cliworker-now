# 豆包 CLI 官方图标

2026-11-24 从本机官方豆包 App 2.32.6（`com.bot.pc.doubao`）提取图标。`/Applications/Doubao.app/Contents/Info.plist` 的 `CFBundleIconFile` 指向 `Contents/Resources/app.icns`。品牌权利归原权利方。

## 文件与处理

- `iconutil` 从 ICNS 解出 1024 × 1024 的 PNG，`sips` 等比缩到 256 × 256。保留原图的圆角底板、色彩与透明边缘。
- [doubao.png](doubao.png) 与插件运行资源 `src/client/assets/doubao.png` 字节一致。尺寸、透明度和 SHA-256 见 [manifest.json](manifest.json)。
- 主体的 alpha ≥ 128 包围盒约占图标槽的 80%。运行时使用 `scale: 1`，明暗主题共用彩色图。

## 实际验证

- 四角 alpha 均为 0，alpha 范围为 0–255。
- [preview.html](preview.html) 和 [preview.png](preview.png) 用 20、22、24、32、40px 图标槽对照豆包、CodeBuddy Code 和 Qoder。已目视检查 Pillow 合成的明暗预览，各尺寸的头像可辨，边缘无裁切。浅色背景下头像和蓝色圆形仍清晰，深色背景下可见原图的白色圆角底板。
- Desktop 中的设置列表、Worker 卡片和选择器待目视验收。
