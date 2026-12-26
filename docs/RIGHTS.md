# exif-stripper 素材與授權

起始程式、共用規範框架與工具來自本機 `webapp-kit`（MIT 授權）。`exif-engine.js`、`app.js`、`style.css`、圖示繪製腳本 `tools/icons.mjs` 與內建晨霧山稜範例圖均為本專案原創自製，無任何第三方套件、外部字型或 CDN。TaiOne 僅作個人筆名，商標沿用既有查核紀錄，不再重複查核。

| 內容與來源 | 權利人與授權 | 修改與散布條件 | 聲明位置及查核日期 |
| --- | --- | --- | --- |
| 範本與共用工具（`webapp-kit`） | TaiOne · MIT License | 保留著作權與 MIT 聲明 | `LICENSE`、`offline.html`（2026-12-26） |
| `exif-engine.js`（JPEG/PNG/WebP 二進位解析／抹除、CRC32、STORE ZIP） | TaiOne · MIT License | 零第三方相依，隨 MIT 散布 | `LICENSE`（2026-12-26） |
| `tools/icons.mjs` 與 `icons/app-{180,192,512}.png` | TaiOne · MIT License | 原創程式繪製 | `icons/`（2026-12-26） |
| 內建範例照片（執行期由 `canvas` 即時生成並注入示範 metadata） | TaiOne · MIT License | 無外部素材或真實個資／真實位置隱私（示範座標僅作教學） | `app.js`、`exif-engine.js`（2026-12-26） |
| 系統字型與內嵌 SVG 線條圖示 | 使用者系統字型 / 原創 SVG | 不再散布字型檔 | `index.html`、`style.css`（2026-12-26） |

## 歷史版本

每次封存核對原版 `LICENSE`、第三方素材與再散布條件，保留原始署名及完整授權。首版 `history/index.json` 為 `[]`。

## 瀏覽統計（2026-12-26）

正式站以 [GoatCounter 計數端點](https://www.goatcounter.com/help/pixel) 統計連線瀏覽。未散布第三方統計程式。固定路徑 `/exif-stripper/` 與固定標題 `exif-stripper`，排除網址參數、檔名、照片資訊、GPS 座標與任何使用者操作。本機預覽、離線啟動與下載單檔不啟用。見[隱私說明](https://www.goatcounter.com/help/privacy)與[使用條款](https://www.goatcounter.com/help/terms)。
