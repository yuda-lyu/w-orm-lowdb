# 現況(state)

本檔記 w-orm-lowdb 當前已開發功能之最新狀態(各功能做到哪裡、對應之規則帳本條目與測試檔、已知缺口與待辦、最近一次驗證或發布之版本).只記現況、不寫過程,過程寫入 `sgud/exp/experience.md`;規則細節見 `sgud/rule/rulebook.md`.

- 套件版本: `package.json` 為 1.0.122(版號與發布由使用者統籌,agent 不改);依賴 `wsemi ^1.9.137`(診斷與遮罩共用實作自 1.9.31 起;`chkReadable` 之 `ownKeys` 自 1.9.79 起並讀 Symbol 鍵之描述子;判斷函數自 1.9.69 起對讀取即拋錯之值回 `false` 而不拋錯且只收原始值,本庫自 2026-11-20 起以 wsemi `chkReadable` 承接不可讀之輸入〔`assertReadable`/`assertReadableData`,固定詞彙〕,以 `===` 判定主鍵「未帶」〔`isNoPk`〕,見下 R-WRITE-ERR-01 規則 7 與 R-PKGIVEN-01).
- 更早(oa1681b,2026-12-27;排程第 1681 項甲輪與其修正輪,三套件一致): 決定儲存位置之設定給了而無效者建構時拋錯,`url` 之段落以點結尾者、`db`、`cl` 含冒號者同;輸入於呼叫當下複製;`save` 之 `option.autoInsert` 讀取即拋錯者整批拒絕;`change` 事件交 `res` 之複本;`cloneRows.mjs` 與 w-orm-lmdb 同一份,`Buffer` 不再與呼叫端共用記憶體.皆為破壞性變更,見 README 與帳本〈破壞性變更紀錄〉.
- 本輪(om2118,2027-01-02,晚於 1.0.122;w-orm-lmdb、w-orm-level、w-orm-postgresql 同時修正): 同一檔案而大小寫不同之寫法於 Windows 一律得同一個鍵,`Σ` 於字尾等情形不再各自排隊而遺失資料(R-FILEKEY-01);取不到訊息之錯誤其訊息一律為 `unknown error`(R-WRITE-ERR-01);日期範圍之錯誤訊息內,資料鍵之 U+0085、U+200B、U+202E、U+2028 等換為 `?`,路徑截尾用 `strTruncate`、日期節點以 `isDate` 判定(R-DATE-01,同 w-orm-level);`getFileKey` 直接用 `fsRealPath`,`hasProtoName` 已刪(R-FIND-01).
  - 驗證: `npm test` 為 **6,059 passing / 210 pending / 0 failing**(含驗收時補之日期節點 30 案);三個測試檔對改前 `src` 有 139 案為紅;改前改後對拍 197 批 2,272 步,不同者只有拋出值取不到訊息之 24 步;改動行之機械變異 25 項殺 22,存活 3 項中 2 項重跑被殺、1 項為等價.
  - 未涵蓋: 全套只於 Windows 執行;檔案之鍵之新舊比對另於 Linux 跑 38 格;逐筆 `err` 為外來值者於公開介面走不到,以變體測.
- 前輪(so2061,2027-01-01,晚於 1.0.121;w-orm-level 同改): `save` 更新既有列而合併後之列帶可呼叫之 `toJSON` 者,只執行一次,以實際存入之內容與現值比對,相同者不寫檔(R-ROWKEY-01、R-SAMEJSON-01);`opt.url` 給相對路徑者於建構當時定案,其後切換工作目錄不影響(R-STOREOPT-01,`src/toAbsPath.mjs` 與 w-orm-level 逐字相同).
  - 驗證: `npm test` 為 **5846 passing / 210 pending / 0 failing**(210 pending 為既有之 GridFS 案);`unit-jsonrow`、`unit-abspath` 對改前 `src` 為 23 failing;改動行之機械變異 34 項殺 33(其中 3 項由既有之 `unit-filekey` 殺),等價 1,`toAbsPath.mjs` 定稿後另跑 13 項全殺;改回舊寫法 2 項皆轉紅;於副本建置之產物實跑相符.依賴升為 wsemi 1.9.135 後主控另跑全套,案數與結果相同;相對路徑、經目錄連結之 `..` 與 `toJSON` 之執行次數另以獨立腳本於 Windows 與 Linux 核對相符.
  - 未涵蓋: 只於 Windows 執行;`toAbsPath` 於其他平台之分支以替換路徑模組驗.
