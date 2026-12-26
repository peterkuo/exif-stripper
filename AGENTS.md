# exif-stripper 專案規則

此為獨立的 GitHub Pages Web App（**照片 EXIF 隱私抹除器 / EXIF Stripper**，9 人陪審團公投榜 #023）。先讀全域指示指定的共用庫，或相鄰的 `../webapp-kit/AGENTS.md` 及其共用章節。無法存取時，讀 [完整規則快照](docs/WEBAPP-RULES.md)。本專案的具體例外優先。用繁體中文（台灣）溝通。

- 每次施工先依共用開工流程檢查規範更新。已登記時從共用庫執行 `node tools/audit.mjs changes exif-stripper`，核對收件匣和適用範圍。無可靠基準時重讀完整原文。再按固定順序查本專案的 `README.md`、`docs/HANDOFF.md`、`docs/KNOWLEDGE.md`（**必先完整讀完第一層「願景／憲法／真人原話」與第二層「給人看的技術真相」，絕不擅改真人原話與憲法**）、`docs/RIGHTS.md` 和 Git 工作區；預設嚴格隔離不讀其他專案。保留既有修改。討論定案、出現隱性技術取捨、解坑或換題時依共用庫 `docs/KNOWLEDGE.md` 自動記錄重點並定期壓縮；使用者說「`收尾`」時依共用庫標準收尾 SOP 一次完成交接、知識更新、未提交盤點、釋鎖與共通規範建議。
- 只有本產品負責窗口可依授權改本產品。直接討論、指定文件化、疑慮、取捨與回顧依共用庫的私人工作紀錄規範辦理。跨案問題回報，不代改其他 App。
- 先與使用者來回討論，確認範圍後問「要開始實做嗎？」等明確同意才實作。
- App 交付內容修改後先核對 `origin/main`，第一次預覽前執行 `node tools/prepare-preview.mjs` 編下一版並建置單檔，再跑 `node --test tools/verify.mjs` 與產品驗證，確認離線檔與來源同步。用 `node tools/preview.mjs` 預覽。提供預覽後問「要不要 git & gh？」未獲同意先保留工作區，不暫存或提交。只同意 Git 就只做本機提交。
- 新 App 首發遵守「GH 單線發布解耦規範」：開發對話不執行 `gh repo create`、不空等 `gh-throttle.mjs`，統一交由常駐窗口「**GH 發布員**」單線排隊建倉、啟用 Pages 與投遞 `directory-queue`。

## 新舊 App 交付重點

- 版號用小寫 `v` 加至少三位十進位整數，不足補零。試作期於頁首版號旁顯示低調 `v001 · Beta`（`version.js` 維持 `const RELEASE = 'v001';`）。
- 從瀏覽器及公開清單開啟工具自動查版，從工具自己的主畫面或獨立安裝圖示啟動則只在問號按「檢查更新並安裝」才更新。快取隔離，失敗保留原版，使用中（尚有未清除的使用者照片）不強制重載，下載 HTML 固定版本。
- 保留「？」歷史版本。首版 `history/index.json` 為 `[]`。
- 公開收錄前須填妥 `tools/directory-names.json` 的 18 個當地名稱，繁簡中文均須含中文，並在 README 放入已核對的公開目錄連結。

## 本專案特有需求

- **類型歸屬**：一般全裝置工具（偏全平台照片隱私整理），(C) 可泛化工具（不加 `data-region` 地區限定標記）。
- **零上傳與無損底線**：嚴禁將使用者照片上傳任何伺服器，嚴禁以 `<canvas>` 重新編碼使用者照片（僅內建範例圖生成時使用 `<canvas>`）。所有解析與抹除必須在 `exif-engine.js` 以純二進位 `Uint8Array` 操作完成，零外部 CDN、零 40MB+ AI 模型、零需 COOP/COEP 的 WASM。
- **XSS 安全**：EXIF / XMP / PNG `tEXt` / `COM` 屬於不可信外部輸入，一律僅用 `textContent` 與 DOM API 呈現，嚴禁 `innerHTML` 拼接。
- **分享歸類（R053）**：純個人隱私處理工具，分享按鈕收在「？」說明頁頂端，僅分享工具連結與簡介，絕不包含任何照片資訊或 GPS 座標。
- **GPS 零外連**：GPS 座標僅顯示純文字供使用者自行選取複製，絕不嵌入外部地圖請求或第三方圖磚。
- **批次打包隱私**：純 JS `STORE` 模式 ZIP（`ExifEngine.createZip`），使用中立固定時間戳記 `1980-01-01 00:00:00`，不洩露電腦本地操作時間。
