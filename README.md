# 言の葉 Kotonoha · JLPT N5–N1 日语背词网页

日式和纸清雅风、纯静态可托管于 **GitHub Pages** 的日语背单词应用，内置覆盖 **JLPT N5 至 N1 的 7,171 个核心词条**，采用 **FSRS 科学间隔重复算法** 与**静默分层日语语言学巧记系统**，支持桌面全键盘盲操、手机单手刷词与 PWA 离线使用。

## 核心特性

- **全量 N5–N1 内置词库（7,171 词）**：N5 (621) · N4 (596) · N3 (1,604) · N2 (1,658) · N1 (2,692)，按级分片加载并由 PWA Service Worker 离线缓存。
- **完整备考型词卡**：汉字、假名、中文释义/词性、**东京声调核与高低音 SVG 折线图**（91.4% 覆盖率）、**100% 双语例句**（优先 Tatoeba 真人例句）、浏览器日语 TTS 朗读（单词与例句均可点播），以及 Weblio / 沪江小D / Jisho 外链。
- **防「看字猜读」正面策略 + 渐进提示**：
  - 默认正面**仅显示汉字（隐藏假名）**，翻面揭晓假名/声调并自动播音；支持一键切换 `汉字+正面播音`、`纯听音盲背`、`中→日反查`。
  - 卡壳时按 `H` 键逐级解锁「挖空例句语境线索 → 首假名与拍数声调线索」，利用线索提取强化记忆。
- **静默分层「巧记锦囊」**：
  - 背面核心始终清爽；仅在命中高价值语言学特征时露 1 行轻徽章（`日中异义防雷` / `自他成对` / `熟字训`）。
  - 深度拆解默认折叠（按 `E` 展开，或点过「重来」/顽固词时自动展开）：汉字音训与汉语拼音声韵对应规律、同字族熟词关联网、自他动词配对、构词词缀与拟声拟态词规律、同音异义词辨析。
- **FSRS 调度 + 本地持久化 + 可选 GitHub Gist 云同步**：
  - 采用 `ts-fsrs` 4 档评分（重来 / 困难 / 良好 / 简单），支持 `Z` 键撤销误点。
  - 学习记录保存在浏览器 `IndexedDB`，支持 JSON 导入/导出备份，以及填入个人 GitHub Token（仅需 `gist` 权限）后的免费跨设备双向云同步。
- **全键盘盲操（桌面端）**：
  - `Space` / `Enter`：翻面
  - `H`：正面渐进提示
  - `1` / `2` / `3` / `4`：重来 / 困难 / 良好 / 简单
  - `R`：重听日语发音
  - `E`：展开/收起巧记锦囊
  - `S`：收藏单词
  - `Z`：撤销上一张评分

## 本地开发与构建

```bash
npm install
npm run dev      # 本地预览
npm run build    # TypeScript 检查 + 生产构建（输出至 dist/）
```

## 3 步部署到 GitHub Pages

项目已配置好相对路径 `base: './'` 与 `.github/workflows/deploy.yml`，同时兼容主域名 (`username.github.io`) 与仓库子路径 (`username.github.io/your-repo/`)：

1. 在 GitHub 上新建一个仓库（例如 `kotonoha-jlpt`）。
2. 将本项目推送到仓库的 `main` 分支：
   ```bash
   git init
   git add .
   git commit -m "feat: initial Kotonoha JLPT N5-N1 vocab app"
   git branch -M main
   git remote add origin https://github.com/<你的用户名>/<仓库名>.git
   git push -u origin main
   ```
3. 打开仓库的 **Settings → Pages → Build and deployment → Source**，选择 **GitHub Actions**。等待约 1 分钟构建完成后，即可通过 GitHub Pages 链接在电脑和手机上随时访问，并可添加到手机主屏幕作为离线 PWA 使用。

## 开源语料致谢

- **JMdict / jmdict-cn** (CC BY-SA 4.0) — 词条结构、JLPT 分级、中文释义与双语例句
- **Tatoeba** (CC BY 2.0 FR) — 日中真人平行例句
- **Kanjium** (CC BY-SA 4.0) — 东京声调核数据
- **KANJIDIC2 / kanji-data** (CC BY-SA 4.0) — 汉字音读、训读与笔画数据
- **pinyin-data** (MIT) — 汉字汉语拼音映射
- **ts-fsrs** (MIT) — 现代自由间隔重复算法