- 更早(or1923,2026-12-30～31,晚於 1.0.120;w-orm-lowdb、w-orm-lmdb、w-orm-level、w-orm-mongodb 一致): `src/hasRows.mjs`、`src/copyBytes.mjs`、`src/hideAccessors.mjs`、`src/chkStoreOpt.mjs` 四檔與其測試於四套件逐位元組相同(統一規格 T15);內建型別不看標籤,帶欄位者亦不是一列;不能讀取之位元組值整批拒絕;不是一列之元素不複製、不讀取;`opt` 為內建型別之物件者拒絕.本套件另改: `save` 同批同 `id` 之前筆無法序列化者以其原錯誤整批拒絕;`save` 更新時依實際存入者檢核 `BigInt`.
  - 驗證: `npm test` 為 **5813 passing / 210 pending / 0 failing**;改前改後對拍 300 組、4,200 個操作 0 處不同;機械變異 共用檔 335 項殺 327(其餘 6 項等價、2 項為懸置),`WOrmLowdb.mjs` 26 項殺 25(餘 1 項等價).
  - 未涵蓋: 只於 Windows 執行;w-orm-postgresql、w-orm-reladb、w-orm-mdb 尚未套用共用檔.
- 更早(ka1773 與續輪 ka1773b,2026-12-28～29,晚於 1.0.119;w-orm-lowdb、w-orm-level、w-orm-lmdb 一致): 事件改經 wsemi `evEmit` 派發;批次內有不是一列之元素者整批拒絕;檢核與寫入皆不執行呼叫端之程式;他領域之 `Date`、`Map`、`ArrayBuffer` 等與本領域者結果相同.本套件另有佇列與快取版次之鍵、資料庫檔案根與資料表之檢核、`BigInt` 於入口拒絕、`toJSON` 之輸出須保有同一 `id`.皆見 `rulebook_evt.md` 與 README〈Breaking changes〉.
  - 驗證: `npm test` 為 **5646 passing / 210 pending / 0 failing**;改前改後對拍 ka1773 為 500 組、ka1773b 為 400 組有效輸入,皆 0 處不同;機械變異 ka1773 抽樣 75 項殺 65,補案後轉被殺 7,等價 3;ka1773b 改動行 123 項殺 120,補案後轉被殺 2,等價 1,逐處改回 16 項全殺;三套件共用四檔 100 項殺 94,補案後轉被殺 3,等價 2,懸置 1.
  - 未涵蓋: 全套只於 Windows 執行;Linux 只跑 `unit-filekey`(52 passing / 0 failing);本輪未另派外審.
