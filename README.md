# Gifolio

在 Raycast 搜尋本機 GIF、整理最愛，或把原檔貼到聊天視窗。Gifolio 尚未在 Raycast Store 上架，以下說明如何在 Mac 上載入開發版。

## 載入開發版並設定收藏庫

1. 安裝並登入最新版 Raycast，準備好 Node.js（建議使用已測試的 22.23.4）和 npm。
2. 在終端機切換到含有 [package.json](./package.json) 的專案根目錄，依序執行：

   ```sh
   npm ci
   npm run dev
   ```

3. 建置完成後，在 Raycast 開啟 `Search GIFs`，選擇 `Open Extension Preferences`。
4. 將 `GIF Folder` 設為可讀寫的收藏庫根目錄。在 macOS 選擇資料夾的視窗按 `⌘⇧G`，可直接輸入路徑。若使用雲端同步資料夾，請先將整個收藏庫設為「保留在本機」，等下載完成再開啟指令。

若從舊版 Gifmo 切換到 Gifolio，請重新選取原本的收藏庫。為了沿用標籤、最愛和收藏時間，請保留 `Gifmo/metadata/` 的原名。Raycast 的本機設定和最近使用紀錄可能不會隨擴充套件改名而移轉。

## 加入 GIF

- **Finder：** 把 `.gif` 檔放進收藏庫或其子資料夾，再開啟 `Search GIFs` 重新掃描。內容完全相同的副本只顯示一筆，所有檔案都會保留。
- **Raycast：** 開啟 `Save GIF`，選取一個本機 GIF，確認 `Save to` 顯示的目的地後儲存。Gifolio 會將檔案複製到收藏庫根目錄，保留來源檔，再開啟編輯表單。已有相同內容時會提示 `GIF Already Saved`，只開啟既有資料，不再複製。若同名但內容不同，Gifolio 會在檔名加上序號（例如 `Yay (2).gif`），不覆寫原檔。

若 GIF 已存入但無法儲存收藏資訊，請檢查 `Gifmo/metadata/` 的讀寫權限，再用 `Save GIF` 重試。Gifolio 會沿用已存入的副本。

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

1. **備份：** 等匯入與編輯完成後，用 Finder 將整個收藏庫複製到另一個位置。除了所有 GIF 和子資料夾，務必保留 `Gifmo/metadata/`，其中的 JSON 記錄名稱、標籤、最愛與收藏時間。
2. **還原：** 將完整備份複製到空資料夾，維持原有目錄結構。將 `GIF Folder` 指向還原後的收藏庫根目錄，重新開啟 `Search GIFs`，確認能搜到原本的標籤與最愛。

若編輯期間 JSON 被修改或移走，Gifolio 偵測到衝突時會停止儲存，不覆寫或重建檔案。

- `Keep Editing`：回到表單並保留草稿。若要保留修改，請先把文字複製到別處，再按 `Save Changes` 回到衝突提示。
- `Reload`：重新讀取磁碟上的資料。讀取成功後會取代草稿，請手動補回修改再儲存。

目前只驗證過本機複製收藏庫，**尚未驗證兩台 Mac 之間的雲端同步**。Gifolio 不會自動合併衝突，也無法防止其他程式在檢查後、寫入前修改檔案。請等同步完成再換裝置編輯，避免同時修改同一筆收藏。
