# `starter/`（可选 Vite + React + TS 参考模板）

本目录是预配好的参考骨架，包含基础光栅/波导物理函数（`src/physics/grating.ts`）、共享数据结构（`src/physics/types.ts`）、Vitest 解析解单测和 `vite-plugin-singlefile` 离线单文件打包配置。

- 想用 React + TS 的同学，直接把本目录内容复制到自己的 `entries/vX/` 即可开干；
- 想用纯 HTML 或 Python 的同学完全可以忽略本目录。

```bash
npm install
npm run dev
npm test
npm run build:singlefile
```