- 前次全套驗證: 2026-12-27(oa1681b,晚於 1.0.116),`npm test` 為 **5432 passing / 210 pending / 0 failing**;`unit-storeopt`、`unit-copytime` 對改前 `src` 為 252 failing;改前改後對拍 1,200 組有效設定(6,058 次操作,含使用端回呼之次數與次序)0 處不同;逐行改壞 109 項皆抓到.只於 Windows 實測;本輪無外審.
- 前次全套驗證: 2026-12-26(`save` 以給了之欄整個取代,R-MERGETYPE-01 改寫,晚於 1.0.115),2026-12-27 改內容比對後 `npm test` 為 **4994 passing / 210 pending / 0 failing**.改前改後比對: 5156 組新舊值中 341 組不同(有給之欄為陣列或物件而缺庫內內容者),17 組只差鍵序,餘 4798 組與 75 段操作序列 0 處不同.變異見 `rulebook_row.md`.
- 前次全套驗證: 2026-12-26(輸入之列五條規則與 `save` 之合併、比對、`autoInsert` 三條規則,晚於 1.0.114),`npm test` 於 wsemi 1.9.127 與未發布之 1.9.128 皆 **4972 passing / 210 pending / 0 failing**.`unit-write-pre-error` 之「拋出值之 toString 拋錯」三案原於 1.9.128 為紅(該版之 `maskDiagErr` 改以副本交出),已改為兩版皆成立之斷言,並增查交出之值不含秘密.改前改後比對: 五條規則 11010 案 0 處不同;三條規則 11166 案中 288 案不同,逐類核對皆為該三條規則所定者.變異見 `rulebook_row.md`.
- 前次全套驗證: 2026-11-26(olw492k,第 492 項批 10 下游連動,wsemi 1.9.79),`npm test`(quiet-run,`--lock`)**4744 passing / 210 pending / 0 failing**(`src` 0 改動;`unit-readable-probe` 之一案〔只有 Symbol 鍵且 `getOwnPropertyDescriptor` 陷阱拋錯之 Proxy〕之資料站點期望由「可讀而無效(早退)」改為「不可讀(固定詞彙 reject)」,4 入口 5 呼叫形各 1 案,案數不變仍 329;該檔改前紅 5 案〔324 passing / 5 failing,與全庫連動跟跑之 4739 passing / 5 failing 同〕;鏡像根變異〔wsemi `chkReadable` 描述子讀取略過 Symbol 鍵〕新期望轉紅 5 案、改前期望於該變異下為綠);前次 2026-11-20(olw569,第 569 項,wsemi 1.9.70),`npm test`(quiet-run,`--lock`)**4744 passing / 210 pending / 0 failing**(較 oro557a3 之 4615 多出之 129 案為 `unit-pk-own`;`src` 僅 `procPk` 與 `delCore` 之主鍵判定、`isOwnPk`/`setPk` 兩個內部函數;變異 9 項轉紅、1 項等價存活〔`hasOwnProperty` 取代 `propertyIsEnumerable`,複本之自有屬性皆可列舉〕);前次 2026-11-20(oro557a3,第 557 項收尾輪,wsemi 1.9.70),`npm test`(quiet-run,`--lock`)**4615 passing / 210 pending / 0 failing**(較 oro557a2 之 4604 多出之 11 案為 `unit-readable-align` A7 偵測器;`src` 0 改動;A7 偵測器變異 5 項〔加入 `close`/`destroy`/`Symbol.asyncDispose`/`Symbol.dispose`/`end`+`shutdown`〕皆轉紅,對照 2 項〔未變異、加入非終態成員〕維持綠);前次 2026-11-20(oro557a2,第 557 項全族對齊輪,wsemi 1.9.70),`npm test`(quiet-run,`--lock`)**4604 passing / 210 pending / 0 failing**(較 oro557a 之 4383 多出之 221 案: 新增 `unit-readable-align` 197、`unit-write-pre-error` 增 24〔巢狀存取器與原型存取器兩組對照〕);變異 68 項(A1–A6 共 44 + 既有規則二 24)67 轉紅、1 等價存活(R-26,同 oro557a);前次 2026-11-20(oro557a,wsemi 1.9.70),`npm test`(quiet-run,`--lock`)**4383 passing / 210 pending / 0 failing**(較前次 4148 多出之 235 案: `unit-pk-given` 205、`unit-readable-probe` 增 30);變異 38 項 37 轉紅、1 等價存活;前次 2026-11-19(olw492i,wsemi 1.9.69),`npm test` 等價指令(quiet-run,`--lock`)**4148 passing / 210 pending / 0 failing**(較連動跟跑之 3837 passing + 12 failing 多出之 299 案為 `unit-readable-probe`;12 failing 為 `unit-write-pre-error` 之讀取即拋錯案,現轉綠);前次 2026-11-01(orm233,wsemi 1.9.36),`npm test`(quiet-run,`--lock`)**3849 passing / 210 pending / 0 failing**(較 3846 多出之 3 案為處置表每個 `na` 項動態生成之 `[靜態] … 不適用本套件`);前次 2026-10-29(mig-lowdb),`npm test`(quiet-run,`--lock`)**3846 passing / 210 pending / 0 failing**(測試本體約 19 秒);210 pending 為 `unit-wellformed` 之 GridFS 案(略過並以計數斷言).
- 語料 wire 案處置(2026-11-01,orm233): `unit-diaglog-wire` 之 `WIRE` 對 wsemi 1.9.116 語料 wire 案 24 個全數登錄(D 9、S 1、L 1、static 1、R 1、R-fs 1、na 10;R28〔持有共用之連線資源之錯誤值〕於 2026-12-16 登錄為不適用: 下層 lowdb 與 steno 只用 `node:fs`、無網路連線,錯誤不持有 agent、socket、http2 之 Session、undici 分派器);新增之 A11(`genDiagFunLog` 之 `opt.safeKeys`)、C14(`getDiagBriefErr` 之 `types`,pg `DatabaseError` 形態)、U22(`getDiagSecrets` 之 `conns`)皆判不適用: `src/WOrmLowdb.mjs` 只引入 `getDiag`(:25)與 `getDiagSecrets`(:26),兩者不引入 `genDiagFunLog`;宣告為 `paths` 與 `safeKeys:['mode']`(:186-189),無 `codes`、`types`、`conns`.
- 測試目錄: `test/*.test.mjs` 皆為 `unit-` 前綴(以真實 JSON 檔驗證,無 HTTP/RPC 端點);共用 `test/lib/`(`mkObserver.mjs`、`leaves.mjs`、`procConcurrency.mjs`)與 `test/tools/`(`diagScenario.mjs`、`diagGolden.json`).

