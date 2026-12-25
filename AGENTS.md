# 开发提示 (AGENTS.md)

- 4 个赛马版本各自放进 `entries/v1` ~ `entries/v4`，互不干扰，技术栈不限。
- 所有光谱、光路、识别与波导结果按物理公式实算，不做假数据或偷看隐藏标签。
- 公开仓库注意脱敏，不提交学号、手机号等个人隐私信息。

## 本地验证命令（与 CI 保持一致）

提交前请在仓库根目录运行对应条目的验证命令（与 `.github/workflows/ci.yml` 中的四个并行任务一致）：

- `entries/v1`：`cd entries/v1 && npm ci && npm test && npm run build`
- `entries/v2`：`node --test entries/v2/physics.test.cjs`
- `entries/v3`：`python3 entries/v3/checks/check_stage2.py && python3 entries/v3/checks/check_stage2_http.py && node entries/v3/checks/check_web_state.mjs`（仅使用 Python 3 标准库与 Node 22，无需安装第三方包）
- `entries/v4`：`node entries/v4/tests/verify.cjs`
