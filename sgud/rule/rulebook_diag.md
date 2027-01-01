# 規則帳本:診斷輸出與對外錯誤值之遮罩

本檔為 `rulebook.md` 之分冊(2026-12-30 起,只搬移),總說明與索引見該檔.內文之「本檔」「上節」「下表」等為拆分前之說法,所引之條號與節依索引找到所在之檔.

## R-DIAG-01 診斷輸出與對外錯誤值之遮罩:依 dspec〈診斷輸出與遮罩〉,實作與規則在 wsemi

- 狀態: 已套(2026-10-29,排程第 161 項 mig-lowdb;取代 2026-10-28 第 153 項之自製 `src/getDiag.mjs`,該檔已刪).依據: 跨套件規格 `dspec/診斷輸出與遮罩.md`(原則 D1～D5、裁定 Q1～Q4、P1～P9、§5 已知限制)與設計 `主控任務 20261029002013 之diag-run01-設計.md` §4.1、§6、§6.10;wsemi ≥ 1.9.31 帳本 `sgud/rule/rulebook_diag.md` R-DIAG-01(**單一擁有者**,唯讀參考).報告 `主控任務 20261029002013 之mig-lowdb-修正報告.md`.
- **本套件不得另寫等價實作、不得自行補遮罩邏輯**(D1):遮罩、摘要、診斷出口一律用 wsemi 之 `getDiag`/`getDiagSecrets`(及其 `diag.err`、`diag.mask`、`diag.brief`);發現 wsemi 缺陷依全域設定 §5.2 寫建議檔交主控,不在本套件繞道.
- 本套件之宣告與呼叫(`src/WOrmLowdb.mjs`;行號為 2026-10-29 現況):
  1. 宣告(`:186`): `diag = getDiag(opt, { secrets: getDiagSecrets({ paths: [url, fpAbs, path.normalize(url), tmpOf(url), tmpOf(fpAbs)] }), safeKeys: ['mode'] })`.儲存路徑(`opt.url` 原值、絕對路徑、normalize 後、lowdb 底層 steno 寫檔暫存檔 `<目錄>/.<檔名>.tmp` 相對與絕對)以 `paths` 宣告,**只入 detail 清單**(診斷輸出遮;對外錯誤值不遮,Q3);無 `urls/username/password/values`、無 `codes/types/nested/patterns`.`opt.logDetail`、`opt.funLog` 由 `getDiag` 建構時自讀快照.
  2. 診斷站點(console 出口)2 處: `emitChange`(`:391`)、`emitError`(`:409`)之 catch,`diag('change handler threw' | 'error handler threw', { mode, ...diag.brief(err) }, () => err)`;label 為字串字面值、**不帶 level(第 4 參數,皆 stdout)**、safe 只含 `mode`(`safeKeys`)與 `diag.brief`.
  3. 對外錯誤值(D3): **外來值**(lowdb/steno/檔案系統之錯誤、呼叫端資料觸發之拋錯)經 `procErr`(`:193`,= `diag.err`)——整批站點 7 處 `res = procErr(err)`;逐筆 `err` 經 `procMsg`(先取訊息,取不到者為固定詞彙 `unknown error` 而不遮,其餘 `diag.mask(訊息)`)——save、del 各 1 處;`error` 事件之訊息取自已處理之 `res`/逐筆 `err`,不另包.**套件自身以固定詞彙組成之錯誤**以 `mkErr`(`:39`)建立並登錄於 module 層 `WeakSet`(`isOwnErr` `:47`),`procErr`/`procMsg` 遇之**原樣**(固定字串挖空可反推短密碼,同 D3).`mkErr` 之 throw 共 9 處: `chkDataDate`、`procPk`、`procWellFormed`、`insertBulk` 主鍵衝突、`save` 逐筆前置檢核與合併階段(以上 6 處為原有),及第 557 項新增之可讀性檢核 3 處(`assertReadable` 1、`assertReadableData` 之標籤讀取與唯一元素自讀各 1,固定詞彙 `invalid <名稱>: must be a readable value`,不含資料).