## 功能與狀態

| 功能 | 狀態 | 帳本條目 | 測試檔 |
|---|---|---|---|
| 基本操作(`select`、`selectByPk`、`insert`、`insertBulk`、`save`、`del`、`delAll`)、`returnList`、`autoGenPk`、`useCache`、`change`/`error` 事件、序列化佇列(同檔案路徑) | 已完成 | — | `unit-basic`、`unit-insert`、`unit-insertbulk`、`unit-save`、`unit-del`、`unit-delall`、`unit-selectbypk`、`unit-returnlist`、`unit-autogenpk`、`unit-cache`、`unit-event`、`unit-concurrency` |
| 條件(find)白名單與 Date 轉 ISO、範圍外 Date fail-closed | 已套(2026-10-17、10-19) | R-FIND-01、R-FIND-02 | `unit-find-whitelist` |
| 寫入數據之 Date 範圍檢核(0000–9999) | 已套(2026-10-19) | R-DATE-01 | `unit-date-write` |
| 寫入入口之前置處理移入 `try`(error 事件恰一次) | 已套(2026-10-20) | R-WRITE-ERR-01 | `unit-write-pre-error` |
| 呼叫端給的值之可讀性檢核(wsemi 1.9.69 判斷函數不拋錯後,讀取即拋錯之 `data`、`pk`、`option.returnList`、建構選項、拋出值之 `message` 仍走原失敗通道,訊息為固定詞彙 `invalid <名稱>: must be a readable value`) | 已套(2026-11-19,olw492i 本地探針;2026-11-20,oro557a 改用 wsemi `chkReadable`、移除本地探針,第 557 項;2026-11-26,olw492k:wsemi 1.9.79 起資料站點並讀 Symbol 鍵之描述子,測試期望同步,見帳本〈第 557 項修訂〉差異⑤) | R-WRITE-ERR-01 規則 7(含〈第 557 項修訂〉) | `unit-write-pre-error`、`unit-readable-probe` |
| 主鍵「給了而非字串」即拒絕(`insert`/`insertBulk` 整批 reject、`save` 逐筆 `ok:0`、不隨 `autoGenPk`;「未帶」只有 `undefined`/`null`/`''`) | 已套(2026-11-20,oro557a,第 557 項) | R-PKGIVEN-01 | `unit-pk-given`(205 案)、`unit-wellformed`(一案改 `{ id: null }`) |
| 主鍵只認自有可列舉之資料屬性: 列之 `id` 為繼承(原型鏈上)或自有不可列舉者視為「未帶」(`autoGenPk` 真補新主鍵、假依既有「未帶」拒絕;`del` 視為未給 `ok:0`;`selectByPk` 收純量不適用);補值以 `defineProperty`(原型唯讀或僅 getter 時賦值會拋 `TypeError`);讀取次數同修前(取值先於查描述子) | 已套(2026-11-20,olw569,第 569 項;承 osv557 報告〈二〉) | R-PKOWN-01(補充 R-PKGIVEN-01) | `unit-pk-own`(129 案;修前 1.0.72 紅 88/綠 41) |
| 入口階段拒絕之固定詞彙與 error 事件 `data` 為 `null`(第 557 項全族對齊輪 A1–A4): 選項容器不可讀 `invalid option: …`/建構 `invalid opt: …`(A1)、存取器拋錯 `invalid <容器>.<鍵>: …`(A2)、資料內巢狀不可讀或無法複製 `invalid data: must be a readable value`(A3)、此類拒絕之 error 事件 `data` 引數為 `null`(A4);A5(`selectByPk` 不可讀 `pk` reject)、A6(主鍵給了而非字串)修前已合,以測試釘住 | 已套(2026-11-20,oro557a2) | R-WRITE-ERR-01 規則 8、R-PKGIVEN-01 | `unit-readable-align`(A1–A6 釘住)、`unit-readable-probe`、`unit-write-pre-error`、`unit-pk-given`、`unit-diaglog-wire`(靜態計數) |
| 已關閉之實例收到不可讀之資料容器 → error 事件 `data` 為 `null`(第 557 項全族對齊條款,08:5x 補): **不適用**——本套件之實例無 `close()` 與終態,無已關閉守門處;以偵測器釘住前提(新增 close 類入口即轉紅,須依條款補實作) | 不適用(2026-11-20,oro557a3,`src` 0 改動) | R-WRITE-ERR-01 規則 8 第 6 點 | `unit-readable-align` A7 組(11 案) |
| 決定儲存位置之設定(`opt`、`opt.url`、`opt.db`、`opt.cl`)給了而無效者建構時拋錯,不改用預設;未給(`undefined`、`null`)者取預設;`url` 之段落以點結尾者、`db`、`cl` 含冒號者拒絕;`opt.url` 給相對路徑者於建構當時轉為絕對路徑 | 已套(2026-12-27,晚於 1.0.116;相對路徑晚於 1.0.121) | R-STOREOPT-01 | `unit-storeopt`、`unit-chkstoreopt`、`unit-abspath`(工具 `test/tools/storeOptCases.mjs`) |
| 輸入(資料、選項、條件)於呼叫當下讀取並複製,呼叫返回後改動不影響該次操作;`Error`、`URL`、帶自訂型別標籤之物件不複製 | 已套(2026-12-27,晚於 1.0.116) | R-ORMSTR-01、R-WRITE-ERR-01 規則 1 | `unit-copytime`(工具 `test/tools/copyTimeCases.mjs`) |
| `change`、`error` 之每個監聽函數皆被呼叫;同步拋錯與 Promise 被拒者各輸出一次診斷,不影響操作 | 已套(2026-12-28,晚於 1.0.119) | `rulebook_evt.md`: R-EVSEND-01 | `unit-eventsend`(工具 `test/tools/eventSendScenario.mjs`) |
| `insert`、`insertBulk`、`save` 之批次內有不是一列之元素者整批拒絕;陣列只以 `Array.isArray` 判定;內建型別(含 `Blob`、`URL` 等)帶欄位者亦不是一列,不是一列之元素原樣交回 `error` 事件 | 已套(2026-12-28,晚於 1.0.119) | `rulebook_evt.md`: R-ROWSHAPE-01 | `unit-rowshape`、`unit-hasrows` |
| 檢核與寫入皆不執行呼叫端之程式(遮蔽繼承之存取器);他領域之內建值與本領域者結果相同;不能讀取之位元組值(緩衝區已分離,或縮小至容不下該值)整批拒絕 | 已套(2026-12-28,晚於 1.0.119) | `rulebook_evt.md`: R-OWNDATA-01 | `unit-copyrows`、`unit-copybytes`、`unit-hideaccessors`、`unit-wellformed`、`unit-interfere`(工具 `test/tools/randOps.mjs`) |
| 同一檔案之不同寫法共用一個佇列;`useCache` 之快取於同行程內任何實例寫入該資料表後失效 | 已套(2026-12-28,晚於 1.0.119) | `rulebook_evt.md`: R-FILEKEY-01 | `unit-filekey` |
| 資料庫檔案之根不是物件、資料表之值不是陣列者整批拒絕而不寫檔 | 已套(2026-12-28,晚於 1.0.119) | `rulebook_evt.md`: R-DBFILE-01 | `unit-filekey` |
| 含 `BigInt` 之列整批拒絕,與是否需要寫檔無關;帶 `toJSON` 之列依實際存入者判定 | 已套(2026-12-28,晚於 1.0.119;2026-12-30 更新既有列之判定改為同實際存入者;2026-12-29 抽為與 w-orm-level 共用之 `src/chkBigInt.mjs`) | `rulebook_evt.md`: R-BIGINT-01 | `unit-jsonrow` |
| 帶 `toJSON` 之列,其輸出須保有同一 `id`,否則拒絕;檢查、比對與存入為同一份,`save` 更新者只執行一次 | 已套(2026-12-29,晚於 1.0.119;`save` 之比對晚於 1.0.121) | `rulebook_evt.md`: R-ROWKEY-01 | `unit-jsonrow` |
| `change` 事件之 `res` 為複本,監聽者改寫不影響回傳 | 已套(2026-12-27,晚於 1.0.116) | `rulebook_row.md`: R-EVENTRES-01 | `unit-event-res` |
| 位元組值不與呼叫端共用記憶體(含打包後之 `dist`) | 已套(2026-12-27,晚於 1.0.116) | `rulebook_row.md`: R-VIEWBYTES-01 規則 3 | `unit-bufcopy` |
| 字串良構(主鍵、寫入資料、`opt.url`/`db`/`cl`) | 已套(2026-10-20) | R-ORMSTR-01 | `unit-wellformed` |
| 主鍵存在性對照表改 `Map` | 已套(2026-10-21) | R-PKMAP-01 | `unit-protokey` |
| 輸入之列(w-orm 系列一致): 同一物件於一批出現多次者各自補主鍵、值為 `undefined` 之欄視為未給、`[{}]` 為一列、無數據時仍檢核選項、同批同主鍵以最後一筆為準 | 已套(2026-12-26,晚於 1.0.114) | `rulebook_row.md`: R-ROWUNIT-01、R-UNDEF-01、R-EMPTYROW-01、R-EMPTYOPT-01、R-SAMEPK-01 | `unit-rowinput`、`unit-rowfuncs` |
| `save` 有給之欄整個取代、未給之欄保留,不往內合併;內容相同以存入後之內容判定;`option.autoInsert` 僅嚴格之 `false` 才不插入,讀取即拋錯者整批拒絕 | 已套(2026-12-26;整個取代晚於 1.0.115,餘晚於 1.0.114) | `rulebook_row.md`: R-MERGETYPE-01、R-SAMEJSON-01、R-AUTOINS-01 | `unit-savetype` |
| 診斷輸出與對外錯誤值之遮罩(wsemi 共用實作)、`opt.logDetail`/`opt.funLog` | 已套(2026-10-29,mig-lowdb;第 161 項,取代第 153 項之自製 `getDiag.mjs`) | R-DIAG-01(依 dspec〈診斷輸出與遮罩〉與 wsemi R-DIAG-01) | `unit-diaglog-wire`(接線 50 案)、`unit-diaglog-wo`(WOrmLowdb 整體 25 案) |

