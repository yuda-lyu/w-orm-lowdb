# 規則帳本:字串良構

本檔為 `rulebook.md` 之分冊(2026-12-30 起,只搬移),總說明與索引見該檔.內文之「本檔」「上節」「下表」等為拆分前之說法,所引之條號與節依索引找到所在之檔.

## R-ORMSTR-01 字串良構:主鍵、寫入資料、opt 不得含孤立代理字元(主鍵並不得含 NUL)

- 狀態: 已套(2026-10-20,第 66 項批 1c,以 w-orm-lmdb 為範本).依據: dspec `dspec/w-orm系列條件語法支援盤點.md`〈一之三〉9.(使用者裁示 D1 全系列一律拒收含能保真之 lowdb/level、D2、D4;主控裁示 D3、D5–D8);審計 `主控任務 20261020172106 之run01-系列審計回應.md` §5.2、§6.2(1c 列);wsemi 帳本 R-ORMSTR-01(wsemi ≥ 1.9.24);批 1 共通要求;建議檔 `建議w-orm-lowdb修正.md`;報告 `主控任務 20261020172106 之批1-lmdb-level-lowdb-修正報告.md`.
- 重現用工具腳本(修前紅 `run-pre.mjs <src檔> <repo根>`、變異 `mutate-generic.mjs <repo根> lowdb`、`analyze.mjs`)本機 `./tmp/` 已於結案時清除,備份於 `主控任務 20261020172106 之批1-evidence/lmdb/tools/`(lowdb 之變異結果與修前紅清單於 `…\批1-evidence\lowdb\`).
- **性質**: lowdb 以 JSON 檔存放,孤立代理字元(`\ud800` 轉義)於鍵、值、比較三者皆**保真、無碰撞**(審計: 碰撞 0,全系列唯一能完整保真者),故本批**不修缺陷,價值在系列一致**(同一應用經 w-serv-orm 換後端時,資料行為不因後端而異;條件側 `cvOrmFind` 本即不分能力一律拒收孤立代理,使保真之值亦無法以條件查詢);行為變更為「原照存者現拒收」.
- 單一擁有者: wsemi `chkOrmStr`、`chkOrmData`、案例表 `_cvOrmStrCases`;本套件接線(行號 2026-10-20,以函數名 Grep 定位): `getLoc`(建構,在 `src/chkStoreOpt.mjs`,R-STOREOPT-01;`url` 為檔案路徑,`db`/`cl` 為 JSON 內之鍵 `<db>:<cl>`,三者一律檢)、`chkPk`(`:395`)、`getWellFormedMsg`(`:409`)、`procWellFormed`(`:422`)、`selectByPkCore`(`:575`)、`insertCore`(`:673`)、`insertBulkCore`(`:804`)、`saveCore` 之 `msgs`(`:914`)與合併路徑 `vIn`(`:957`)、`delCore`(`:1142`).
- 規則: 與 w-orm-lmdb、w-orm-level 同(範圍、處置、訊息、去回顯、批次索引、不隨 `autoGenPk`、順序 `procPk` → `chkDataDate` → `procWellFormed`、`isClosed` 先於一切)；本套件差異:
  1. **複製時點**: 同 level.**呼叫當下同步複製**(統一規格 T12;2026-12-27,oa1681b): 入口外殼於回傳 Promise 之前以 `insertIn`、`saveIn`、`rowsIn` 讀取選項並複製 `data`,其後之檢核與寫入皆只用該複本,呼叫返回後改動輸入者(含 `Buffer` 之內容)不影響該次操作;`select`、`delAll` 之 `find` 由 `procFind` 於呼叫當下複製.讀取時之拋錯由 `takeIn` 留存,輪到時於 Core 之 `try` 內重拋(R-WRITE-ERR-01 規則 1),故拒絕之時點與先前各次呼叫之事件次序不變.複製函數為三套件同一份之 `cloneRows.mjs`.**不複製者**: `Error`、`URL`、帶自訂 `Symbol.toStringTag` 之物件沿用原物件,寫入時才讀其內容(README 載明).
  2. **`save` 更新既有列之路徑**: 取 `vIn`(`v` 之自有可列舉欄位去除值為 `undefined` 者)並以之寫入,**不檢核現值 `vv`**——舊列保真留存之孤立代理不得使對該列之無關更新被拒(回歸測試釘住).**入口檢核所見即寫入之值(R-OWNDATA-01),寫入前不再檢核一次(2026-12-28).**
  3. **被拒之寫入不落盤**: 整批 reject/逐筆 `ok:0` 之檢核發生於 `readData` 與寫檔之前,檔案位元組不變,不產生孤立轉義(測試以前後檔案文字全等斷言).
  4. **既有資料(D8)**: lowdb 保真,舊列(孤立 id 或值)仍在檔內,`select` 讀得到;檢出 `(await wo.select()).filter((r) => typeof r.id === 'string' && !r.id.isWellFormed())`;因孤立 `id` 已不可作為 `del`/`selectByPk` 之參數,清除須依他欄之 `delAll({ 欄: 值 })`、`delAll()` 或改檔(列只有 `id` 欄者僅能 `delAll()`/改檔,README 載明);**主鍵含 NUL 之舊列**(原可保真存入)亦不可由主鍵定址,其 `id` 良構故 `isWellFormed` 檢出法不涵蓋(改以 `r.id.includes('\u0000')`),清除同樣須依他欄、`delAll()` 或改檔(測試以直接寫檔造 NUL 舊列釘住,外審 minimax#2).
- 盤點指令: Grep `src/WOrmLowdb.mjs` 搜 `chkOrmStr\(|chkOrmData\(|chkPk\(|getLoc\(|procWellFormed\(|getWellFormedMsg\(`,預期 `chkOrmStr(` 1 處(`chkPk`;另 `src/chkStoreOpt.mjs` 1 處)、`getLoc(` 3 處呼叫、`chkOrmData(` 2 處、`chkPk(` 3 處呼叫(`getWellFormedMsg`、`selectByPkCore`、`delCore`)、`procWellFormed(` 2 處呼叫、`getWellFormedMsg(` 2 處呼叫;並 Grep `isWellFormed|toWellFormed|codePointAt|\\u[dD][89a-fA-F]` 預期 0.
- 站點全集與判準: 建構、`selectByPkCore`、`insertCore`、`insertBulkCore`、`saveCore`(含合併)、`delCore`: 已套;`select`/`delAll` 之 find 不適用(既有 `cvOrmFind`).
- 測試: `test/unit-wellformed.test.mjs`(單檔指令 `npx mocha --no-parallel test/unit-wellformed.test.mjs --timeout 180000`,約 25 秒);案例表逐案排程 2343 案(API 層預設 1305 + `autoGenPk:false` 重跑 1038;無 `merge` 選項),其中 210 案為 GridFS(略過並以計數斷言)、2133 案執行,另特有/事件/完整度/契約測試 21 案,合計 2154 passing、210 pending,全套 3533 passing/210 pending/0 failing;lowdb 特有: JSON 檔不產生孤立轉義、良構 emoji/CJK 擴充 B/U+FFFD 往返、舊資料(直接寫檔造列: 檢出、定址被拒、清除兩法)、舊列值含孤立代理之 `save` 回歸、繼承存取器 3 型、Date 與良構並存優先序、事件與時序、`toctou:mutate-after-call` 3 案(2026-12-27 起依案例表之預期,以呼叫當時之值判定).複製時點另見 `test/unit-copytime.test.mjs`(案例表 `test/tools/copyTimeCases.mjs`,與另二套件同一份;改前 234 案轉紅).
- 修前紅(對 git HEAD 之 src 副本搭最終測試,`tmp/run-pre.mjs WOrmLowdb.mjs <repo根>`): 2364 案(含 210 pending)中紅 1389、綠 765;案例表紅(預設組): id 105、single 84、val 432、type 48、order 15、opt 48、toctou 6;特有/事件測試紅 15(皆為「原照存者現拒收」或檢核先於寫檔);審計 lowdb 碰撞 0,本批無缺陷可修.
- 變異(`tmp/mutate-generic.mjs <repo根> lowdb`,全檔,對照組 M00 全綠): 26 項(同 level 之清單去其專屬之 `getMany` 過濾二項)**26/26 全數轉紅**(最少僅 1 案抓到者: `selectByPk` 檢核〔舊資料夾具〕、空字串、save 合併改用 `v`〔繼承存取器自第 k 次讀取起回孤立代理〕、合併連現值檢核〔舊列值回歸案〕、良構先於 Date〔Date 並存案〕).
- 已知限制: 同 level(String 包裝、`toJSON`、NUL、沿用原物件之值、每次呼叫各持有一份複本).
- 變更紀錄: 2026-10-20 新增;2026-12-27(oa1681b)規則 1 由輪到時複製改為呼叫當下複製.