- 規則:
  1. 預設只輸出標籤與摘要 `{ mode, errType, errCode? }`(D2).`errType` 僅內建錯誤類別名照列,自訂類別名一律 `Error`;`errCode` 僅 SYS∪NODE 明確集合(整數與樣式放行之字串不收).不含訊息、堆疊、資料值、id.預設路徑不取得細節.
  2. `opt.logDetail === true`: `console.log(label, 細節)`(**不再有 `bare` 省略標籤之格式**);細節為 `maskDiagCopy` 之遮罩拷貝(detail 清單 = 儲存路徑各形).`opt.funLog(label, safe, detail)` 給予時只交給它.
  3. 對外錯誤值只遮**憑證**(`scheme://帳密@網址`、`password=`/`token=`/`"password":` 等鍵值對、Bearer);**不遮儲存路徑**(Q3): 檔案系統錯誤之 `err.path`、訊息中之路徑完整.本套件 reject 清單為空(paths 不屬憑證),故遮罩只靠樣式規則.無應處理者回**原物件**(身分不變);含憑證者回同類別副本;**自有存取器屬性之物件**(無法在不執行使用端程式下檢查)與可偵測之 Proxy 為 fail-closed(副本 `{ message: '[Getter/Setter]' }`/`new Error('***')`).
  4. 固定詞彙之錯誤(`invalid data: … at [路徑]`、`can not insertBulk by existed id[…]`、`invalid find: … at [路徑]`、`invalid id: …`、`can not … without valid id when autoGenPk is false`、建構期 `invalid opt.*`)原樣;含憑證樣式之鍵名或主鍵不得被遮(測試以 `password=Zq9wXk7R`、`token=…` 樣式之鍵名/主鍵為探針).
  5. 單一出口: `src/` 不寫 console、`process.stdout/stderr`、`emitWarning`;`src/` 只有 `WOrmLowdb.mjs`、`chkStoreOpt.mjs` 與九個列處理函數(見 `rulebook_row.md`、`rulebook_evt.md`),不靜態 import Node 內建模組、無遮罩字樣 `***`、無自寫遮罩函數.
- 盤點指令: Grep `src` 搜 `console\.|process\.(stdout|stderr)|emitWarning` 預期 0;Grep `src/WOrmLowdb.mjs` 搜 `res = procErr\(err\)` 預期 7、`err: procMsg\(err\)` 預期 2、`res = err\b` 預期 0、`err: getErrMsg\(` 預期 0、`throw mkErr\(` 預期 6(第 557 項 oro557a 曾增為 9;oro557a2 之規則 8 把不可讀拒絕改以 `mkReadErr` 建立,故回 6)、`throw mkReadErr\(` 預期 6、`new Error\(` 預期 4 行(`mkErr` 內 1、`chkOptStr` 建構 1、`isoFind` 1、`select` 不可達之固定訊息 1)、`\bdiag\(` 預期 2、`safeKeys` 預期 1.已寫成測試(`unit-diaglog-wire` E 組 4 案 + `unit-diaglog-wo` 單一出口).
- 站點全集 × 處置(行號為 2026-10-29 現況;報告附同表):

| # | 站點 | 值來源 | 處置 |
|---|---|---|---|
| 1 | `emitChange` 之 `evEmit` `funError`(2026-12-28 起,R-EVSEND-01;原為 catch) | 使用端 `change` 訂閱函數拋出 | `diag` + `diag.brief`,細節 `maskDiagCopy`;stdout |
| 2 | `emitError` 之 `evEmit` `funError`(同上) | 使用端 `error` 訂閱函數拋出 | 同上 |
| 3–9 | 整批站點 `res = procErr(err)`: select `:589`、selectByPk `:656`、insert `:792`、insertBulk `:902`、save `:1107`、del `:1276`、delAll `:1402`(皆接 `emitError` 與 `Promise.reject(res)`) | 外來值(lowdb/steno/fs、資料觸發之拋錯〔自第 557 項對齊輪起,入口階段之複製處拋錯已轉固定詞彙而為自有錯誤,此處「資料觸發」僅指複製之後之外來值,如原型上之 `id` 存取器〕)與下列固定詞彙錯誤 | 外來值 `diag.err`;`mkErr` 登錄者原樣 |
| 10–11 | 逐筆 `err: procMsg(err)`: save `:1091`、del `:1257` | 同上 | 外來值 `diag.mask`;固定詞彙原樣 |
| 12–17 | `mkErr` 之 throw: `chkDataDate` `:297`、`procPk` `:442`、`procWellFormed` `:482`、insertBulk 主鍵衝突 `:885`、save 前置檢核 `:995`、save 合併階段 `:1017` | 套件固定詞彙 | 原樣(不包) |
| 18 | `procFind` catch `:379` → `select`/`delAll` 之 `Promise.reject(pf.err)` `:608`、`:1429` | wsemi `cvOrmFind` 與 `isoFind`(`:327`)之 `invalid find: …` | 原樣(不包;固定詞彙) |
| 19 | `select` 之 `new Error('can not select by find[…]')` `:583` | 套件固定詞彙(`isarr(res)` 不成立,實際不可達) | 原樣;不經 catch |
| 20 | del 無效主鍵 `err: invalid id: …`(直接組成,非 catch)| 套件固定詞彙 | 原樣 |
| 21 | `writeData` catch `throw err` `:507` | 外來值(steno/fs 寫檔錯誤) | 重拋後由各 Core 之 catch 處理(站點 3–9) |
| 22 | 建構 `chkOpt`、`getLoc`(`src/chkStoreOpt.mjs`) | 套件固定詞彙(`invalid opt.<名>: …`) | 原樣 |
| 23 | 建構 `get(opt, …)` 讀使用端設定物件 | 呼叫端自己的 opt 存取器同步拋回呼叫端(`diag` 尚未建立) | 不包(非後端/驅動值,不屬洩漏路徑;列待裁示) |
| 24 | `error` 事件之訊息 | 取自站點 3–11、18 已處理之值 | 不另包 |
| 25 | console、`process.stdout`/`process.stderr`、`emitWarning` 其餘出口 | — | 0 處 |