## 診斷輸出(R-DIAG-01)現況

- 實作在 wsemi(`getDiag`、`getDiagSecrets`、`diag.err/mask/brief/copy`),本套件 `src/` 除七個列處理函數(`cloneRows`、`copyRows`、`hasRows`、`dropUndefined`、`isSameJson`、`chkBigInt`、`toJsonRow`)、儲存位置之檢核 `chkStoreOpt.mjs` 與 `toAbsPath.mjs` 外僅 `WOrmLowdb.mjs`,只宣告與呼叫: `paths`(`opt.url` 原值、絕對路徑、normalize 後、steno 暫存檔)、`safeKeys: ['mode']`;診斷站點恰 2 處(`emitChange`、`emitError` 之 `catch`,即訂閱函數自行拋錯),皆 stdout.預設只輸出標籤與 `{ mode, errType, errCode? }`;`logDetail:true` 為 `console.log(標籤, 細節)`;`funLog(label, safe, detail)` 取代 console.
- 對外錯誤值: 外來值(lowdb/steno/fs 錯誤、資料觸發之拋錯)整批站點 7 處經 `procErr`(`diag.err`)、逐筆 `err` 2 處經 `procMsg`(`diag.mask`),只遮憑證(網址帳密、`password=` 類鍵值對、Bearer),**不遮儲存路徑**(Q3);套件固定詞彙之錯誤以 `mkErr` 登錄、原樣.站點全集表見帳本 R-DIAG-01.
- 儲存路徑於診斷輸出(細節)一律 `***`;建構函式錯誤訊息本為固定詞彙,不回顯 `opt.url`.
- 回傳契約以修改前(git HEAD)產生之 `test/tools/diagGolden.json` 對照(22 步 × 4 變體,含 reject 之錯誤名稱與型別、事件與結果交錯時序)完全相同;唯一例外為「拋出物件帶自有存取器」型,reject 改為 fail-closed 副本(`unit-write-pre-error` 已更新,README〈Breaking changes〉已載明).
- `src/` 不再靜態 import `util`(`toolg/gDistRollup.mjs` 不需列 `util`;以相同設定建到 tmp 實測可打包並實跑 UMD).
- 發布時之版本號與 README〈破壞性變更〉之「診斷輸出與錯誤值之遮罩」一條須由使用者統籌.

