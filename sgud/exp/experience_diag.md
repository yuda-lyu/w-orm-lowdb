# 累積經驗:診斷輸出與遮罩

本檔為 `experience.md` 之分冊(2026-12-30 起,只搬移),總說明與索引見該檔.內文之「本檔」「上節」「下表」等為拆分前之說法,所引之條號與節依索引找到所在之檔.

## 診斷輸出單一出口(第 153 項,R-DIAG-01)(2026-10-28,lowdb-run01)

- 與 w-serv-orm 1.1.20、w-orm-reladb 1.1.16 同一介面(`opt.logDetail`、`opt.funLog(label, safe, detail)`),**各套件自行實作**;本套件由 w-orm-reladb 之 `src/getDiag.mjs` 精簡派生(去掉 SQL、`PRAGMA key`、`maskUrl`、`sequelize` 專屬之 `original.code`/`parent.code`、單引號加倍形式).
- **先量站點再動手**: lowdb 只有 2 個實際執行之 console 站點(訂閱函數拋錯),底層 `lowdb`/`steno`/`mingo`/`eventemitter3` 皆無日誌;不必為「與 reladb 對稱」硬造其他站點.連線字串在本套件是檔案路徑,無帳密,故以 `opt.url` 原值與 `path.resolve(url)` 當秘密,不另寫 `maskUrl`(建構函式錯誤訊息本即固定詞彙).
- **`logDetail` 要還原「舊格式」須實測 `util.format` 逐字相同,不能只看有沒有標籤**: reladb 的 `new Error()` 副本在 `TypeError`、`RangeError`、自訂 Error 類別時,`util.inspect` 首行變 `Error [TypeError]: …` 或 `Error: …`(修前 `TypeError: …`、`SubErr [Error]: …`).原因是 `inspect` 的 `improveStack` 看 **`constructor.name`** 與 `err.name`.解法: 副本之原型設為 `Error.prototype` 之子物件、只帶一個 `constructor`(名稱同原建構子,只讀自有資料屬性),`instanceof Error` 仍真且不沿用使用端原型.探測腳本比對 `util.format(原值)` 與 `util.format(cpMask(原值))`,修前 7 項差異、修後 2 項(非 Error 類別實例、原型為 null 之錯誤,文件化).**此點 reladb 外審(F18)只抓到「標籤」,未抓到子類別首行**,日後同型套件宜一併檢查.
- **回傳契約 golden 要用「修改前 HEAD 程式」產生**: `tmp/…/genGolden.mjs <HEAD 副本> <輸出>`,情境用固定主鍵(避免 `genIDSeq` 隨機),並納入失敗操作(重複主鍵、非法條件、範圍外 Date、孤立代理主鍵、`del` 空 id);golden 內若出現本機路徑則產生腳本拒絕寫出.訂閱函數拋錯之 console 行數(17)與首行也一併凍結,供 `logDetail` 對照.
- **修前紅的做法**: 修前版 `WOrmLowdb.mjs` 放 `tmp/…/red/src/`,測試複製到 `red/test/`,以 `runIn.mjs`(`spawnSync(cmd, args, { cwd })`)在副本根執行 mocha(測試讀 `./src`、`./test/tools` 相對於工作目錄;守門 hook 禁 `cd`).Node 的裸引用會自 `tmp/…/red/` 向上解析到 repo 根 `node_modules`,不需複製套件.
- **變異腳本**: 以字串取代施加變異並要求 `from` 恰出現 1 次(0 次=未套用,>1 次=不明確),先正規化 `\r\n`(本 repo 檔案皆 CRLF).初跑 `G16`(單引號加倍)存活 → 該形式屬 SQL 專屬,刪碼而非補測;`W10` 因寫錯檔案名而「未套用」,屬變異腳本自身之錯,以「未套用數」欄位才看得出來.
- **外審**: terra 於派工探測即回 `You've hit your usage limit … try again at 10:56 AM`(stderr),依任務書遞補改派 Argon(`agy` `gemini-4-argon-high`、`skipPermissions: true`、`addDirs` 只含審查夾;參考實作副本放審查包 `pkg/ref/` 而非開放其他 repo 目錄);審查包只放本次改動檔與副本,提示詞以功能正確性措辭並要求探測限 `work/` 副本.
- **外審實況與教訓**(lowdb-run01): 第 1 輪 Argon 12 條多屬「首版自審沒想到的形態」——steno 寫檔暫存檔 `.<檔名>.tmp`(真實寫檔失敗時系統錯誤訊息帶它,而 `opt.url` 與 `path.resolve(url)` 都不含它)、Proxy 使原型鏈走訪無窮迴圈、預設摘要的 `code` 欄位取自一般物件、陣列附加鍵與 `new String` 包裝物件、`byteLength` 可被覆寫;**遮罩清單要從「該路徑會經過哪些底層模組」推導,不能只列使用端傳入的字串**.一輪外審耗盡 Argon 週額度 99%,第 2 輪只能改派 agy-flash(它仍找到 5 條,含一個假陽性測試與陣列索引上限),**複審前先以 `quota-agy.mjs` 看額度,重大改寫後的複審優先排在 terra 額度恢復後**.
- **`util.types` 可用**: rollup 對 Node 內建模組不要求列入 external(`rollupFiles` 文件明載「Node內建模組除外」,實建置僅警告 `output.globals` 未命名 `util`),reladb 首版因誤以為不可用而棄用 `util.types`,致無法安全辨識 Proxy/包裝物件/二進位內部槽;本套件改用後與 w-serv-orm 一致.不用 `instanceof`(會觸發原型鏈上 Proxy 的 trap)是同一道理.
- **假陽性測試的辨認法**: 把「被測分支整個拿掉」做成變異;thenable 測試曾因 reject promise 在 `then` 內才建立而對「移除 thenable 分支」仍全綠.凡「應被吞下的 rejection」測試,promise 須在被測呼叫**之前**建立,並斷言 `then` 確被呼叫.
- **等價變異要明示**: 放一個確定等價的變異(如多一個 microtask)確認變異腳本能報「存活」,並在報告註記,不要把它當缺口去補測.
- 本輪探針/變異/golden 產生腳本已另行備份,不隨本套件發布(`genGolden.mjs`、`mutate.mjs`、`mutate2.mjs`、`probeFmt.mjs`、`buildDist.mjs`、`demo.mjs`、`runIn.mjs`、`listLinks.mjs`、`verifyRound2.mjs`),本機 `./tmp/` 已清除.
- **Edit/Write 工具在本 repo 皆保持 CRLF**(`grep -c $'\r$'` 全檔等於行數);勿以腳本改檔造成混合換行.
- 作業: 守門 hook 禁 `cd`、heredoc、`node -e` 寫檔;`node -e` 僅用於讀取(JSON 摘要).

