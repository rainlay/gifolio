# Gifolio MVP 實作計畫

**狀態：Gifolio MVP 全部 7 個切片已驗收（`accepted`）。** S5.2 統一命名已驗收。[S5.3 自動檢查與發布](#s53-自動檢查與發布)已核准，目前進行 S5.3.3（依標籤發布）。I 僅驗證本機可攜性，兩台 Mac 的雲端同步尚未驗證。設定、操作與備份方式請見 [README](../README.md)。

第一個可驗收的成果是：在 Finder 把同一張 GIF 放進兩個子目錄，開啟 `Search GIFs` 後只看到一張會動的圖，換成任一檔名都找得到，按 `Enter` 仍能貼到 Google Chat。先確認 Gifolio 能辨識重複檔案並分享原檔，再加入搜尋排序和匯入表單。

## 起點與範圍

依據：[技術設計](./technical-design.md) 第 3 至 6 節，驗收以第 7 節為準。下列檔案分工、快取與測試工具是實作提案，不改變已確認的產品行為。

- 保留 [現有指令](../src/gifolio.tsx) 的 `Grid`、`Action.Paste` 和 `Action.CopyToClipboard`。原型已實測三張 GIF 同時播放、`Enter` 貼上、`⌘Enter` 複製後手動貼上。證據只到 Google Chat 輸入框，不含訊息送出或收件端。
- [指令設定](../package.json) 目前只有 `gifolio`，`gifFolder` 是指令偏好設定。原型只列第一層檔案，未指定目錄時使用 [示範 GIF](../assets/demo/)。正式寫入前必須有使用者指定的收藏庫，不能在示範目錄建立 JSON。
- 第一版只從本機檔案匯入。不要加上剪貼簿或網址匯入、分類、實體檔案刪除、雲端 API、衝突自動合併或背景同步服務。同步資料夾須先設為保留在本機。

## 切片路線（Slice Map）

依序交付四個階段，每次只推進一個切片。下表的驗收結果是各片的停止點，不是已完成的紀錄。每片都要能從 Raycast 操作，不能只交付尚未接線的模組。

### S1　Storage：把資料夾變成收藏庫

- **S1.1　辨識收藏。** 從指定目錄讀取 GIF，以原始位元組的 SHA-256 將副本合併顯示，保留所有實體檔案，建立或沿用 `Gifolio/metadata/<hash>.json`。搜尋任一現存檔名都能分享同一筆收藏。改名、移除與還原不重設收藏時間。驗收 A、B、G。
- **S1.2　改善重開速度。** 在 S1.1 的掃描流程加入可重建的本機雜湊快取。重新開啟時重用未變更檔案的雜湊；替換內容後重新識別。快取失效不影響收藏資訊。驗收 C。

### S2　Search：找到想要的 GIF

- **S2.1　名稱、標籤與最愛。** 支援以自訂名稱、標籤及所有現存檔名搜尋，並提供 `All GIFs`／`Favorites` 篩選。切換篩選不改變收藏；無標題時顯示現存檔名。此片可用預置資料驗收，不依賴 S3 的編輯表單。驗收 D。
- **S2.2　最近使用。** 在 Raycast 剪貼簿操作成功後記錄 `lastUsedAt`，按收藏庫與雜湊區隔，只寫本機，不存入 JSON 或可清除的雜湊快取。空白查詢先列最近成功使用的收藏，再按 `createdAt` 由新到舊列出未使用過的收藏。驗收 E、G。

### S3　Management：在 Raycast 管理收藏

- **S3.1　編輯與定位。** 從 Grid 編輯名稱、標籤、最愛，儲存後更新搜尋結果。寫入前與開啟時的 JSON 內容比對；若已變更或消失，停止並提示重新載入。`version` 只代表格式版本。提供 `Show in Finder`，不刪檔。驗收 F。
- **S3.2　從檔案新增。** 新增 `Save GIF`，共用收藏庫與編輯流程。檢查來源內容後複製原檔，保留來源。相同內容提示已收藏並允許編輯標籤；同名不同內容建議加序號且不覆寫。若只完成複製，提示 JSON 未儲存，重試時沿用該副本。驗收 H、I。

### S4　Polish：用實際收藏庫檢查操作體驗

- **S4.1　收尾。** 彙整各片的手測證據，使用實際規模的本機測試收藏庫比較首次和再次開啟的體驗。依觀察修正載入、空結果、部分失敗與設定提示，不另訂缺乏基準的速度門檻。補上設定、手動備份 `Gifolio/metadata/`、分享和衝突限制的使用說明。驗收 J；只有改動相關操作時才重跑對應手測。

## S1.1 辨識收藏（已驗收）

### 變更邊界

- [package.json](../package.json)：將 `gifFolder` 放到擴充套件層級，供兩個指令共用，保留 `gifolio` 指令名稱。既有設定若未沿用，提示重新選取，不能自行改用其他路徑。S1.1 不註冊 `Save GIF`。
- [src/gifolio.tsx](../src/gifolio.tsx)：將 `listGIFs` 的檔名陣列換成逐步產出的收藏。以雜湊作為 Grid 項目識別碼，檔名只負責顯示與搜尋。將可讀副本的檔案路徑交給原生分享動作；中途切換收藏庫時不混入舊結果。
- 擬新增 `src/library.ts` 與 `src/metadata.ts`：前者負責列舉、辨識及彙整副本，後者負責讀取及建立 JSON。兩者不依賴 Raycast UI。若無需額外抽象，不另建儲存介面或資料庫。
- 擬新增 `tests/` 與最小測試指令。沿用現有 GIF 作為唯讀樣本，測試只對臨時目錄寫入。不提交自動產生的 `raycast-env.d.ts`。

### 從開啟指令到分享

1. 未設定收藏庫時提供設定入口。區分「尚未設定」、「目錄無法讀取」與「資料夾內沒有 GIF」。每次開啟重新掃描，不常駐監看。
2. 遞迴尋找一般 GIF 檔案，略過根目錄下的 `Gifolio/metadata/` 和符號連結，仍掃描 `Gifolio/` 內的其他使用者資料夾。限制同時讀取的檔案數，串流計算 SHA-256；不一次載入整個收藏庫。
3. 以雜湊彙整路徑。每個新雜湊只初始化一次，第一次識別時記下 `createdAt`。採技術設計第 4 節的 JSON 欄位提案；Finder 新檔預設無自訂名稱、標籤為空、未加入最愛。
4. 只有確認檔案不存在時才建立 JSON，使用不會覆寫既有目標的建立方式。若其他程序已先建立就重讀。讀取失敗、資料損毀或格式版本未知時保留原檔，提示異常，仍可用 GIF 檔名操作。
5. 一筆收藏就緒即可顯示，後續副本補入可搜尋檔名。某個檔案讀取失敗不阻斷其他項目。若只剩 JSON 就不顯示，也不清除；放回相同內容時恢復。分享前若選用的副本已消失，優先改用同內容的可讀副本；若原生動作無法直接處理，須在此片實測並記錄限制，不能把失敗當成功。

**不在 S1.1 做：** 跨次掃描的快取、標籤查詢、最愛篩選、使用排序、編輯與新增表單。此片完成後，可用臨時收藏庫操作第一段的完整情境。

## S1.2 改善重開速度

- **範圍：** `src/gifolio.tsx` 指定 Raycast 本機支援目錄下的快取位置。`src/library.ts` 每次仍列舉現存檔案、讀取收藏資訊，只有掃描時的雜湊計算使用快取。分享時的副本檢查不變。
- **快取：** `src/hash-cache.ts` 按收藏庫區隔檔案。路徑與檔案狀態相符才重用 SHA-256。快取遺失或損毀時重新計算，無法儲存時仍能使用掃描結果。快取不存入收藏庫，不保存 Metadata 或使用紀錄。
- **驗收 C：** 在 `tests/` 用臨時收藏庫與獨立快取目錄，記錄實際計算雜湊的檔案，驗證重掃、替換與清除快取。這一片不做搜尋篩選、排序、編輯、匯入或效能基準測試。

## S2.1 名稱、標籤與最愛

- **範圍：** `src/search.ts` 從掃描已合併的收藏篩選結果。搜尋自訂名稱、標籤與各副本的檔名，不搜尋資料夾名稱。忽略大小寫，以空白分隔的關鍵字都須命中同一筆收藏，可分別出現在不同欄位。
- **介面：** `src/gifolio.tsx` 在 Grid 提供 `All GIFs`（預設）與 `Favorites`。優先顯示自訂名稱，沒有名稱則顯示現存檔名。區分沒有收藏與篩選無結果。更新 `package.json` 的指令說明。
- **驗收 D：** `tests/search.test.mts` 使用固定收藏資料驗證搜尋及篩選，不模擬 Raycast。用預置 Metadata 即可操作，不加入標籤或最愛編輯、最近使用排序、匯入功能，也不改變掃描及分享流程。

## S2.2 最近使用排序

- **範圍：** `src/usage.ts` 處理本機使用紀錄的鍵與排序規則。以收藏庫絕對路徑和內容雜湊區隔紀錄。空白查詢（含最愛篩選）先列最近使用的 GIF，再按收藏時間列出未使用的 GIF。缺少收藏時間者排在未使用項目的最後。
- **接線：** `src/gifolio.tsx` 從 Raycast `LocalStorage` 讀取使用時間。無論副本數量，均在按鍵時核對檔案，等 `Clipboard.paste` 或 `Clipboard.copy` 成功後才記錄。失敗不記錄，讀寫使用紀錄失敗不能阻止分享。不得寫入收藏庫或雜湊快取。
- **驗收：** `tests/usage.test.mts` 以固定資料驗證 E。實機驗收 G 檢查成功回呼、重開、快取清除及不可讀檔案。這一片不做編輯、匯入，也不更動非空白查詢的結果順序。

## S3.1 編輯收藏資訊與定位原檔

- **讀寫：** `src/metadata.ts` 在開啟編輯器時讀取並驗證既有 JSON。儲存時保留 `createdAt`，更新 `updatedAt`，先寫入同目錄的暫存檔，再比對原始內容，確認未變才替換。檔案消失或內容不同時不覆寫、不重建。
- **介面：** `src/edit-gif.tsx` 提供名稱、標籤與最愛表單，發生衝突時可選擇重新載入或保留草稿。`src/gifolio.tsx` 在兩個分享動作之後加入 `Edit GIF` 和 `Show in Finder`。編輯或重新載入後更新同一筆收藏，定位前核對現存副本。這些操作都不更新最近使用時間。
- **驗收 F：** `tests/metadata.test.mts` 使用真實臨時檔案驗證成功儲存、內容衝突及檔案消失。實機檢查搜尋、最愛、衝突重新載入及 Finder 定位。本片不做 `Save GIF` 匯入或跨裝置合併。

## S3.2 從本機檔案新增收藏

- **匯入：** `src/import-gif.ts` 檢查來源並依內容比對收藏庫中的現存副本。只複製新內容，檔名衝突時加序號，不移動來源或覆寫目的檔。沿用既有 JSON；若無法建立或讀取 JSON，保留 GIF，重試時不再複製。
- **介面：** `package.json` 註冊 `Save GIF`。`src/save-gif.tsx` 共用 `Search GIFs` 的收藏庫設定，匯入或找到重複內容後都可進入 `src/edit-gif.tsx`。不加入剪貼簿、網址匯入或雲端 API，不修改最近使用時間。
- **驗收：** `tests/import-gif.test.mts` 驗證 H，另以 Raycast 確認提示與編輯入口。I 需要兩台 Mac；若只能在本機複製收藏庫，僅記錄可攜性證據。

## S4.1 用本機收藏庫驗證操作體驗

- **量測：** 使用獨立的臨時收藏庫，記錄 GIF 數量與總容量、首次與重開時首批結果及掃描完成時間。區分掃描程式、送交 Grid 與實機可見結果，不以程式回呼推論動畫已播放。
- **調整：** 依觀察改善 `src/gifolio.tsx` 的載入、空結果與部分失敗提示，必要時調整共用設定提示。`README.md` 說明設定、匯入、搜尋、分享、備份及同步衝突限制。這一片不新增匯入來源、同步機制或效能門檻。
- **驗收 J：** 確認掃描中能搜尋與操作，單檔失敗不阻斷其餘結果。沿用先前未受影響的手測證據，列出本輪仍未驗證的行為。

## 測試契約（已核准）

S1.1 在 `tests/` 使用 Node 內建測試工具，以 `npm test` 執行 TypeScript 整合測試，不需額外的測試執行器。下列代號用於回報證據，不要求每列各寫一支測試。

### 自動驗證

檔案整合測試使用真實臨時目錄、GIF、SHA-256 與 JSON，不模擬檔案系統。純規則可傳入固定時間和收藏資料。只在觀察漸進載入與快取時控制讀取完成順序或記錄雜湊工作次數，不以耗時猜測是否命中快取。這些測試不依賴個人收藏庫、雲端帳號或真實剪貼簿。

- **A｜首次掃描與檔案生命週期（S1.1，整合）。** 兩個子目錄放入內容相同的舊檔，應得到一筆收藏、兩個可搜尋檔名及一份 JSON。確認 `createdAt` 落在首次掃描期間。改名後舊檔名不再命中；刪除一份仍有可用路徑，移除最後一份後結果消失。保留含標籤、最愛的 JSON，重新放回同內容並重建索引，確認資料與時間不變。
- **B｜初始化與部分失敗（S1.1，整合）。** 確認另一個寫入者先建立的 JSON 不被覆蓋。已有損毀或未知版本的 JSON 時，比對檔案未改寫、GIF 仍能按檔名使用。讓一筆讀取暫緩、另一筆失敗，確認其他結果先出現且未清理失敗項目的資料。
- **C｜重掃與替換（S1.2，整合）。** 相同目錄掃描兩次，第二次未變更檔案不重算；只替換一份不同內容的檔案後，該路徑不再沿用舊標籤。清除快取再掃描，收藏結果一致。
- **D｜搜尋與篩選（S2.1，單元）。** 同一筆收藏分別以自訂名稱、標籤與不同副本檔名命中，結果不重複。套用最愛篩選後只留下符合條件的最愛，無符合項目時清空結果。
- **E｜使用順序（S2.2，單元）。** 以已使用與未使用的混合資料驗證空白查詢的兩段排序。成功使用後更新該筆；瀏覽、取消或失敗不改變紀錄。以 G 驗證真實回呼及重開後的結果，不在此模擬 Raycast。
- **F｜編輯衝突（S3.1，整合）。** 正常編輯後重讀，名稱、標籤與最愛保留，`createdAt` 不變。開啟後從外部修改或移除 JSON，儲存應拒絕且不覆寫、不重建；另以 Raycast 手測確認能重新載入、搜尋更新且 `Show in Finder` 指向現存副本。
- **H｜檔案匯入（S3.2，整合）。** 匯入後比對來源與目的檔內容，來源仍在。再匯入相同內容不增加實體檔案；同名不同內容不覆寫。以目的檔已存在但缺少 JSON 的狀態驗證重試不產生第二份副本；另以 Raycast 確認提示與編輯入口。

### 實機驗證

- **G｜原生分享（S1.1、S2.2，macOS、Raycast、Google Chat）。** S1.1 用指定的測試目錄確認多張同時播放，刪除其中一個副本後仍能分享。S2.2 分別用 `Enter` 與 `⌘Enter` 加 `⌘V` 操作兩張圖，確認輸入框保留動畫且不送出。重新開啟指令後，最後成功使用的 GIF 排在第一位，清除雜湊快取不重設順序；不可讀的 GIF 不更新使用時間。這驗證原型未涵蓋的副本選擇與原生回呼。
- **I｜跨裝置（S3.2，兩台 Mac、同一同步測試目錄）。** A 匯入、編輯標籤、加入最愛並使用。待 GIF 與 JSON 都同步後，B 不帶 A 的快取即可搜尋並看到最愛，`createdAt` 相同，使用順序不跟著移轉。若沒有第二台 Mac，只能以複製資料夾驗證可攜性，跨機同步仍標為未驗證。
- **J｜實際規模（S4.1，本機）。** 記錄樣本數、總容量、首次與重開時首批結果出現時間，確認掃描中能操作且單檔失敗不阻斷其他結果。不把三張示範圖的表現推論到大型收藏庫。

不重測 SHA-256 演算法、Raycast 預設快捷鍵機制或雲端服務如何選擇衝突版本。檢查後到寫入前仍有競爭風險，跨機離線衝突不保證無損。LINE、Windows、Google Chat 送出後的播放不在本輪證據範圍。若要變更驗收行為、替換真實依賴或降低證據要求，先說明影響並取得同意。

## 檢查點與接手位置

### S1.1｜`accepted`，A、B 與本片的 G 手測均通過

- **實作：** `package.json` 把 `gifFolder` 移到擴充套件設定。`src/library.ts` 逐步掃描並合併副本，`src/metadata.ts` 讀取或建立不覆寫的 JSON。`src/gifolio.tsx` 的 `LibraryGrid` 顯示結果；單一檔案沿用原生動作，多份副本由 `shareDuplicate` 在按鍵時核對內容，再以 `Clipboard.paste` 或 `Clipboard.copy` 分享可讀的原檔。使用者已在 Google Chat 輸入框確認兩種操作都能保留動畫。
- **A、B：** [整合測試](../tests/library.test.mts) 在 Node 22.23.4 執行，5 項通過，0 失敗、0 略過。`tsconfig.json` 將測試檔納入型別檢查。`npm run build`、`npx tsc --noEmit`、`npm run lint` 與 `eslint src tests` 通過。測試未使用個人收藏庫或系統剪貼簿。
- **G 已驗證：** 測試目錄有四個檔案，其中 `Work/laugh.gif` 和 `Cats/happy.gif` 都是 [Love.gif](../assets/demo/Love.gif) 的副本。使用者確認 Grid 顯示三張同時播放的 GIF，搜尋 `laugh`、`happy` 都找到同一張圖。唯讀核對三份 JSON 的檔名與三個不同的 SHA-256 一一對應，內容均可解析。
- **G 分享手測：** 兩份副本都存在時，直接貼上（`Enter`）與複製後貼上（`⌘Enter`、`⌘V`）均保留動畫。暫時移出 `Cats/happy.gif` 並重開指令後，使用者確認 Grid 仍顯示三張 GIF，搜尋 `happy` 無結果，搜尋 `laugh` 仍能找到剩餘副本並以 `Enter` 貼上播放。僅驗證 Google Chat 輸入框，未送出訊息。測試後已放回 `Cats/happy.gif`。
- **停止點：** S1.1 已驗收。

### S1.2｜`accepted`，驗收 C 通過

- **實作：** [LibraryGrid](../src/gifolio.tsx) 將 `environment.supportPath/hash-cache/` 傳給 [scanLibrary](../src/library.ts)。[本機快取](../src/hash-cache.ts) 以收藏庫絕對路徑的 SHA-256 命名 JSON，比對相對路徑、裝置、檔案編號、大小、修改時間與狀態變更時間。未命中時，計算前後的檔案狀態必須一致。取消掃描不發布部分結果到快取。
- **驗收 C：** [整合測試](../tests/library.test.mts) 用兩份相同的 GIF 驗證首次掃描計算 2 次、重開 0 次、替換一份後 1 次、清除快取後 2 次。重開能讀到外部修改的標籤，替換檔案不沿用舊標籤，清除快取後收藏與 Metadata 一致。
- **補充驗證：** 用不同 Node 程序掃描同一臨時目錄，重開命中快取。改動 GIF 調色盤並保留原大小與修改時間後，只有該檔重新計算。刻意截斷快取 JSON 後能重建，快取目錄無法建立時仍取得兩筆正確收藏。
- **檢查：** Node 22.23.4 執行 `npm test`，A、B、C 共 6 項通過，無失敗或略過。`npm run build`、`npx tsc --noEmit`、`npm run lint`、`eslint src tests` 與 Prettier 通過。
- **停止點：** 已確認本機 Raycast 開發版包含快取接線，尚未量測 Raycast 實機速度（S4.1 的 J）。S1.2 已驗收。

### S2.1｜`accepted`，驗收 D 與 Grid 實機操作通過

- **實作：** [搜尋規則](../src/search.ts) 只處理已合併的收藏。[LibraryGrid](../src/gifolio.tsx) 關閉 Raycast 的二次過濾，依搜尋文字與下拉選單顯示結果。最愛以星號標記，沒有 Metadata 時保留警告與檔名。已更新 [指令說明](../package.json)。
- **驗收 D：** [4 項單元測試](../tests/search.test.mts) 涵蓋名稱、標籤、多份副本檔名、跨欄位查詢、最愛交集、空結果與缺少 Metadata。Node 22.23.4 執行 `npm test`，A 至 D 共 10 項通過，無失敗或略過。`npm run build`、`npx tsc --noEmit`、`npm run lint`、`eslint src tests` 與 Prettier 通過。
- **補充驗證：** 沿用 S1.1 臨時目錄，備份後為兩筆收藏預置 Metadata。以 Node 串接掃描與搜尋，首次掃描及快取重開各通過 11 組查詢。
- **Raycast 實機驗證：** 使用者確認搜尋 `reaction` 時，`All GIFs` 顯示「比心」和 `Side Eye.gif`，切到 `Favorites` 只剩「比心」。在 `Favorites` 搜尋 `傻眼` 沒有結果，切回 `All GIFs` 後顯示 `Side Eye.gif`。
- **停止點：** S2.1 已驗收。

### S2.2｜`accepted`，驗收 E、G 通過

- **實作：** [usage.ts](../src/usage.ts) 以收藏庫絕對路徑與內容雜湊產生 `LocalStorage` 的鍵，使用毫秒時間戳。[LibraryGrid](../src/gifolio.tsx) 在空白查詢套用兩段排序。單檔與多份副本共用 `shareGIF`，按鍵後由 [findShareableFile](../src/library.ts) 選出內容相符的可讀檔案。找不到時顯示 `GIF Unavailable`，不呼叫剪貼簿。若剪貼簿操作失敗，顯示錯誤提示，不更新使用紀錄。
- **E：** [單元測試](../tests/usage.test.mts) 驗證最近使用與收藏時間的優先順序、缺少時間、更新一筆使用時間後的排序、瀏覽不修改輸入及跨收藏庫隔離。用固定使用時間搭配實際測試目錄，確認重掃與清除獨立測試快取後皆為 `Yay.gif`、`Side Eye.gif`、比心，Metadata 未改變。此項未呼叫 Raycast。
- **檢查：** Node 22.23.4 執行 `npm test`，A 至 E 共 12 項通過，無失敗或略過。`npm run build`、`npx tsc --noEmit`、`npm run lint`、`eslint src tests` 與 Prettier 通過。本機 Raycast 開發版已建置。
- **G 單檔分享：** 使用者確認 `Enter` 貼上 `Side Eye.gif` 後，重開指令時該圖排第一。再以 `⌘Enter` 複製 `Yay.gif`、按 `⌘V` 貼上，重開後依序為 `Yay.gif`、`Side Eye.gif`、比心。兩次在 Google Chat 輸入框都保留動畫。
- **G 快取重建與取消：** 暫時移出測試收藏庫的雜湊快取後，已確認 Raycast 重建四筆路徑與雜湊，內容與原快取一致。使用者確認重建後排序不變，選取「比心」按 `Esc` 離開再重開，排序也不變。
- **G 多份副本：** 使用者確認以 `⌘Enter` 複製「比心」後，重開指令時這筆收藏排第一。
- **G 發現的問題：** 載入後移走 `Side Eye.gif`，按 `⌘Enter` 時原生 `Action.CopyToClipboard` 在成功回呼前解析路徑失敗，Raycast 顯示 `ENOENT` 錯誤頁。已還原檔案，改用自訂 `Action` 包住原生剪貼簿操作。新增整合測試涵蓋掃描後移除、同路徑替換及改用可讀副本。修正後 13 項測試通過。
- **G 失效檔案重測：** 載入後再次移走 `Side Eye.gif`，使用者截圖顯示 `GIF Unavailable` 提示。已還原測試檔案並核對 SHA-256。使用者確認重開後 `Side Eye.gif` 仍排第三，複製失敗未使它提前。
- **G 修正後回歸：** 使用者確認改用 `shareGIF` 後，以 `Enter` 貼上 `Side Eye.gif`，再以 `⌘Enter` 複製 `Yay.gif` 並按 `⌘V` 貼上，兩張 GIF 都能在 Google Chat 輸入框播放。重開 `Search GIFs` 後依序為 `Yay.gif`、`Side Eye.gif`、比心。
- **停止點：** S2.2 已驗收。

### S3.1｜`accepted`，驗收 F 通過

- **實作：** [Grid](../src/gifolio.tsx) 保留貼上與複製的動作順序，新增 `Edit GIF` 和 `Show in Finder`。定位時重新核對副本。編輯結果按雜湊套用，避免掃描稍後找到其他副本時覆蓋新資料。[編輯表單](../src/edit-gif.tsx) 的名稱留白時回到檔名，標籤每行一個，勾選 `Add to Favorites` 即可加入最愛。
- **衝突處理：** [Metadata](../src/metadata.ts) 比對開啟表單時的原始位元組，內容不同或檔案消失時拒絕儲存。`Keep Editing` 保留草稿，`Reload` 讀取成功後才替換表單內容並更新 Grid。比對與重新命名之間仍有競爭風險。
- **F 自動驗證：** [3 項整合測試](../tests/metadata.test.mts) 驗證儲存後重讀三個欄位且保留 `createdAt`、外部修改但版本與時間不變時拒絕覆寫、移除 JSON 時拒絕重建。`npm test` 由基準 13 項增至 16 項，全部通過，無失敗或略過。`npm run build`、`npx tsc --noEmit`、`npm run lint`、`eslint src tests` 與 Prettier 通過。
- **F 編輯手測：** 使用者確認將 `Yay.gif` 改名為「好耶」並加入最愛後，搜尋「慶祝」、「開心」或 `Yay` 都能找到同一張圖，`Favorites` 顯示「比心」與「好耶」，重開後仍保留。核對 JSON 確認兩個標籤分開儲存、`favorite` 為 `true`、`createdAt` 未變。
- **F 定位手測：** 使用者確認對「比心」執行 `Show in Finder` 後，Finder 選取了現存副本 `Work/laugh.gif`。
- **F 衝突手測：** 編輯「好耶」期間，從外部修改測試 JSON。儲存時 Raycast 顯示衝突提示，磁碟內容仍與外部修改的版本逐位元組相同。重新載入後，使用者截圖顯示 Grid 名稱為「外部修改」，最愛星號仍在。測試結束後已還原「好耶」，並核對 JSON 與測試前的備份完全一致。
- **停止點：** S3.1 已驗收。

### S3.2｜`accepted`，H 通過，I 僅驗證本機可攜性

- **實作：** [指令設定](../package.json) 新增 [Save GIF](../src/save-gif.tsx)，與 [Search GIFs](../src/gifolio.tsx) 共用[收藏庫設定](../src/collection-folder.tsx)與[編輯表單](../src/edit-gif.tsx)。[匯入流程](../src/import-gif.ts) 比對現存副本，複製新內容前核對暫存檔雜湊，以排他方式建立目的檔。遇到同名檔案時從 `(2)` 起編號。若 JSON 無法建立或讀取，保留 GIF 與選檔結果，讓使用者重試。
- **H 自動驗證：** [5 項整合測試](../tests/import-gif.test.mts) 涵蓋來源與目的檔內容、移動改名後沿用編輯、同名不覆寫、JSON 寫入受阻後重試、損毀 JSON 保留，以及拒絕假 GIF 標頭和符號連結。另以本機暫存目錄確認只剩 JSON 時重新匯入會還原 GIF，JSON 與原始內容完全相同。
- **檢查：** Node 22.23.4 執行 `npm test`，由 16 項增至 21 項，全數通過。`npm run build`、`tsc --noEmit`、`npm run lint`（`ray lint`）、`eslint src tests` 與 Prettier 通過。Raycast 開發版已建置兩個指令。
- **I 本機可攜性：** 在臨時目錄 A 匯入兩張 GIF，為其中一張設定名稱、標籤與最愛。只複製收藏庫到 B，不帶 A 的快取。B 重掃後能按標籤找到同一張最愛，`createdAt` 與其他欄位均一致。以固定的 A 使用紀錄驗證 B 仍依收藏時間排序。這不是兩台 Mac 的同步驗證。
- **H 同名匯入手測：** 使用者確認匯入後進入編輯表單。核對 `Yay (2).gif` 與保留的來源檔 SHA-256 相同，新 JSON 已儲存名稱 `yay 2!`、標籤 `yayaya`，未加入最愛。原本 `Yay.gif` 的雜湊與「好耶」的收藏資訊均未變。
- **H 重複匯入手測：** 使用者確認已收藏提示符合預期。截圖顯示 `Edit GIF — Yay (2).gif` 載入既有名稱 `yay 2!`、標籤 `yayaya`，最愛未勾選。依 SHA-256 核對收藏庫，只有 `Yay (2).gif` 一份相符，沒有產生 `Yay (3).gif`，JSON 的收藏與修改時間均未變。
- **停止點：** 使用者目前沒有第二台 Mac，依測試契約以本機複製收藏庫驗證可攜性。S3.2 已驗收，兩台 Mac 的實際雲端同步仍列為未驗證。S4.1 尚未開始。

### S4.1｜`accepted`，驗收 J 通過

- **樣本：** 以三張示範 GIF 製作 1,000 份不同內容的動畫（每份 480 × 360、20 幀），分散在 10 個子目錄，共 160,172,077 位元組（約 152.75 MiB），另放入標頭無效的 `broken.gif`。此為合成樣本，不能代表使用者的實際收藏或雲端下載成本。
- **量測方式：** 在本機以 Node 22.23.4 執行三輪成對比較，取中位數。每輪用新的資料夾，首次沒有 JSON 與雜湊快取，重開時以另一個程序沿用兩者。原策略以 `scanLibrary` 重現首筆後等待 80 毫秒的發布方式，新策略直接量測 [scanGrid](../src/grid-scan.ts)。從開始掃描計時，首批回呼時按檔名搜尋並核對可分享的原檔。這些數字不包含 Raycast 啟動、讀取使用紀錄、畫面繪製或 GIF 解碼，不能當成使用者看到動畫的時間。

| 操作 | 原策略首批 | 新策略首批 | 新策略完成搜尋與檔案核對 | 新策略完成掃描 |
| ---- | ---------: | ---------: | -----------------------: | -------------: |
| 首次 |    85.3 ms |     8.5 ms |                   9.4 ms |       199.7 ms |
| 重開 |    83.5 ms |     5.5 ms |                   6.2 ms |        88.3 ms |

- **實作：** [Grid](../src/gifolio.tsx) 首批湊滿四列（12 筆）就先顯示，不必等滿 80 毫秒。未滿四列時仍會定時更新，掃描完成時補送剩餘結果。掃描中尚無結果時提示可以先搜尋；另區分尚無最愛、查無結果、空資料夾與目錄讀取失敗。依[掃描問題類型](../src/library.ts)區分略過的檔案和仍可按檔名使用的 GIF。更新[設定提示](../src/collection-folder.tsx)與[使用及備份說明](../README.md)。
- **J 程式驗證：** 每輪新策略都能在掃描完成前搜尋並核對首批檔案，最終取得 1,000 筆、略過 `broken.gif`。未呼叫剪貼簿。新增[整合測試](../tests/library.test.mts)，同時放入無效檔案、共用損毀 JSON 的兩份副本與正常 GIF，確認最後一批合併副本且分開回報兩種問題。`npm test` 由 21 項增至 22 項，全數通過。`npm run build`、`tsc --noEmit`、`npm run lint`（`ray lint`）、`eslint src tests` 與 Prettier 通過。
- **J 實機回報：** 使用者確認捲動順暢、搜尋 `0901` 找到 `Love-0901.gif`、提示略過 `broken.gif`，但開啟時疑似閃爍。macOS 拒絕讀取 Tracer 暫存影片，尚未逐格核對。
- **空白搜尋排序修正：** 原本每批都依使用紀錄和收藏時間重新排序，新載入的項目可能換掉前九張圖。現在短掃描完成就顯示最終排序，不固定等待 400 毫秒。若超過 400 毫秒，先依讀取順序追加結果，掃描完成再排序一次。輸入關鍵字可立即搜尋已收到的批次。上表的首批時間是資料可供搜尋的時間，不代表空白搜尋開始顯示縮圖的時間。
- **修正驗證：** 對已有 JSON 的 1,000 張測試圖，以同一批掃描結果比對兩種顯示策略。空雜湊快取及兩次重開時，前九張全部被換掉的次數分別從 4、2、1 次降為 0 次，最終前九張順序相同。空白搜尋首次提供顯示清單的時間為 276、98、77 毫秒，未含 Raycast 繪製。新增[回歸測試](../tests/usage.test.mts)涵蓋起始搜尋、慢速追加與完成排序。23 項測試、建置、型別、Lint 與格式檢查均通過。
- **J 修正後手測：** 使用者重測後回報閃爍「好很多」。已確認體感改善，尚未確認閃爍完全消失。
- **停止點：** 使用者確認改善後的顯示體驗可接受，S4.1 驗收通過。Gifolio MVP 全部 7 個切片已驗收。

## MVP 後續工作

- **S5.1 免終端機安裝（已驗證）：** 在 Mac 上以 Raycast 的 `Import Extension` 匯入解壓縮後的預編譯版本，未執行開發指令即可開啟並瀏覽三張 GIF。尚未在沒有 Node.js 的 Mac 上驗證。
- **S5.2 統一命名（`accepted`）：** 將收藏資訊路徑、設定提示與文件統一為 `Gifolio/metadata/`。驗收 K：掃描與匯入時沿用舊收藏資訊，不覆寫既有新檔，不搬動 GIF。實作範圍為 `src/metadata.ts`、`src/library.ts`、`src/save-gif.tsx`、`package.json` 及相關測試與文件。
- **K 驗證：** [掃描測試](../tests/library.test.mts)確認舊檔原樣保留、略過新舊專用目錄且不沿用符號連結；[匯入測試](../tests/import-gif.test.mts)確認只剩舊 JSON 時可還原，編輯後再匯入以新檔為準。26 項測試、`npm run build`、`tsc --noEmit`、`ray lint`、`eslint src tests` 與 Prettier 通過。使用者在 `Search GIFs` 開啟舊版測試收藏庫，確認「比心」出現在 `Favorites`，搜尋標籤「舊收藏」也能找到。新舊兩份 JSON 均與原始測試資料逐位元組一致，收藏與修改時間未變。
- **品牌與 Icon（延後）：** 已另請人設計，待設計稿交付後再整合，不列入 S5.2 驗收。

## S5.3 自動檢查與發布

**狀態：計畫與驗收條件 L–P 已核准，S5.3.1、S5.3.2 已驗收。** 目標是讓平常的提交只執行檢查，準備分享時才推送版本標籤。朋友下載 `Gifolio.zip` 後，能依照 [README](../README.md) 匯入 Raycast，不必執行開發指令。

### 已確認的發布規則

- **版本只看 Git Tag。** 不在 [package.json](../package.json) 維護第二份版本號。推送 `v1.0.0` 這類正式版標籤才更新 Latest；`v1.0.0-beta.1`、`v1.0.0-rc.1` 發布為 Pre-release，不變更 Latest。其他格式不發布，已發布的版本不覆寫。
- **每版都附上 `Gifolio.zip`。** 正式版發布後才在 README 加入固定下載網址 `https://github.com/rainlay/gifolio/releases/latest/download/Gifolio.zip`。在此之前從指定的測試版頁面下載，不把 GitHub 的原始碼 ZIP 當成安裝包。
- **從 Git 提交產生 Release Notes。** 依 Gitmoji 後的 Conventional Commit 類型分類，支援有或沒有 scope 的標題。`feat` → Features、`fix` → Bug Fixes、`perf` → Performance、`refactor` → Improvements、`docs` → Documentation。略過 `chore`、`ci`、`test` 與合併提交，不依賴 PR。
- **正式版涵蓋上一個正式版之後的變更**，不因中間發布過測試版而漏列。首版沒有前一個正式版時，從歷史起點算到目標標籤。測試版只列上次同系列測試版之後的變更；若是該系列首個測試版，沿用正式版的起算方式。

### 切片與驗收條件

依序執行，每片驗收後停止。提交、推送、建立標籤與公開發布都須另經確認。

#### S5.3.1｜CI：在乾淨環境檢查提交（L）

**狀態：`accepted`。** 本片只新增 CI 工作流程並更新本計畫，不改產品程式、測試或相依套件，不打包或發布。

- **範圍：** 新增 [CI 工作流程](../.github/workflows/ci.yml)。推送至 `main` 或 PR 以 `main` 為目標時觸發，也可由後續發布流程呼叫。使用 `macos-latest`、Node.js 22、npm 快取與 `contents: read`，不建立 Release。
- **執行順序：** `npm ci` → `npm run build` → `npx tsc --noEmit` → `npm run lint` → `npm test`。先建置，因為 [tsconfig.json](../tsconfig.json) 包含 Raycast 產生的 `raycast-env.d.ts`，乾淨的工作目錄沒有這份檔案。沿用現有測試，不要求 Runner 開啟 Raycast 圖形介面。
- **L｜GitHub Actions：** 核對事件與權限設定，取得實際執行連結、提交 SHA 和各步驟結果。確認兩個指令都能建置、測試全數通過，且任一步失敗時工作不會回報成功。只跑本機檢查不算完成；未實際觸發的事件須註明。

**L｜驗證紀錄（已驗收）**

- 在 macOS 以 `ce6d5f4` 的追蹤檔案加上本片變更建立乾淨副本，使用獨立的 `HOME`、Node.js 22.23.4 與 npm 10.9.9。上述五個步驟都回傳 0。建置產生 `gifolio.js`、`save-gif.js` 和 `raycast-env.d.ts`；測試 26 項通過，0 項失敗或略過。
- `actionlint` 1.7.9 檢查通過。各步驟獨立執行，未設定 `continue-on-error`。在暫存副本分別加入語法錯誤與格式錯誤，確認 `npm run build` 回傳 1、`npm run lint` 回傳 2。
- **GitHub Actions：** [提交 `cc50ac3`](https://github.com/rainlay/gifolio/commit/cc50ac34b73e1c089d959663730f7ee0a1e0fcca) 推送至 `main` 後，[首次執行](https://github.com/rainlay/gifolio/actions/runs/50485243367)成功。[`check` 工作](https://github.com/rainlay/gifolio/actions/runs/50485243367/job/155775741112)在 `macos-latest` 上完成，`npm ci`、`npm run build`、`npx tsc --noEmit`、`npm run lint` 和 `npm test` 均為 `success`。公開 API 不允許下載完整日誌（HTTP 403），因此測試項數以本機紀錄為準。
- **未驗證：** 本次只觸發 `push`，未建立 PR 或呼叫端工作流程，故 `pull_request`、`workflow_call` 僅核對設定。未推送刻意失敗的提交，失敗處理僅有本機驗證與工作流程設定作為依據。

#### S5.3.2｜在本機產生安裝包與版本說明（M、N）

**狀態：`accepted`。** 只新增下列兩支腳本與版本說明測試，並更新本計畫。不修改產品、建立專案標籤、上傳附件或操作 Raycast 安裝。

- **M｜安裝包整合：** `scripts/package-release.mjs` 使用專案安裝的 [Raycast CLI](https://developers.raycast.com/information/developer-tools/cli) 執行 `ray bundle`，在暫存目錄整理成 `Gifolio.zip`。重新解壓成品，確認只有一層 `Gifolio/`，內含 `package.json`、`plugin.json`、`gifolio.js`、`save-gif.js` 和 `assets/extension-icon.png`。核對指令與圖示指向實際檔案；缺件即失敗。排除原始碼、測試、`node_modules/`、Source Maps、示範 GIF 與本機絕對路徑。精簡版能否匯入由 P 實機驗證。
- **N｜版本說明：** `scripts/generate-release-notes.mjs` 讀取目標標籤可追溯的歷史。`tests/release-notes.test.mts` 沿用 `node:test`，用固定提交標題驗證分類與排除規則，用臨時 Git 儲存庫驗證首版、測試版及跨測試版的正式版範圍。例：在 `v1.0.0` 後新增功能，發布 `v1.1.0-beta.1` 後再修錯，`v1.1.0` 應同時列出功能與修正，各一次。不得改動專案的真實標籤。

**本機執行方式**

- [打包腳本](../scripts/package-release.mjs)：`node scripts/package-release.mjs <輸出目錄>`。使用專案的 Raycast CLI 和系統的 `zip`、`unzip`。驗證完成後才將 `Gifolio.zip` 複製到指定目錄，不覆寫同名檔案。
- [版本說明腳本](../scripts/generate-release-notes.mjs)：`node scripts/generate-release-notes.mjs <版本標籤>`。在有完整歷史與標籤的儲存庫中執行，將 Markdown 寫到標準輸出。目標標籤必須已存在；腳本不會建立標籤。`beta`、`rc` 以相同的主版號、次版號與修訂號視為同系列。

**M、N｜本機驗證紀錄（已驗收）**

- **M：** `Gifolio.zip` 共 94,636 位元組。解壓後只有上述五個檔案，內容均與 `.rayext` 中的對應檔案逐位元組相同。另以暫存副本模擬缺少 `save-gif.js`、空白 `plugin.json`、指令或圖示指向不存在的檔案，以及 JavaScript 含本機路徑，五種情況都回傳非零結束碼，未交付 ZIP。
- **N：** [版本說明測試](../tests/release-notes.test.mts)涵蓋分類、排除合併與維護提交、首版、跨測試版的正式版，以及其他系列和分支的標籤。另在 `cc50ac3` 的獨立本機副本預覽 `v1.0.0-beta.1` 與 `v1.0.0`，兩者都列出 2 項 Features、1 項 Documentation。淺層複製的儲存庫會遭拒，避免漏列歷史。專案本身未新增標籤。
- **回歸檢查：** Node.js 22.23.4，`npm ci`、`npm run build`、`npx tsc --noEmit`、`npm run lint` 通過。`npm test` 由 26 項增至 29 項，全部通過，0 項略過。
- **交付：** [提交 `b12a903`](https://github.com/rainlay/gifolio/commit/b12a903510a27418f645241fdae66e6c617287ce) 已推送至 `main`，[CI 五個步驟均通過](https://github.com/rainlay/gifolio/actions/runs/50612304613)。未上傳 ZIP。實機匯入與同 ID 更新留待 P 驗證。

#### S5.3.3｜由版本標籤發布 GitHub Release（O）

**狀態：`in_progress`。** 已核准推送本片變更，並在 `main` 的 CI 通過後推送 `v1.0.0-beta.1`，公開第一個測試版。不發布正式版，也不操作 Raycast 安裝。

- **範圍：** 新增[發布工作流程](../.github/workflows/release.yml)。驗證標籤後，針對標籤指向的提交重跑 L，取得完整歷史與標籤，執行 M、N。將已驗證的 ZIP 與版本說明交給發布 Job，不在發布時重新建置。
- **權限與失敗處理：** 只有發布 Job 可用內建 `GITHUB_TOKEN` 的 `contents: write`，透過 GitHub CLI 建立 Release。檢查失敗不發布；先以草稿上傳並核對附件，成功後才公開。若上傳中斷，保留草稿供檢查，不自動刪除或覆寫同版內容。參考 [GitHub Actions 權限設定](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#permissions)。
- **O｜發布驗證：** 先在本機驗證正式版、`beta`、`rc` 與無效標籤的判定。取得同意後才推送 `v1.0.0-beta.1`。核對 GitHub Release 的提交、Pre-release 標記、版本說明與附件，下載後比對 ZIP 的 SHA-256。確認 Latest 仍指向原正式版；若尚無正式版，確認測試版未成為 Latest。重跑不得替換已發布附件。正式版的 Latest 與固定下載網址留待首次正式發布驗證。

**O｜本機驗證紀錄（尚未驗收）**

- **觸發與檢查：** 只處理新建且以 `v` 開頭的標籤。`validate` 判定版本格式後，`ci` 呼叫既有 CI。`package` 取得完整歷史，核對標籤、工作目錄和事件指向同一提交，再產生 ZIP 與版本說明。`publish` 依本次上傳的 Artifact ID 下載成品，不簽出或執行專案程式。
- **標籤與打包：** 從工作流程取出 Bash 指令在本機執行，正式版、`beta`、`rc` 及無效格式共 20 個案例通過。在 `b12a903` 的獨立副本建立測試標籤，`npm ci`、打包、ZIP 完整性檢查及版本說明產生均通過。標籤指向其他提交時，打包前即停止。
- **模擬發布：** 在本機以模擬的 `gh` 回應執行發布指令，10 個案例通過。正式版要求更新 Latest，`beta`、`rc` 不更新。版本已存在、標籤不存在或查詢失敗時未寫入；上傳中斷、摘要不符、附件名稱錯誤或標籤移動時，未送出公開或刪除草稿的請求。
- **回歸檢查：** `actionlint` 1.7.9、Prettier、`npm run build`、`npx tsc --noEmit`、`npm run lint` 通過。`npm test` 29 項通過，0 項失敗或略過。
- **遠端驗證基準：** 發布前沒有版本標籤或公開 Release，GitHub 的 Latest API 回傳 HTTP 404。發布後須核對跨工作傳遞成品、實際 GitHub 權限、附件下載比對、Latest 與重跑保護。

#### S5.3.4｜從朋友拿到的 ZIP 驗證安裝與更新（P）

- **首次安裝：** 使用隔離的 Raycast 測試環境與臨時收藏庫，從 GitHub 下載實際附件，依 README 解壓並匯入，不執行 npm 指令。確認 `Search GIFs` 能瀏覽、搜尋及播放，`Save GIF` 能匯入。S5.1 用的是另一個測試版識別碼，不能取代這次驗證。
- **更新：** 準備兩個可辨識、擴充套件 ID 相同的版本。先設定 `GIF Folder`、編輯最愛並建立最近使用紀錄，再匯入新版。確認執行的是新版，分別記錄設定、最近使用順序及收藏庫 JSON 是否保留。若無法隔離現有開發版或缺少第二個版本，暫停該項驗證，不覆蓋日常使用的安裝。
- **交付：** 依實測更新 README 的安裝與手動更新步驟，註明需重新設定或尚未驗證的項目。沒有在未安裝 Node.js 的 Mac 上測試前，只承諾操作不需要終端機。

### 交付界線

S5.3 不含自動更新、Raycast Store 上架、Windows 驗證或重新設計品牌。`v1.0.0` 等品牌與 Icon 整合、安裝及更新驗收完成後，再由使用者決定何時發布。目前接手位置為 S5.3.3（O），本次發布授權僅限 `v1.0.0-beta.1`。驗收前不進入 S5.3.4。

## 後續切片交接規則

- **開始時：** 只展開獲授權的一片，記錄範圍、排除項目、檔案邊界、驗證代號與接手位置，再標記 `in_progress`。
- **交付時：** 記錄變更檔案、相關測試結果、`npm run build`、`npx tsc --noEmit`、`npm run lint` 與必要手測證據。列出阻礙、未驗證項目及下一個接手位置後停止。待使用者確認才標記 `accepted`；有缺口就留在原片修正，不自行啟動下一片。
