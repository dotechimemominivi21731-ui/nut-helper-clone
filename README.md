# PlantHelper — “坚果助手”同款架构的干净重写（clean-room）

本项目按原软件的**架构原理**重新实现，全部代码自己写，不复制原
APK 的代码、资源、品牌、域名、密钥或模块内容。原软件包名、品牌名、
服务器地址一律不用。

## 架构（原软件原理 → 本项目映射）

```
原软件                          本项目
─────────────────────────────   ─────────────────────────────────
手机壳 (Kotlin + Compose)        Android 客户端（后续里程碑；本仓库先做后端）
  悬浮窗 + 前台保活服务           同样用前台 Service + 悬浮窗实现
51 个功能模块打进加密 modules.pkg  modules/ 目录：每个模块一个文件夹，
  运行时解密加载，加载前验 SHA256   打包成 zip，SHA-256 + ECDSA P-256
                                签名，客户端验签通过才加载
云端下发 Python 脚本 (Chaquopy)   /api/cloud-run（目前仅排队占位，
                                不执行任意代码）
更新服务器 download.* /updates/   Deno Deploy + Supabase Storage
  + ECDSA 公钥验签                 backend/signing/（自生成密钥对）
网关 pvz.*：许可证、渠道登录、      Deno Deploy API：
  云端运行                         /api/license/*, /api/modules/*,
                                /api/cloud-run
```

```
                         ┌──────────────────┐
  Android 客户端          │  Deno Deploy     │
  （壳 + 悬浮窗） ───────▶│  backend/main.ts │
                         │  /api/health     │
                         │  /api/license/*  │
                         │  /api/modules/*  │
                         │  /api/cloud-run  │
                         └──────┬───────────┘
                                │ service-role key
                                ▼
                         ┌──────────────────┐
                         │  Supabase        │
                         │  licenses/devices│
                         │  modules 表       │
                         │  Storage: modules│
                         │  （模块 zip 包）   │
                         └──────────────────┘
```

## 功能目录（modules/manifest）

`feature-names.txt` 是从原 APK 壳内可读中文字符串中提取的 2160 条
功能名（仅字符串清单，不含代码）。`scripts/build_catalog.py` 按
关键词统计把它分成 **20 个大类模块占位**，生成：

- `modules/manifest.json` — 目录 JSON
- `modules/catalog.ts` — 后端 import 的同款目录（无 Supabase 时
  `GET /api/modules/manifest` 直接返回它）
- `supabase/seed_modules.sql` — 写入 `public.modules` 的 INSERT

| 模块 | 风险 | 说明 |
|---|---|---|
| 一键日常 | 中 | 批量领取 |
| 刷币/刷分 | **高** | 货币/分数数值 |
| 存档工具 | 中 | 存档查询与管理 |
| 世界存档 | 中 | 世界进度提前领取 |
| 兑换码 | 中 | 批量领取 |
| 每月签到 | 中 | 批量签到 |
| 秘宝/限时宝物抽奖 | 中 | 抽奖 |
| 潘妮追击 | 中 | 模式奖励 |
| 双人对战 | **高** | 双人排位/转盘/升阶 |
| 家族词条 | 中 | 词条数值 |
| 植物升阶与转基因 | 中 | 升阶数值 |
| 挂件合成售卖 | 中 | 清单中仅有“挂件”相关词，合成售卖逻辑待核实 |
| 藏品 | **高** | 一键刷完藏品 |
| 无尽商店 | 中 | 商店刷新与任务 |
| 僵博 | 中 | 挑战保底与能量 |
| 戴夫宝藏 | 中 | 宝藏领取 |
| 回忆之旅 | 中 | 模式奖励 |
| 渠道登录 | 低 | 小米/华为/荣耀/九游/应用宝/三星/联想 |
| 云端运行 | 中 | 云端代跑（风险随所跑任务而定） |
| 任务浮窗 | 低 | 纯界面浮窗 |

每个模块目前都是 `status: "placeholder"`：只有 id、名称、版本、
风险标注和证据词条，**没有执行逻辑**。真实逻辑后续逐个实现，
不编造不存在的游戏接口。

渠道说明：4399、vivo、TapTap 三个渠道**未在** feature-names.txt
中出现，仅见于原软件网关接口路径（/api/4399、/api/vivo、
/api/taptap），故在渠道登录模块中标注为“待核实”，不编造登录流程。

## ⚠️ 封号风险（原软件自己的警告，如实转述）

原软件字符串清单里自己就写了三句警告：

- “存在封号风险”（出现在存档相关字符串附近）
- “及以上必然封号”（出现在双人相关字符串附近）
- “将导致封号”（出现在对战相关字符串附近）

也就是说：**刷币/刷分、双人对战、藏品一键刷完这类改数值、改分数、
批量代领的操作，原软件自己都承认会被封号**。本项目只提供技术
框架占位，不保证任何功能用了一定不封号；是否启用高风险模块，
由使用者自己决定，后果自担。

## 目录结构