## 已知缺口與待辦

- 第 569 項(olw569)遺留: `save` 更新既有列時併入原型上之**可列舉非 id 欄位**一節已解(2026-12-26,只取自有可列舉欄位,R-MERGETYPE-01 規則 3).他庫(w-orm-level、w-orm-lmdb)對繼承字串 id 之同形缺陷已由探針核實,待主控依 §5.2 發 issue.
- R-OWNDATA-01 已知限制: `Error`、以存取器或唯讀屬性自訂標籤之物件與 `Map` 之鍵不複製,仍為呼叫端之物件;原型上有同名 setter 或只有 getter 之欄位、原型為 `Proxy` 者見該條;他領域之 `RegExp`、`Error` 不換為本領域者.

- 診斷輸出: 副本不沿用使用端原型(自訂 Error 子類別於 `util.inspect` 顯示為 `Error`、`name` 屬性保留;非 `Error` 之類別實例為普通物件),儲存路徑不遮於對外錯誤值(Q3),Node < 20.16 時 Proxy 不可偵測;其餘限制見 wsemi 規格 §5 與帳本 R-DIAG-01.
- find: 規則在 wsemi(`cvOrmFind`),其調整時本套件案例表測試為偵測器;資料庫檔內既有之範圍外 Date 字串仍有字典序風險(R-FIND-02 規則 5);shared 缺口(`cvOrmFind` 對 Proxy/null 原型物件之接受)已回報主控(R-FIND-01 已知限制⑤).
- 併發: 佇列為 module 層,跨行程併發不成立(README 已宣告).
