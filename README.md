# dsh-plugin-export-session

DSH host-only 插件：注册 `/export-session` 命令，把当前 session 的持久化事件流导出为「Agent Trajectory 数据供应商验收标准」要求的 JSONL 轨迹记录；遇到 compaction 时自动把上下文切割成多条独立轨迹。

- 包名：`@huanlin/dsh-plugin-export-session`
- 形态：host-only bundle（无 client 半边），自包含 ESM 产物，运行时零外部解析

## 功能

`/export-session [outDir]` 读取当前 session 的已提交事件流（先冲刷活 session 保证读到最新前缀），按 compaction 边界切割、投影为合同格式，写出两个文件：

- `export-<sessionId>.jsonl` — 每条轨迹一行合法 JSON（UTF-8）
- `export-<sessionId>.summary.json` — 全部验收指标统计

### compact 切割规则

- 切割点 = `compaction/summary`（或 `compaction/prune`）之后**紧邻**的 replacement `user/message`（`surfaceOp.op === 'replace'`）；N 次 compact → N+1 条轨迹
- 第 1 段用**原始事件流**投影（被摘要 shadow 的旧 tool call/result 在其所属段内以原始内容出现）
- 第 k≥2 段以「生效 system 提示词快照 + compact 摘要（replacement user message）」开头，首条消息 role ∈ {system, user}
- `session_id`：第 1 段用原 id，第 k 段用 `<id>-p<k>`；`metadata.source_session_id` 记原 id
- fork 继承前缀（`session/end-seed`）不切割

### 合同条款映射

| 合同条款 | 插件行为 |
|---|---|
| 十五 格式 | JSONL、UTF-8、`JSON.stringify` 保证每行合法 JSON |
| 十 字段表 | 每行含 `session_id` / `messages` / `model` / `tools` / `metadata`（provider、models 全集、created_at、分段信息、usage 汇总） |
| 消息格式示例 | OpenAI 风格：assistant 带 `tool_calls: [{id,type,function:{name,arguments}}]`；tool 返回 `{role:'tool', tool_call_id, content}` |
| Tool definitions 前置 | `tools` = 轨迹内所有 `request/header` 工具定义按 name 去重合并（后见覆盖） |
| System Prompt 必需 | 轨迹开头导出生效 system 文本为 `{role:'system', content}` |
| 十四.3 base64 剔除 | image/file block 投影为 `[image: <name>]` / `[file: <name>]` 占位文本，永不内联 base64 |
| thinking/reasoning | assistant 的 reasoning blocks 汇总到消息 `reasoning` 字段 |
| 一/七/八 验收指标 | summary.json 含有效轮次、工具配对率（去尾轮）、机器轮占比、白名单符合性等 |
| 二 模型白名单 | 统计中对照 `allowedModels`（包含匹配）报告符合性，仅提示不阻断 |
| 十六 诚信红线 | 逐字投影，不改写不过滤，工具失败照实导出（`isError: true`） |

## 运行

```powershell
# 安装到 profile（本地开发热更新）
dsh plugin --profile web add "link:D:/Projects/deepseek-harness/dsh-plugin-export-session"
```

安装后由人类重启 `dsh web` 并硬刷新（Ctrl+Shift+R），在 WebUI 命令框输入：

```
/export-session              # 导出到 session 工作目录
/export-session D:/out/dir   # 指定输出目录
```

输出目录优先级：命令参数 → `outputDir` 配置 → session `header.cwd`。

### 配置（cordis.patch.yml）

| 字段 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `includeInjected` | boolean | `false` | 是否保留 harness 注入的 user 消息（AGENTS.md、skill 内容、file-change notice 等）；默认只导出真人输入 |
| `outputDir` | string | `''` | 导出目录覆盖（命令参数优先） |
| `allowedModels` | string[] | 合同白名单 | 统计提示用，包含匹配 |

## 开发

```
src/
  index.ts        # name/inject/Config/apply：注册 /export-session 命令 + 编排
  types.ts        # 合同输出类型（TrajectoryRecord / ExportSummary / 配置）
  read-session.ts # flush + persistence.open/read/close 封装
  split.ts        # compaction 切割分段（纯函数）
  project.ts      # 事件段 → 合同 messages 投影（纯函数，核心）
  stats.ts        # 验收指标统计（纯函数）
  write.ts        # jsonl + summary.json 写文件
tests/
  split.spec.ts / project.spec.ts / stats.spec.ts / registration.spec.ts / fixtures.ts
```

- 纯函数（split/project/stats）不依赖任何运行时服务；`@deepseek-ai/*` 全部 type-only import（编译期擦除），唯一 value 依赖 schemastery 由 tsdown 内联，bundle 运行时零外部解析
- 类型解析：本地开发在 `node_modules/@deepseek-ai/` 下建 junction 指向 DSH checkout 的对应包（同 `dsh-plugin-merge-tool-calls` 模式）；预构建 `lib/` 入库，无 `prepare` 脚本，`github:` 安装开箱即用

## 检查

```powershell
pnpm typecheck   # tsc --noEmit
pnpm test        # vitest run（36 个用例：切割/投影/统计/注册编排）
pnpm run build   # tsdown 产 lib/index.js + tsc 产 lib/types
```

## 已知局限（YAGNI 边界）

- 不打 tar.gz（单 session 粒度；批量打包是数据集层操作，成功文本附 tar 命令提示）
- 不做跨 session 去重 / 子序列去重（合同十一/十三，数据集层操作）
- 不递归导出 subagent 后代 session（官方 `/export` 已覆盖原样导出）
- 多 system 节点 series 场景下，段开头快照取最后一条 system/message 文本（in-history 多节点拼接为近似场景）
- 中途移除的工具仍留在合并后的 `tools` 定义集里（后见覆盖语义，验收要求的是超集方向）