- 軸(測試輸入空間): 語料 wire 案 24(wsemi 1.9.116;9 經 `error` 訂閱函數與 funLog 之 detail〔T01、T07、K01、K09、V02、E01、E07、P01、S07〕、C01 摘要、O01 logDetail、O15 safe 白名單〔靜態〕、R01 身分不變、R11 儲存路徑〔真實檔案系統錯誤〕、不適用 10〔R02、R04、R07、R12、A01、A07、A11、C14、U22、R28,附理由(R28: 下層 lowdb 與 steno 只用 `node:fs`、無網路連線);判定須追診斷輸出路徑:`src` 只引入 `getDiag`、`getDiagSecrets`,兩者不引入 `genDiagFunLog`,宣告為 `paths`、`safeKeys`,無 `codes`、`types`、`conns`〕)+ 整批站點 7 ×(損毀資料庫檔之 `SyntaxError` 帶憑證片段;reject 同類別副本、訊息與 `stack` 遮罩、`error` 事件同源)+ 使用端資料觸發之拋錯(網址帳密、字串、Bearer 樣式)+ 逐筆站點 2(del 繼承存取器 `id`、save 合併階段 lodash `merge` 讀繼承存取器)+ 固定詞彙原樣 6 組(insertBulk 主鍵衝突、字串良構、Date 範圍、`invalid find`、save 逐筆〔前置檢核與合併階段〕、無效主鍵與 `procPk`)+ 串流(2 站 × 預設與 `logDetail` 皆 stdout)+ `paths` 宣告 9 種等價形式 + 自訂 Error 子類別(`name` 保留、`errType` 為 `Error`)+ 靜態盤點 4.
- 測試: `test/unit-diaglog-wire.test.mjs`(50 案;形態類案不重複,由 wsemi 語料自測)、`test/unit-diaglog-wo.test.mjs`(25 案;WOrmLowdb 整體接線,含回傳契約 golden、單一出口)、輔助 `test/tools/diagScenario.mjs`、`diagGolden.json`;`test/unit-write-pre-error.test.mjs` 之 `object whose message getter throws` 型改為 fail-closed 期望.已刪 `test/unit-diaglog.test.mjs`(44 案,針對已刪之 `src/getDiag.mjs` 純函數;形態類由 wsemi `_diagCases.mjs` 驅動之測試承擔,對照表見報告)與 `test/tools/diagProxyWorker.mjs`(對應語料 P08).單檔指令: `npx mocha --no-parallel test/unit-diaglog-wire.test.mjs test/unit-diaglog-wo.test.mjs --timeout 180000`.
- 修前紅(對 git HEAD 之 src 副本搭最終 `unit-diaglog-wire` 46 案,`tmp` 副本執行): **紅 22(行為 18 + 靜態 4)、綠 24**;綠者為保護性對照(固定詞彙原樣 6、語料 D 組中修前即遮罩者等).修後 46/46 綠,全套 3846 passing / 210 pending / 0 failing.
- 變異(`tmp/mig-lowdb/mutate.mjs`,27 項 + 基準 M00,皆於副本,跑 wire 與 wo 兩檔): 漏包 catch 站點 7、逐筆 err 未遮 2、誤包固定詞彙 8、串流 2、宣告 8,**行為測試殺死 26/27**;存活 1 為 `F7`(`procPk` 之 `mkErr` 改 `new Error`),其訊息不含任何資料(只有函數名與批次索引),遮罩前後恆相同,屬等價變異,僅靜態盤點抓到.
- 已知限制(wsemi 規格 §5 之外,本套件特有): ① 儲存路徑不遮於對外錯誤值(Q3),檔案系統錯誤之 `err.path` 與訊息完整;② reject 清單為空,對外錯誤值只靠樣式規則,不含樣式之自有字串不會被遮;③ 拋出之物件帶自有存取器時 reject 為副本(身分改變),可偵測之 Proxy 為 `new Error('***')`;④ 副本不沿用使用端原型,自訂 Error 子類別於 `util.inspect` 顯示為 `Error`(`name` 屬性保留);⑤ Node < 20.16 無 `process.getBuiltinModule('util')` 時 Proxy 不可偵測(原為靜態 `import 'util'`);⑥ `Error.prepareStackTrace` 使用端 hook、私有欄位、短於 4 字元之憑證等同 wsemi 規格 §5.
- 變更紀錄: 2026-10-29 改用 wsemi 共用實作(見〈破壞性變更紀錄〉);2026-10-28 第 153 項新增(自製 `src/getDiag.mjs`,已刪).
