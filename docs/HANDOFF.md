# exif-stripper 接手紀錄

> **狀態：本機已驗收提交，待 GH 發布員單線建倉與 Pages 發布**

## 目標與使用情境

- 產品：**照片 EXIF 隱私抹除器 EXIF Stripper**（9 人陪審團公投榜 #023，對標 Metapho / ExifTool）。
- 解決痛點：傳圖恐洩露 GPS 定位與相機型號，市面 App 常需付費才能批量去隱私 → 本工具 100% 純前端本機二進位解析與無損清除（JPEG / PNG / WebP），支援拖曳、多選、貼上、開箱範例、自動二次驗證歸零、單張與批量 `STORE` ZIP 下載。
- 目標裝置：一般全裝置工具（行動裝置優先，桌面提供雙欄檢視工作台）。(C) 可泛化工具（不標記 `data-region`）。

## 施工前查核與適用條件

- 查核日期：2026-12-26（台灣時間）。
- 已完整閱讀工作區 `AGENTS.md`、`webapp-kit/AGENTS.md`、`START.md`、`publishing.md`、`docs/TASTE.md`、`design.md`、`languages.md`、`legal.md`，並對齊 `template/tools/verify.mjs`、`stability-lint.mjs`、`stability-smoke.mjs`。
- 適用條件確認：
  - R042 作者署名與頁首版號：頁首純文字不可點擊 `v001 · Beta by TaiOne`（`version.js` 維持 `const RELEASE = 'v001';`）；說明頁底部含 `#moreApps` 連回 `https://peterkuo.github.io/webApps/`（另開分頁）。
  - R053 分享二分：歸類為**純個人隱私工具**，分享按鈕置於「？」說明頁頂端（不放主頁、絕不帶照片或 GPS 資料）。
  - R098 / R099：Top Layer `#toast` 使用 `popover="manual"`，清空清單與移除單張提供 **5 秒可點擊復原（Undo）**。
  - R100 頂列減肥：`#language` 收進「？」頂端（寬度下限 `max(7.4rem, 112px)`），主頁頂列僅留標題、`v001 · Beta by TaiOne` 與 `?`。
  - 意見與許願箱：`#feedback` 置於「？」說明頁底部，精確前綴列入 `verify.mjs` 離線白名單。
  - 捷徑評估：純檔案處理工具無 URL 參數啟動需求，不新增 Siri 捷徑；本工具無多組獨立紀錄需求，僅保存 3 項偏好（語系、保留 ICC、檔名後綴）。
  - 無聲音訊 / 硬體權限：不需鏡頭、麥克風或音效。

## 預覽編號與 Beta 狀態

- 本輪版本：**`v001 · Beta`**（`version.js`：`const RELEASE = 'v001';`，首版尚未經作者實機完整打磨，轉正前須補 5 角色黑盒假人驗貨 Persona QA）。
- `history/index.json`：`[]`（首版無更舊正式版本）。

## 檔案分工、資料保存、版本與快取機制

- `index.html`：主頁面與「？」說明對話框（含 Open Graph meta、零外部 CDN）。
- `style.css`：Muji 低彩度暖紙風格、桌面雙欄 / 手機單欄 RWD、RTL 邏輯屬性、安全區 `--top-gap`、`prefers-reduced-motion`。
- `exif-engine.js`：純 JS 無依賴二進位解析／抹除引擎（JPEG、PNG、WebP）＋ GPS DMS 換算 ＋ 範例 metadata 注入 ＋ IEEE CRC32 ＋ 中立時間戳記 `1980-01-01` 的 `STORE` ZIP 打包。
- `app.js`：狀態管理、拖曳／選檔／貼上、內建晨霧山稜範例圖生成（僅範例圖使用 `<canvas>`）、安全 `localStorage`（`schemaVersion: 1`，鍵名 `exif-stripper.state` 與 `exif-stripper.language`）、純 `textContent` 防 XSS、Object URL 回收、5 秒 Undo Toast、全域錯誤逃生提示。
- `locales.js`：完整 18 語系 UI（繁中、英文精修，其餘 16 語系完整翻譯並通過 `verify.mjs` 與 `de`/`ar` RTL 檢查）。
- `site.js`：雙快取隔離 SW 註冊（`canApplyUpdate()` 保護未清除的使用者照片）、GoatCounter 統計僅限 `https://peterkuo.github.io/exif-stripper/`。
- `download.js` / `versions.js` / `sw.js` / `manifest.webmanifest` / `icons/app-{180,192,512}.png`：離線單檔下載、歷史版本、雙模式 Service Worker、自製極簡圖示。
- `offline.html`：由 `node tools/offline.mjs` / `prepare-preview.mjs` 產製，內嵌 `LICENSE` 與全部離線程式（白名單僅保留 `#feedback` 與 `#moreApps` 兩個被動連結）。

