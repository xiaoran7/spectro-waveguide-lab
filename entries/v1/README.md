# Entry v1 — Tanner 赛马版

- 负责人：Tanner
- 技术栈：Vite 6 + React 19 + TypeScript + HTML5 Canvas + Vitest（支持一键打包单文件离线 HTML）
- 特色亮点：
  1. 完整覆盖课题四全部量化指标（双缝干涉、多缝光栅与有限缝数相干叠加、7 类 NIST 溯源与近似光谱、4 组双谱线分辨实验、无标签泄露未知光源盲测识别 + 拒识、8 组理论解析对照表、4 套工程优化对比与原始 CSV 导出）。
  2. 深度集成 **AR 智能眼镜衍射光波导（SRG）拓展实验室**：实时全内反射（TIR）锯齿光路追踪、RGB 视场角（FOV）导通窗口计算、宽带 vs 窄带彩虹效应模拟及单层/三层分色波导对比。
- 运行方式：
  ```bash
  cd entries/v1
  npm install
  npm run dev          # 本地开发预览
  npm test             # 运行物理方程与盲测准确率单测
  npm run build:singlefile  # 生成独立离线单文件 dist-singlefile/index.html
  ```
