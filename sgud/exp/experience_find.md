# 累積經驗:條件、寫入入口與字串良構

本檔為 `experience.md` 之分冊(2026-12-30 起,只搬移),總說明與索引見該檔.內文之「本檔」「上節」「下表」等為拆分前之說法,所引之條號與節依索引找到所在之檔.

## 條件(find)白名單接線(第 33 項批 1)(2026-10-17)

- 通用經驗(修前紅對帳法、翻轉讀值之 Proxy 測試法、mingo 原型成員欄名缺陷、方案文字進 README 前須對 HEAD 實跑、外審派工法)記於 w-orm-lmdb 之 `sgud/exp/experience_find.md` 同名一節,此處只記本套件特有者.
- **Date**: 數據以 JSON 存檔,Date 存入後為 `toISOString()` 字串;條件內之 Date 於轉譯層 `isoFind` 轉為 ISO 字串(修正前對 `$eq/$gt/$gte/$lt/$lte/$in` 恆不命中、對 `$ne/$nin` 恆命中而 delAll 可刪光全表).限制同 w-orm-level(字典序、範圍外年份、與字串欄位混比).
- **無法解析之資料庫檔夾具**: 直接把 `{ not a json` 寫入資料庫檔,任何讀取皆拋 JSON 解析錯誤;用以驗證「檢核先於讀檔」.壞條件之 `delAll` 不得改寫資料庫檔: 比對內容與 `mtimeMs`(修正前壞條件會刪光並改寫).
- **佇列為 module 層、以檔案路徑為鍵**: 驗證「檢核在佇列之外」時,先不 await 一個 2000 筆之 `insertBulk` 再呼叫壞條件,於結果定案當下(同一 microtask 鏈內)取旗標,不可在 `await tick()` 之後取(此時 insertBulk 可能已完成).
- **本套件無 `close()`**: 規格 T11.3 之「已關閉先於檢核」不適用,不得為了與其他套件對稱而補此測試.
- **變異腳本**: `tmp/mutate2.mjs`(需環境變數 `WSRC=WOrmLowdb.mjs`,不設 `HASCLOSE`),搭配 `tmp/runvariant.mjs`(`WSRC` 同)、`tmp/classify.mjs`(另需 `WFILE=1`,因 lowdb 之 url 為檔案路徑)、`tmp/reconcile.mjs`(審計欄位索引 6).

## 範圍外 Date 條件 fail-closed(第 67 項,R-FIND-02)(2026-10-19)

- 與 w-orm-level 同一規則同一改法,通用經驗(條件側/數據側哨兵須分開報告、以 `undefined` 取代 Date 令 `cvOrmFind` 給出路徑做逐字比對、年份 0–99 勿用 `Date.UTC`、拒收案例須傳同一條件物件逐節點比對、接受側參數化、變異腳本與 `git show HEAD` 取修前紅、外審派工法)記於 w-orm-level 之 `sgud/exp/experience_find.md` 同名一節.
- 本套件特有: 沒有 `close()`,故 date-range 無「已關閉先於檢核」案;無法解析之資料庫檔以 `fs.writeFileSync(url, '{ not a json')` 製造;壞條件 `delAll` 另驗資料庫檔內容與修改時間不變(`norewrite` 案).
- 變異腳本 `tmp/mutate-date.mjs` 與 `tmp/run-head.mjs` 放在 w-orm-level 之 `tmp/`,以參數指向本 repo(`node <level>/tmp/mutate-date.mjs <lowdb 根> WOrmLowdb.mjs unit-find-whitelist.test.mjs`).

## 寫入時拒收範圍外 Date(第 67 項第 2 次執行,R-DATE-01)(2026-10-19)