```
nut-helper-clone/
  README.md                  本文件
  .gitignore                 （私钥、.env、zip、签名文件一律不提交）
  feature-names.txt          2160 条功能名字符串清单（来源：原 APK 壳）
  backend/
    main.ts                  Deno Deploy 入口：全部 API 路由
    license.ts               PH- 激活码（HMAC-SHA256，服务端校验）
    supabase.ts              Supabase REST 客户端（仅服务端用）
    util.ts                  响应信封、限流
    deno.json                deno check/start/test 任务
    .env.example             环境变量模板（无真实值）
    scripts/gen_code.ts      卖家生成激活码工具
    signing/
      generate_keys.ts       生成 ECDSA P-256 密钥对
      sign.ts                给模块 zip 签名
      verify_snippet.ts      客户端验签逻辑（TS 版，可测试）
      README.md              签名流程与密钥保管
  supabase/
    schema.sql               建表 + RLS（SQL Editor 里运行）
    seed_modules.sql         20 个模块占位的 INSERT
    README.md                建项目、建桶、配密钥步骤
  modules/
    manifest.json            功能目录 JSON
    catalog.ts               同款目录（后端 import）
    daily-checklist/         唯一有真实内容的模板模块（纯 JSON 清单）
  scripts/
    build_catalog.py         从 feature-names.txt 生成目录三件套
  tests/
    run_node_tests.mjs       Node 下跑后端测试（Deno 未安装时用）
```

## API 一览

全部返回 `{ok: true, data: ...}` 或 `{ok: false, error: ...}`；
限流 30 次/分钟/IP。

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | /api/health | 健康检查 + 配置状态 |
| POST | /api/license/activate | {device_id, code}，服务端验 PH- 码 |
| POST | /api/license/verify | {device_id}，查是否已激活 |
| GET | /api/license/account?device_id= | 许可证状态 |
| GET | /api/modules/manifest | 模块目录（Supabase 有数据时用库里数据，否则用 catalog） |
| GET | /api/modules/:id | 单个模块元数据 + 签名下载信息 |
| POST | /api/cloud-run | {module_id, params}，仅排队占位，**不执行任意代码** |
| GET | /api/cloud-run/:id | 查询排队任务状态 |

激活码格式：`PH-XXXX-XXXX-XXXX-XXXX` =
HMAC-SHA256(服务端密钥, device_id) 前 16 位十六进制大写分组。
密钥只存在服务端环境变量 `LICENSE_SECRET` 里，不进 APK，
所以反编译拿不到密钥、算不出码（比紫微离线码的纯客户端校验更安全）。

## 部署步骤

### 1. Supabase（免费版，不用卡）

1. supabase.com 用邮箱注册，建项目（建议选新加坡区），记好数据库密码。
2. SQL Editor 里先跑 `supabase/schema.sql`，再跑 `supabase/seed_modules.sql`。
3. Storage 里新建公开桶 `modules`。
4. Settings → API 里复制 Project URL 和 **service_role** key。

### 2. Deno Deploy（免费版，不用卡）

1. GitHub 建个私有仓库，把本项目推上去（先检查 `git status`，确认
   没有 `.env`、没有 `private-key.jwk`）。
2. deno.com/deploy 用 GitHub 登录，New Project → 连这个仓库，
   入口文件选 `backend/main.ts`。
3. Settings → Environment Variables 里填：
   - `LICENSE_SECRET`：随机 64 位十六进制，
     `python3 -c "import secrets; print(secrets.token_hex(32))"`。
     换了它，所有已发激活码失效。
   - `SUPABASE_URL`、`SUPABASE_SERVICE_ROLE_KEY`（上一步复制的）。
   - `SUPABASE_STORAGE_BUCKET=modules`（可选，默认就是 modules）。
4. 部署后访问 `https://<你的项目>.deno.dev/api/health`，看到
   `"status": "ok"` 即成功。

### 3. 生成激活码（卖家操作）

```sh
LICENSE_SECRET=<你的密钥> deno run --allow-env backend/scripts/gen_code.ts <设备号>
```

### 4. 签名密钥（模块发布前做一次）

见 `backend/signing/README.md`：本机跑 `generate_keys.ts`，
私钥离线保管，公钥 base64 之后嵌进 Android 客户端。

## 还需要用户提供的账号

- **GitHub 账号**：Deno Deploy 靠它连仓库部署。
- **邮箱**：注册 Supabase（QQ 邮箱即可）。
- 不需要银行卡、信用卡；两个免费版都不绑卡。

## 测试（本机无 Deno 时）

```sh
LICENSE_SECRET=TEST-SECRET-1234 node tests/run_node_tests.mjs
```

17 项检查：健康检查、激活码生成/验码/错码、模块目录（21 条：
1 个模板 + 20 个占位）、cloud-run 排队、ECDSA 签名验签正反向、
限流触发。`deno check` 需另在装了 Deno 的机器上跑
（`deno task check`）。

## 未完成 / 待后续

- Android 客户端（壳 + 悬浮窗 + 前台服务 + 模块加载器 + 验签）——下一个里程碑。
- 20 个占位模块逐个实现真实逻辑（先做低风险的：任务浮窗、渠道登录、每日任务清单；高风险的刷币/刷分/双人对战最后做，且默认关闭）。
- `/api/cloud-run` 真实执行：只跑白名单内、已签名的模块，且在沙箱内执行。