## 發布目的地與 GH 發布員待辦規格（待 GH 發布）

- **目前狀態**：僅完成本機 `git init`（`main`）與首次乾淨 `git commit`、登記 Local `catalog.mjs`；**尚未執行** `gh repo create`、推送 GitHub、啟用 Pages 或修改 `webApps`。
- **目標儲存庫**：`peterkuo/exif-stripper`（公開 Public，分支 `main`，Pages 來源 `main` 根目錄 `/`，正式網址 `https://peterkuo.github.io/exif-stripper/`）。
- **英文 GitHub About 建議**：`Inspect and losslessly remove GPS, camera, and hidden photo metadata (JPEG, PNG, WebP) locally in your browser with batch ZIP export.`
- **18 語系公開目錄名稱**：已填妥 `tools/directory-names.json` 並通過 `validateDirectoryNames`。
- **公開清單建議分類**：工具程式與開發隱私（無 `data-region`）。
- **統計端點**：`https://taione.goatcounter.com/count`，固定路徑 `/exif-stripper/`（本機與離線不計數）。

## 本機預覽、測試與驗證指令

```sh
node tools/prepare-preview.mjs
node --test tools/verify.mjs
node tools/preview.mjs
```

- 共用庫驗證：
  - `node ../webapp-kit/tools/stability-lint.mjs exif-stripper`
  - `node ../webapp-kit/tools/stability-smoke.mjs exif-stripper`
  - `node ../webapp-kit/tools/catalog.mjs --add exif-stripper "照片隱私抹除器"` / `--refresh`

## 已測項目與結果、實機待測項目

- **自動化驗證全數通過（2026-12-26，`v001 · Beta`）**：
  - `node tools/prepare-preview.mjs`：`Preview v001`（`offline.html` 與來源完全同步，僅白名單放行 `#feedback` 與 `#moreApps`）。
  - `node --check *.js`：全部 JS 零語法錯誤；零寫死根路徑（`href="/..."` / `src="/..."`）。
  - `node --test tools/verify.mjs`：**20 / 20 PASS**（含 18 語系完整度與退回英文、`offline.html` 單檔與 LICENSE、GoatCounter 固定路徑隔離、歷史版本封存安全檢查、孤兒控制項檢查、`directory-names.json` 18 語驗證、JPEG/PNG/WebP 無損解析抹除與 `STORE` ZIP 單元測試）。
  - `stability-lint.mjs exif-stripper`：**PASS（0 error, 0 warn）**。
  - `stability-smoke.mjs exif-stripper`：**PASS（5 / 5 gates）**（乾淨載入、損毀 `localStorage` 自癒、三視窗無溢位、離線操作、連續連點穩定）。
  - 無頭 Edge E2E（暫存腳本已刪除）：**25 / 25 PASS**（桌面 `1280×800` 與手機 `390×844` 無水平溢位、全控制項 Hit-Test 通過、手機主按鈕位於首屏且 ≥ `44px`、開箱範例載入與清除二次驗證歸零、清空 5 秒 Undo、JPEG + 含 `<script>` XSS 酬載 PNG + WebP 批次抹除與 ZIP 匯出、`zh-TW` / `de` / `ar` RTL 切換零溢位、`file://` 直開 `offline.html`、0 `console.error` / `pageerror`）。
- **實機待測**：iPhone / iPad Safari、Android Chrome（詳見下方下一步）。

## 已知限制與下一步

1. **待 GH 發布員**：單線排隊執行 `gh repo create`（間隔 ≥ 75 秒）、推送 `main`、啟用 Pages、線上驗收與投遞 `directory-queue`。
2. **實機待測**：iPhone / iPad Safari（HEIC 自動轉 JPEG 行為、加入主畫面獨立啟動、安全區頂端間距、分享選單與 ZIP 下載解壓）、Android Chrome（安裝與批量下載）。
3. **Beta 轉正前**：補齊 5 角色黑盒假人驗貨（Persona QA）並經使用者確認移除 `Beta` 標記。

## GitHub 發布紀錄（GH 發布員）
- **發布時間**：2026-12-26T12:23:16.639Z
- **GitHub 儲存庫**：https://github.com/peterkuo/exif-stripper（Public，分支 `main`）
- **Pages 來源**：`main` 根目錄（`/`）
- **正式網址**：https://peterkuo.github.io/exif-stripper/
- **發布版號**：v001
- **公關佇列**：已透過 `publish-app.mjs exif-stripper --sync --queue` 投遞至 `webApps` 待合批收錄。

- 2026-12-27 (v002): 依 R105/R154 補齊 `[hidden] { display: none !important; }` / `#toast:not(:popover-open):not(.show)` 防護，`stability-lint` 0 錯誤與 `stability-smoke` 8/8 通過。