- 與 w-orm-level 同一規則同一改法,通用經驗(檢核對象為複本、以 `JSON.stringify(節點)` 判定、Date 辨認法、循環參照以祖先堆疊略過、資料之鍵以括號法表示、效能、修前紅要連 `test/lib` 一起複製)記於 w-orm-level 之 `sgud/exp/experience_find.md` 同名一節.
- 本套件特有: lowdb 以 `JSON.stringify(data, null, 2)` 整檔寫回(`JSONFile`),與 level 之逐值 JSON 編碼對 Date 的序列化相同;`insert` 後記憶體 `lowdb.data[key]` 仍含 Date 物件直到下次 `read()`,測試一律以 `select`/`selectByPk`(會重讀檔)讀回;資料庫檔所在資料夾須先建立(`fs.mkdirSync(url, { recursive: true })`).
- lowdb 版 `unit-date-write.test.mjs` 由 level 版以 `tmp/gen-lowdb-test.mjs`(位於 w-orm-level 之 `tmp/`,每處取代恰一處)產生,差異只有資料庫建立方式與無 `close()` 案;日後改 level 版後須重跑該腳本並確認 lowdb 版無漂移.
- 變異/修前紅/效能腳本(`mutate-write.mjs`、`run-head-write.mjs`、`bench-write.mjs`)放在 w-orm-level 之 `tmp/`,以參數指向本 repo.
- 外審(sol 額度用盡改派 Argon)、lodash-es `isBuffer` 恆 false 對 `cloneDeep(Buffer)` 之影響、走訪改用已走訪集合避免菱形圖指數時間、「檢核先於讀取」夾具(本套件為壞 JSON 檔 `fs.writeFileSync(file, '{ not a json')`)等經驗見 w-orm-level 之 `sgud/exp/experience_find.md` 同名一節.

## 寫入入口前置處理移入 try(第 80 項,R-WRITE-ERR-01)(2026-10-20)

- 與 w-orm-level 同一規則同一改法,通用經驗(盤點 try 之外之前置、早退 `return` 置於 try 內、`emitError` 對任意拋出值之處理、拋出值型別軸、斷言釘住兩半、變異法 `tmp/mutate-pre.mjs`、外審派工)記於 w-orm-level 之 `sgud/exp/experience_find.md` 同名一節.
- 本套件特有: 資料庫檔之資料表鍵為 `<db>:<cl>`(如 `worm:cc`);快取是否重設以「快取為熱時自實例外改寫 JSON 檔,其後 `select` 讀到檔案內容即已重設」觀測(`readData` 每次 `lowdb.read()` 重讀檔案);無 `close()`,測試無「已關閉」案.
- 探針與測試派生: w-orm-lowdb `tmp/probe-claim.mjs` 由 w-orm-level 版以 `sed` 改匯入與 `mk` 派生;測試檔 `test/unit-write-pre-error.test.mjs` 由 w-orm-level 版派生後改 `mk`/`before`/`after`/快取觀測並去掉已關閉案,修正外審意見時兩檔以同一份文字修補腳本(w-orm-level `tmp/patch-tests-r2.mjs`,錨點恰一處)施作,避免兩版分歧.

## 第 66 項批 1c 字串良構接線之經驗(2026-10-20)

- 與 w-orm-level 之批 1b 同一規則同一改法,通用經驗見 w-orm-lmdb 帳本 R-ORMSTR-01 與其經驗節、w-orm-level 經驗節(複製時點、save 合併只檢輸入側 `vIn`、Date 與良構檢核之順序)。
- **本套件特性**: lowdb 以 JSON 檔存放,孤立代理字元於鍵、值、比較皆保真,本批無缺陷可修,價值在系列一致;測試以「被拒之寫入不落盤(檔案位元組全等、不含 `\ud800` 類轉義)」證明檢核先於寫檔。舊資料因保真而留存,以直接寫 JSON 檔造夾具(`JSON.stringify` 將孤立代理寫為轉義,讀回仍為孤立代理)。
- **測試快**: 全檔約 25 秒(每案一個獨立 JSON 檔,案後刪除);變異全檔執行,約 3 分鐘跑完全部變異。
- **範圍外觀察(未修)**: 與 level 同,`haskey(kp, v.id)` 之 `in` 語意使 id 為 `constructor` 等 Object.prototype 成員名時 `insert` 回 `nInserted:0`(探測 `tmp/probe-proto-id.mjs`:insert `nInserted:0`、save `nInserted:1`),已列入報告待主控處置。**已於 2026-10-21 第 66 項批 1c run02 修正**(見下節與帳本 R-PKMAP-01)。
