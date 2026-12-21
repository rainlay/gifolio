# Gifolio

在 Raycast 搜尋本機 GIF、整理最愛，或把原檔貼到聊天視窗。

## 在 Mac 上安裝（免用終端機）

Gifolio 尚未在 Raycast Store 上架。請到 [v1.0.0-beta.1 測試版頁面](https://github.com/rainlay/gifolio/releases/tag/v1.0.0-beta.1)，在 `Assets` 下載 `Gifolio.zip`。`Source code (zip)` 和 `Code → Download ZIP` 都是原始碼，不能用以下步驟安裝。

**測試版提醒：** 已確認附件可解壓，尚未在獨立的 Raycast 環境驗證這一版的匯入。若已安裝 Gifolio（含開發版），請先不要覆蓋現有安裝。手動更新後是否保留 `GIF Folder`、最近使用順序與收藏資訊，仍待實測。

1. 安裝並登入 [Raycast](https://www.raycast.com/)。
2. 在 Finder 中按兩下 `Gifolio.zip` 解壓縮。
3. 在 Raycast 搜尋並執行 `Import Extension`，選取解壓縮後的 `Gifolio` 資料夾。裡面應該有 `package.json`、`gifolio.js` 和 `save-gif.js`。
4. 看到 `Extension imported` 就表示匯入成功。**不必執行畫面上的 `npm install && npm run dev`**，按 `Esc` 回到 Raycast 搜尋畫面即可。

## 設定 GIF 收藏庫

1. 在 Raycast 開啟 `Search GIFs`，選擇 `Open Extension Preferences`。
2. 將 `GIF Folder` 設為存放 GIF 的可讀寫資料夾，**不要選剛解壓縮的擴充套件資料夾**。在選擇資料夾的視窗按 `⌘⇧G`，可直接輸入路徑。
3. 重新開啟 `Search GIFs`，確認能看到收藏庫中的 GIF。若收藏庫是空的，請先[加入 GIF](#加入-gif)。

若使用雲端同步資料夾，請先將整個收藏庫設為「保留在本機」，等下載完成再開啟 `Search GIFs`。

**從舊版升級：** 請選取原本的收藏庫，保留舊的 `Gifmo/metadata/`，不用手動改名。掃描或匯入 GIF 時，若 `Gifolio/metadata/` 還沒有這張圖的資料，Gifolio 會複製舊檔，保留名稱、標籤、最愛和收藏時間。之後的編輯只會寫入新檔。Raycast 的本機設定和最近使用紀錄可能不會隨擴充套件改名而移轉。

## 加入 GIF

- **Finder：** 把 `.gif` 檔放進收藏庫或其子資料夾，再開啟 `Search GIFs` 重新掃描。內容完全相同的副本只顯示一筆，所有檔案都會保留。
- **Raycast：** 開啟 `Save GIF`，選取一個本機 GIF，確認 `Save to` 顯示的目的地後儲存。Gifolio 會將檔案複製到收藏庫根目錄，保留來源檔，再開啟編輯表單。已有相同內容時會提示 `GIF Already Saved`，只開啟既有資料，不再複製。若同名但內容不同，Gifolio 會在檔名加上序號（例如 `Yay (2).gif`），不覆寫原檔。

若 GIF 已存入但無法儲存收藏資訊，請檢查 `Gifolio/metadata/` 的讀寫權限，再用 `Save GIF` 重試。Gifolio 會沿用已存入的副本。

## 搜尋、編輯與分享

在 `Search GIFs` 輸入名稱、標籤或任一現存副本的檔名。搜尋不分大小寫，空格分隔的關鍵字須全部符合，可分別出現在不同欄位。切到 `Favorites` 只看最愛，切回 `All GIFs` 查看全部。

選取 GIF 後，可從動作選單執行以下操作：

- `Edit GIF`：修改顯示名稱（留白就顯示檔名）、每行輸入一個標籤，或勾選 `Add to Favorites`。選擇 `Save Changes` 後，搜尋結果會立即更新，不會更改檔名。
- `Show in Finder`（`⌘⇧F`）：在 Finder 選取一份仍可讀取的副本。
- `Paste GIF`（`Enter`）：直接貼到開啟 Raycast 前所在的輸入框。
- `Copy GIF`（`⌘Enter`）：複製原檔，再到目標輸入框按 `⌘V` 貼上。

兩種貼法都已在 macOS 的 Google Chat 輸入框確認能播放動畫。尚未驗證送出後或收件端的播放效果，也未驗證 LINE 或 Windows。

搜尋欄留白時，最近成功貼上或複製的 GIF 排在前面，其餘按收藏時間由新到舊排列。最近使用紀錄只存在本機 Raycast，依收藏庫路徑分開記錄，不隨備份或同步移轉。

## 備份、還原與同步

1. **備份：** 等匯入與編輯完成後，用 Finder 將整個收藏庫複製到另一個位置。除了所有 GIF 和子資料夾，請保留 `Gifolio/metadata/`，其中的 JSON 記錄名稱、標籤、最愛與收藏時間。若有舊版資料夾也請一併備份，以免漏掉尚未重新匯入的 GIF 的收藏資訊。
2. **還原：** 將完整備份複製到空資料夾，維持原有目錄結構。將 `GIF Folder` 指向還原後的收藏庫根目錄，重新開啟 `Search GIFs`，確認能搜到原本的標籤與最愛。

若編輯期間 JSON 被修改或移走，Gifolio 偵測到衝突時會停止儲存，不覆寫或重建檔案。

- `Keep Editing`：回到表單並保留草稿。若要保留修改，請先把文字複製到別處，再按 `Save Changes` 回到衝突提示。
- `Reload`：重新讀取磁碟上的資料。讀取成功後會取代草稿，請手動補回修改再儲存。

目前只驗證過本機複製收藏庫，**尚未驗證兩台 Mac 之間的雲端同步**。Gifolio 不會自動合併衝突，也無法防止其他程式在檢查後、寫入前修改檔案。請等同步完成再換裝置編輯，避免同時修改同一筆收藏。

## 從原始碼載入開發版

安裝並登入 Raycast，準備好 Node.js（已測試的版本為 22.23.4）和 npm。在終端機切換到含有 [package.json](./package.json) 的專案根目錄，依序執行：

```sh
npm ci
npm run dev
```

建置完成後，依照上方步驟[設定 GIF 收藏庫](#設定-gif-收藏庫)。
