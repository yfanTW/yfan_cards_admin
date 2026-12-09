# Checklist 手機管理

用手機直接管理球員卡 checklist 網站的資料。這是一個純前端網頁，透過 GitHub API 直接讀寫網站 repo（`yfanTW/yfan_cards`）的 `data/` 資料夾，不需要另外架伺服器。

每次按「🚀 發布」會產生一個 commit，GitHub Pages 約 1～2 分鐘後自動更新網站。

## 第 1 階段功能

- 選產品 → 搜尋卡號、球員或球隊 → 依子系列篩選（★ 表示這個子系列有追蹤 Pulled）
- 在清單上直接點右邊的方框，切換「已抽出」
- 點卡片可以編輯：球員、球隊、RC、1st（產品有開才會出現）、已抽出、Tags、備註
- 參考圖片：可以拍照或從相簿選圖，手機會先把圖縮到最長邊 1400px（WebP，舊版 iOS 會改用 JPEG）再上傳；也可以移除圖片
- 「待發布」清單：列出每張卡改了什麼，可以單張復原，或寫好 commit 說明一次發布

資料欄位和電腦版 `card-checklist-admin` 完全相同，兩邊可以混著用。

## 安全設計

- Token 只存在這支手機的瀏覽器（localStorage），不會寫進程式碼，也不會傳給 GitHub 以外的任何地方。
- 建議使用 fine-grained token，權限只開「網站 repo 的 Contents 讀寫」，並設定到期日。
- 這個網頁本身是公開的，但沒有 token 就什麼都不能做。手機遺失時，到 GitHub 撤銷那把 token 即可。
- 修改是以「每張卡的差異」記錄，發布時會重新讀取 GitHub 上最新的資料再套用。如果電腦版剛好也發布了新的變更，會自動重試，不會覆蓋掉別人的修改。
- 還沒發布就關掉頁面時，瀏覽器會先跳出提醒。待發布的變更（包括照片）只存在記憶體裡。

## 設定步驟

### 1. 建立 GitHub token（約 3 分鐘）

1. GitHub → 右上角頭像 → **Settings** → 最下面 **Developer settings** → **Personal access tokens** → **Fine-grained tokens** → **Generate new token**
2. Token name 填 `checklist-mobile`，Expiration 選 90 天或 1 年
3. Repository access 選 **Only select repositories**，然後只勾 `yfanTW/yfan_cards`
4. Repository permissions → **Contents** 選 **Read and write**（Metadata 會自動變成 Read-only）
5. 按 **Generate token**，複製 `github_pat_…`。這串只會顯示一次。

### 2. 把這個 repo 放上 GitHub Pages

1. 在 GitHub 建立新 repo，例如 `yfan_cards_admin`。Public 才能免費使用 Pages。
2. 推送這個資料夾：
   ```
   git remote add origin https://github.com/yfanTW/yfan_cards_admin.git
   git push -u origin main
   ```
3. 到 repo 的 **Settings** → **Pages** → Source 選 **Deploy from a branch**，Branch 選 `main`、資料夾選 `/ (root)`，按 Save。
4. 約 1 分鐘後，網址會是 `https://yfantw.github.io/yfan_cards_admin/`。

### 3. 在手機上使用

1. 用手機打開上面的網址，iPhone 建議用 Safari →「分享」→「加入主畫面」，用起來就像 App。
2. 第一次打開會出現「連接 GitHub」：Repo 填 `yfanTW/yfan_cards`，Branch 填 `main`，再貼上 token，然後按「連接」。
3. 之後點右上角的 ⚙ 可以更換或移除 token。

## 檔案

| 檔案 | 用途 |
|---|---|
| `index.html` | 畫面 |
| `app.js` | 產品和卡片清單、編輯、圖片、發布 |
| `github.js` | GitHub API：讀取檔案；把多個檔案寫成一個 commit，分支已被別人更新時會拒絕寫入 |
| `app.css` | 樣式 |

## 之後的階段

- 第 2 階段：讀取通報（Apps Script）清單，一鍵把卡片標成已抽出並附上通報裡的圖片
- 第 3 階段：新增或刪除卡片、產品設定、排序、產品圖片、球隊顏色、存檔前的資料檢查