## 診斷與遮罩遷移至 wsemi 共用實作(第 161 項,mig-lowdb)(2026-10-29)

- **迴避的坑:不得自行補遮罩邏輯**.遷移時唯一新增之判斷是「哪些 reject 是外來值、哪些是套件固定詞彙」,以 module 層 `WeakSet`(`mkErr` 登錄、`isOwnErr` 判定)解,不讀錯誤物件任何屬性(Proxy 亦安全);所有遮罩仍經 `diag.err`/`diag.mask`.catch 站點內同時會收到自身 `throw`(固定詞彙)與外來值,不能一律包 `diag.err`,否則含憑證樣式之鍵名/主鍵(如 `password=…`)會被誤遮.
- **lowdb 之 reject 清單為空**:儲存路徑以 `paths` 宣告只入 detail 清單(Q3 對外錯誤值不遮路徑),故 `diag.err` 在本套件只靠樣式規則(網址帳密、`password=`/`token=`/`"password":` 鍵值對、Bearer)生效.測試探針須用樣式型憑證,不能用「登錄的密碼」(語料之 `ctx.sec.password` 無法登錄於 lowdb).
- **真實外來錯誤源**(不 mock):① 損毀之資料庫檔使 `lowdb.read()` 拋 `SyntaxError`,V8 訊息在內容 ≤ 約 20 字元時整段帶出(`Unexpected token 'p', "password=… }" is not valid JSON`),可一次打到整批 7 站;**測試須先自檢前提**(`JSON.parse` 該內容之訊息含憑證),以免他版 Node 訊息格式改變而空轉.② 逐筆站:del 用「原型上可列舉存取器 `id`」(`get(v,'id')` 首讀即拋);save 用「合併階段才拋」之存取器——getter 內以 `new Error().stack.indexOf('merge')` 判斷呼叫端為 lodash `merge`,避免依賴讀取次數.
- **語料 wire 案怎麼接**:語料以 `ctx.sec.password` 當秘密,lowdb 之秘密是檔案路徑,故令 `ctx.sec.password = 一個不存在之相對 url`(`zzWireQ9x7Kd/zzDbQ9fileK`,從不讀寫)並由 `select({ $foo: 1 })` 觸發 error 訂閱函數(`procFind` 在讀檔前拒收,零磁碟存取)再拋 `make(ctx)` 之值,取 funLog 之 detail 給 `verify`.**不要用 repo 內真實路徑當「密碼」**:語料以 5 字元窗比對,含本機路徑之堆疊行會與路徑片段誤報洩漏.新增之 wire 案未登錄於處置表時,第一個測試判紅(強迫逐案處置).
- **wire 案處置表紅燈時以失敗訊息之差集為準**(orm233,wsemi 1.9.36: 派工說新增 A11,實際差集為 A11、C14、U22 三案,語料 wire 案共 23): 判定是否適用須追診斷輸出路徑——查 `src` 的 import(只有 `getDiag`、`getDiagSecrets`)與 wsemi `getDiag.mjs`、`getDiagSecrets.mjs` 之 import 皆不含 `genDiagFunLog`,再看本套件 `getDiag(opt, {…})` 之宣告(有 `paths`、`safeKeys`;無 `codes`、`types`、`conns`),不只 Grep `src` 有無字樣.處置表測試內寫死之案數(`20`)與 `na` 計數須同步改.
- **fail-closed 之外顯影響**:`diag.err` 對「自有存取器屬性之物件」回副本(`{ message: '[Getter/Setter]' }`),使 `unit-write-pre-error` 之「拋出 `{ get message() { throw } }` → reject 為拋出者本身、事件訊息 `unknown error`」型不再成立(getter 不被執行是改善);該案期望依新規則更新並載入 README/帳本,不是放寬.
- **logDetail 之 util.inspect 差異**:wsemi 副本不沿用使用端原型,`class MyErr extends Error {}` 之副本 `name` 屬性保留為 `MyErr`,但 `util.inspect` 依 `constructor.name` 顯示 `Error: …`(第 153 項自製版曾以子原型保留);屬規格明定之取捨(副本原型一律內建),已入 README 與接線測試,**未**當作 wsemi 缺陷.
- **變異腳本**:`mocha --reporter json --reporter-option output=<檔>` 取失敗標題,以標題前綴 `[靜態]` 分開計「行為測試殺死」與「靜態盤點殺死」;每變異用「`from` 恰出現 1 次」之取代並要求原始碼確有變動.等價變異(`procPk` 之固定訊息不含資料)僅靜態盤點抓到,於報告明示.
- **打包驗證**:以 `toolg/gDistRollup.mjs` 同設定建到 tmp 並實跑 UMD(insert、change 訂閱函數拋錯之 funLog、損毀檔之 reject 遮罩);wsemi 之診斷模組不含靜態 Node 內建 import,UMD 內唯一之 `require("util")` 來自 lodash 之 `nodeUtil`.
- 測試鎖等待:本機常有他套件持鎖,單次 `--lock` 等 1.5–2 分鐘,合併成少次執行(變異腳本內部串行跑 27 變體 + 基準,一次 33 秒).
- 本輪探針/變異/建置腳本另行備份,不隨本套件發布,本機 `./tmp/mig-lowdb/` 已清除.
