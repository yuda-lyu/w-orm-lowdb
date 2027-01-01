# w-orm-lowdb
An operator for lowdb in nodejs.

![language](https://img.shields.io/badge/language-JavaScript-orange.svg) 
[![npm version](http://img.shields.io/npm/v/w-orm-lowdb.svg?style=flat)](https://npmjs.org/package/w-orm-lowdb
[![license](https://img.shields.io/npm/l/w-orm-lowdb.svg?style=flat)](https://npmjs.org/package/w-orm-lowdb
[![npm download](https://img.shields.io/npm/dt/w-orm-lowdb.svg)](https://npmjs.org/package/w-orm-lowdb
[![npm download](https://img.shields.io/npm/dm/w-orm-lowdb.svg)](https://npmjs.org/package/w-orm-lowdb
[![jsdelivr download](https://img.shields.io/jsdelivr/npm/hm/w-orm-lowdb.svg)](https://www.jsdelivr.com/package/npm/w-orm-lowdb

## 定位
以lowdb(JSON檔)為後端之w-orm系列資料庫操作套件

## 何時用 / 不適用
- 適用:數據量小,要以單一 JSON 檔保存、可直接開檔檢視,免架設資料庫伺服器
- 適用:測試、原型或單一程序之小型工具
- 不適用:多個程序併發寫入(序列化僅限同一程序,會整批遺失寫入),請改用 w-orm-mongodb 或 w-orm-postgresql
- 不適用:數據量大或寫入頻繁(每次寫入為整檔讀出、修改、整檔寫回),請改用 w-orm-lmdb、w-orm-level 或資料庫伺服器之後端

## API 一覽
<!-- wpt:api:start -->

| 名稱 | 參數 | 說明 |
| --- | --- | --- |
| WOrmLowdb | [opt], [opt.url], [opt.db], [opt.cl], [opt.useCache], [opt.autoGenPk], [opt.logDetail], [opt.funLog] | 操作資料庫(lowdb) |

<!-- wpt:api:end -->

## Keypoint

本套件之寫入為「整檔讀出、記憶體修改、整檔寫回」，lowdb 本身無條件寫入亦無檔案鎖，故原子性須由套件自行提供，其適用範圍如下。

### 跨行程併發不成立

已確認跨行程併發不成立，因序列化佇列為 module 層之變數，僅同一行程內共享；不同行程各持一份而完全不互斥，lowdb 亦未使用任何檔案鎖。**多個行程操作同一資料庫檔案時，請自行確保同時只有一個寫入者。**

失效之具體後果有二，兩者皆已實機重現：

1. **整批遺失（lost update）**：兩行程各自持有寫入前之整檔快照，後寫者將自己的快照整檔覆蓋回去，前寫者於其間所寫入之數據**整筆消失**，非個別欄位失準。
2. **寫檔拋錯而整批 reject**：lowdb 之寫檔委由 steno，其暫存檔名由資料庫檔名推導（`db.json` 對應 `.db.json.tmp`），故兩行程**共用同一個暫存檔**；一方完成 rename 後，另一方之 rename 即因來源已不存在而拋 `ENOENT`，該次操作整批 reject。

實測依據（Windows 11、Node v24.19.0、lowdb 7、steno 4.0.2）：兩個獨立行程對同一檔案各循序 `insert` 200 筆（共 400 筆），以同一時間點起跑，連續 3 輪皆有一方以 `ENOENT: no such file or directory, rename '....db.json.tmp' -> '...db.json'` 中止，最終資料表分別為 200、200、281 筆（遺失 200、200、119 筆），發生率 3/3。

**建議之迴避方式**：

- 單一寫入者：由單一行程負責全部寫入，其餘行程僅讀取。
- 呼叫端自備跨行程鎖，包覆每一次寫入呼叫。
- 確需多行程寫入者，改用具備跨行程原子性之後端，如 w-orm-mongodb 或 w-orm-postgresql。

### 快取

`opt.useCache` 開啟時，`select` 與 `selectByPk` 之快取為行程內狀態：同一行程內對同一檔案、同一資料表之任何寫入皆使快取失效，不論由哪個實例寫入；他行程之寫入則不會，故縱使僅由他行程寫入亦可能讀到過期數據。該選項預設關閉，僅適用於單程序操作。

### 資料庫檔案 (The database file)

- 同一個檔案以不同寫法給予者(相對與絕對路徑、`.` 與 `..`、經目錄連結，及 Windows 之大小寫)，同一行程內之各實例共用同一佇列依序操作，不會互相覆蓋。
- 檔案不存在或尚未有該資料表者，視為空表。
- 檔案內容之根須為物件，該資料表之值須為陣列；不合者任何操作皆整批 reject，`error` 事件恰一次，不寫檔，訊息為 `invalid database file: root must be an object` 或 `invalid database file: table must be an array`。同一檔案內其他資料表之值不檢查，原樣保留。
- 內容不是合法 JSON 者(含空檔)，任何操作皆以 JSON 剖析錯誤整批 reject，不寫檔。

### 條件(find)白名單 (Condition whitelist)

`select` 與 `delAll` 共用同一個 `find` 條件與同一道檢核，於呼叫入口執行(任何讀取之前，不占用序列化佇列)。檢核為 `wsemi` 之 `cvOrmFind`(w-orm 系列共用)，其後查詢與刪除只使用檢核所回傳之複本，不再讀取呼叫端傳入之物件。條件不在白名單內者整批 reject，訊息為 `invalid find: <原因> at [<路徑>]`，於 reject 之前發出一次 `error` 事件，不讀取資料庫檔案、不刪除任何數據，亦不發出 `change` 事件。

接受：

- 未給、`undefined`、`{}`：全部數據。`delAll()` 不給條件即刪除全部，須審慎使用、非必要不用；可先以 `select(find)` 確認 `delAll(find)` 之命中範圍(`useCache` 開啟且他行程已寫入時，`select` 可能回傳快取而與 `delAll` 直讀資料庫所見不同)。
- 欄位等值 `{ 欄: 純量 }`，多欄為 AND。純量為字串(不含 NUL 字元與孤立代理字元)、有限數字、布林、有效 `Date`(年份須介於 0000–9999，範圍外 reject，見下方 Date 節)；`null` 僅可用於欄位等值、`$eq`、`$ne`。
- 欄位運算子 `$eq $ne $gt $gte $lt $lte`(值為純量)與 `$in $nin`(值為純量陣列；`$in: []` 恆假、不命中任何數據，`$nin: []` reject)。同欄多個運算子為 AND。
- 文件層 `$and`、`$or`：值為條件物件之非空陣列，可巢狀。
- 欄名須符合 `^[\p{L}_][\p{L}\p{M}\p{N}_]*$`，長度不超過 128，且不為 `__proto__`；`'o.k'` 之點路徑不是欄名。
- 上限：巢狀深度 32、`$and`/`$or` 項數 1000、`$in`/`$nin` 項數 10000、節點總數 100000。

整批 reject：非條件物件之值(`null`、陣列、字串、數值、布林、函數、`Date`、`RegExp`、`Map`、`Set`、類別實例等)；白名單外之運算子(`$not $nor $regex $options $exists $where $expr $type $mod $elemMatch $size $all` 等)；欄位層 `$and/$or`；`undefined`、`NaN`、`Infinity`、無效 `Date`、年份小於 0 或大於 9999 之 `Date`(如 `new Date(8.64e15)`)、`BigInt`、函數、`Symbol`、`RegExp` 之值；陣列值或巢狀物件之等值；`$nin: []`、`$and: []`、`$or: []`、`$and`/`$or` 內之 `{}`、`{ 欄: {} }`；`$gt $gte $lt $lte $in $nin` 內之 `null`；Symbol 鍵、存取器、不可列舉鍵、稀疏陣列。

Date：本套件以 JSON 存檔，Date 存入後為 ISO 字串(`toISOString()`)；條件內之 Date 於入口檢核之後、查詢之前轉為同一格式之 ISO 字串(只轉換檢核所回傳之複本，不改動呼叫端之物件)，故 `{ d: new Date(...) }`、`$gte`、`$in` 等皆可命中。注意 Date 條件等同於其 ISO 字串條件，以字串字典序比較：① 與字串型欄位亦會比較(`{ d: { $lt: new Date(...) } }` 可能命中 `d` 為字典序較小之字串的數據)，欄位混放 Date 與字串時請勿用 Date 條件刪除；② 字典序僅在 Date 介於西元 0000–9999 年時等於時間序(此範圍內 `toISOString()` 恆為 24 字元 `YYYY-MM-DDTHH:mm:ss.sssZ`；範圍外輸出 `+yyyyyy-`、`-yyyyyy-` 前綴，字典序與時間序顛倒)。

- **條件側 fail-closed**：條件內任何位置(欄位等值、`$eq $ne $gt $gte $lt $lte`、`$in $nin` 之元素、`$and`/`$or` 內)之 `Date` 年份小於 0 或大於 9999(如 `new Date(8.64e15)`、`new Date(-8.64e15)`、`-000001` 年、`+010000` 年)，`select` 與 `delAll` 皆整批 reject，訊息為 `invalid find: Date year is out of range 0000-9999 at [<路徑>]`(不回顯值)，於讀檔之前 reject，不讀檔、不刪除、不改寫資料庫檔、不發出 `change` 事件。邊界 `0000-01-01T00:00:00.000Z` 與 `9999-12-31T23:59:59.999Z` 接受。此檢核屬本套件轉譯層(共用檢核 `cvOrmFind` 接受一切有效 `Date`)。例如修正前 `delAll({ t: { $gt: new Date(8.64e15) } })`(意為「晚於最大日期」，應無命中)會因字典序顛倒而刪除所有帶日期之數據，現改為 reject。
- **數據側**：寫入(`insert`、`insertBulk`、`save`)範圍外 `Date` 自 1.0.34 起整批 reject，見下節「寫入數據之 Date」。**資料庫檔內既有之範圍外 `Date` 字串(舊版存入者)仍無法以 `Date` 條件正確比較**：例如舊版以 `new Date(8.64e15)` 作「永不過期」哨兵存入之 `'+275760-…'`，範圍內之條件 `{ expireAt: { $lt: 現在 } }` 仍會因字典序命中哨兵(`'+275760-…' < '2026-…'`)，`delAll` 會將其刪除。此限制是雙向的：既可能誤命中(上例)，亦可能漏命中(例如 `{ t: { $gt: new Date('9999-12-31T23:59:59.999Z') } }` 不會命中 `'+275760-…'` 之資料)，範圍外資料彼此間的順序亦不可靠。請自行清理或改寫既有資料，清理方式見下節。

### 寫入數據之 Date (Date in written data)

自 1.0.34 起，`insert`、`insertBulk`、`save`(含自動插入與更新既有)於寫入前檢核數據內**任何深度**(頂層欄位、巢狀物件、陣列內)之 `Date`：年份須介於 0000–9999(此範圍內序列化後恆為 24 字元 `YYYY-MM-DDTHH:mm:ss.sssZ`，字典序等於時間序)。年份小於 0 或大於 9999 者(如 `new Date(8.64e15)`、`new Date(-8.64e15)`、`-000001` 年、`+010000` 年)整批 reject(fail-closed，與條件側一致)：

- 訊息為 `invalid data: Date year is out of range 0000-9999 at [<路徑>]`，路徑形如 `data[0].expireAt`、`data[2].list[1].t`(輸入為單一物件時視為長度 1 之陣列；物件之鍵非一般識別字者以 `["a.b"]` 表示)，不回顯值。於 reject 之前發出一次 `error` 事件，不發出 `change` 事件。
- 整批中任一筆含範圍外 `Date` 即整批 reject，不讀檔、不寫檔，資料庫檔不變。`save` 即使因 `autoInsert: false` 而主鍵不存在(不會寫入)亦先經同一檢核。`autoGenPk: false` 而缺主鍵者仍先以缺主鍵訊息 reject。
- 邊界 `0000-01-01T00:00:00.000Z` 與 `9999-12-31T23:59:59.999Z` 接受。無效 `Date`(`Invalid Date`)處置不變，序列化為 `null` 存入。
- 只檢核 `Date` 物件，以 `JSON.stringify`(即實際寫入之序列化)之結果判定：已是字串者(如讀出後再存回之 `'+275760-09-13T00:00:00.000Z'`)、`Map`/`Set` 內之 `Date`(序列化為 `{}`)、非 `Date` 之 `toJSON` 物件(含 `Buffer`)之輸出皆不檢核；`TypedArray`、`DataView` 上另掛之屬性不存入，亦不檢核。刻意構造之物件(自訂 `toJSON` 回傳含 `Date` 之物件、依屬性鍵或狀態回傳不同值之 `toJSON`、`Proxy` 包裝之 `Date`、`cloneDeep` 不複製之物件)不在檢核範圍。
- 原因：範圍外 `Date` 存為 `+yyyyyy-…`、`-yyyyyy-…` 字串後，字典序與時間序顛倒。例如以 `new Date(8.64e15)` 作「永不過期」哨兵，`delAll({ t: { $lt: new Date() } })` 會因字典序把它當成過去而刪除。「永不過期」請改用 `null`，或範圍內之 `new Date('9999-12-31T23:59:59.999Z')`(此二者不會被 `{ t: { $lt: 現在 } }` 命中，但仍會被 `$ne`、`$nin` 命中，依條件自行斟酌)。

**既有資料不遷移、不改讀取**：1.0.34 起寫入拒收，但資料庫檔內已存在之範圍外 `Date` 字串仍有字典序風險，請自行清理或改寫。例如 `let rows = (await wo.select()).filter((v) => /^[+-]\d{6}-/.test(v.t))` 找出欄位 `t` 為範圍外字串者(巢狀欄位同理自行走訪)，再 `for (let v of rows) { await wo.save({ id: v.id, t: null }) }` 或以範圍內之值覆寫。

語意為 MongoDB 式：`{ f: null }` 命中 `f` 為 `null` 或缺欄之數據，`$ne: x`(x 非 `null`)與 `$nin` 亦命中欄位為 `null` 或缺欄之數據，`$ne: null` 則排除之。欄名同於 `Object.prototype` 成員者(`constructor`、`toString`、`hasOwnProperty` 等)，數據無此自有欄位時視為缺欄。欄位值為陣列時，純量與 `$in` 條件仍以元素比對(`{ tags: 'x' }` 命中 `tags: ['x', 'y']`)。欲在 `w-orm-*` 各後端得到相同結果，請明確寫出：排除 null/缺欄用 `{ $and: [{ f: { $ne: null } }, { f: { $ne: x } }] }`，含 null/缺欄用 `{ $or: [{ f: null }, { f: { $ne: x } }] }`。

### 字串良構 (Well-formed strings)

JavaScript 字串可含孤立代理字元(lone surrogate，即成對代理被拆開後只剩一半，如 `'a\uD800'`，`isWellFormed()` 為 `false`)。lowdb 以 JSON 檔存放，孤立代理字元可保真(寫入以 `\ud800` 轉義，讀回仍為孤立代理)，本身不會造成主鍵相撞；但 w-orm 系列其他後端(UTF-8、BSON 儲存)會把它改寫為 U+FFFD，使不同主鍵寫成同一鍵、文件內相異鍵名撞鍵、寫入值與讀回值不同。為使同一應用更換後端時資料行為一致，系列規則為一律拒收，本套件亦同，於任何讀取與寫入之前檢核，檢核為 `wsemi` 之 `chkOrmStr`、`chkOrmData`(w-orm 系列共用)：

- **主鍵 `id`**：不得含孤立代理字元，亦不得含 NUL 字元(U+0000)，與 `find` 同標準；不隨 `autoGenPk` 改變。
- **寫入資料**(`insert`、`insertBulk`、`save`)：任何字串值與鍵名(含巢狀物件、陣列元素、`Map`/`Set` 項目、`Error`/`RegExp` 之文字)不得含孤立代理字元；值與鍵名內之 NUL 不在此規則拒收範圍。
- **`opt.url`、`opt.db`、`opt.cl`**：含孤立代理字元者建構時 throw `invalid opt.<名>: string contains lone surrogate`，不建立任何檔案。
- U+FFFD 本身與成對代理(emoji、CJK 擴充 B 區以後之罕用字)為良構，照常接受。

拒收之處置與既有「無效主鍵」同形，訊息為固定詞彙、不回顯值：

| 呼叫 | 結果 |
|---|---|
| `insert`、`insertBulk` | 整批 reject，不寫入任何一筆；於 reject 之前發出一次 `error` 事件 |
| `save`、`del` | 該筆 `ok: 0` 附 `err`，同批其他筆照常處理 |
| `selectByPk` | 回傳 `null`(不 reject、不發事件) |
| `select`、`delAll` | 不變：`invalid find: <原因> at [<路徑>]` |

訊息為 `invalid id: <原因> at [data[<k>].id]` 與 `invalid data: <原因> at [data[<k>].<路徑>]`(`<k>` 為批次索引，單一物件呼叫為 `data[0]`；不合格之鍵名以 `<invalid key>` 表示)，`<原因>` 為 `string contains lone surrogate`、`string contains NUL`(僅主鍵)、`not a string` 或 `string is empty`(`del` 之 `id` 未給、非字串或空字串；取代原本回顯值之 `can not delete by invalid id[...]`)。同批以索引最小之不合格筆為準，同一筆內主鍵先於資料；與 Date 範圍檢核並存時，Date 範圍檢核先於良構檢核。

**既有資料不遷移、不改讀取**：本規則實施前以孤立代理字元為主鍵寫入者，因本套件保真而仍留在檔案內，`select` 仍讀得到。檢出：`(await wo.select()).filter((r) => typeof r.id === 'string' && !r.id.isWellFormed())`。因孤立 `id` 本身已不可作為 `del`、`selectByPk` 之參數(被拒)，清除須依該列之其他欄位 `delAll({ 欄: 值 })`，或 `delAll()` 清空整表，或直接改檔；若該列只有 `id` 欄，則僅能 `delAll()` 或改檔。已存入之值內孤立代理字元仍保真，對該列未含該欄之 `save` 更新照常成功(只檢核本次寫入之內容，不連坐檢核既有內容)。**主鍵含 NUL 之舊列**(原可保真存入)亦不再可由主鍵定址(`selectByPk` 回 `null`、`del` 該筆 `ok: 0`)；其 `id` 為良構故上述 `isWellFormed` 檢出法不涵蓋，可改以 `r.id.includes('\u0000')` 檢出，清除同樣須依其他欄位 `delAll({ 欄: 值 })`、`delAll()` 或改檔。

已知限制：`String` 包裝物件(`new String('...')`)僅檢核其字串值、不解包；`toJSON` 或自訂序列化之輸出不檢核。

### 儲存位置之設定 (Options that decide where the rows are stored)

`opt.url` 為資料庫檔案之路徑，`opt.db`、`opt.cl` 組成檔內之鍵 `<db>:<cl>`。給了而無效者一律拒絕，不改用預設，資料不會寫進沒有指定之位置。建構時同步 throw，不建立任何檔案，訊息不含所給之值：

| 所給 | 結果 |
|---|---|
| `opt` 為 `undefined`、`null` | 全部用預設 |
| `opt` 不是物件(字串、數字、函數、陣列，及 `Map`、`Date`、`Blob` 等內建型別之值) | throw `invalid opt: must be an object` |
| `url`、`db`、`cl` 為 `undefined`、`null` | 用預設 `./db.json`、`worm`、`test` |
| `url`、`db`、`cl` 不是字串，或為空字串 | throw `invalid opt.<名>: must be a non-empty string` |
| `url`、`db`、`cl` 含孤立代理字元 | throw `invalid opt.<名>: string contains lone surrogate` |
| `url` 之任一段(以 `/` 與 `\` 分段)以點結尾，如 `k.json.`、`a./b.json` | throw `invalid opt.url: must not end with a dot` |
| `db`、`cl` 含冒號 | throw `invalid opt.<名>: must not contain a colon` |

只有空白之字串，以及 `url` 之段落為 `.`、`..` 者照收。每個設定只讀一次。

`url` 為相對路徑者(含預設)以建構當時之工作目錄為準，其後以 `process.chdir` 切換工作目錄不影響該實例。

- 以點結尾之 `url` 於各平台皆拒絕：檔案總管等 Windows 程式去除結尾之點，開到的是另一個檔。
- 冒號為鍵 `<db>:<cl>` 之分隔字元：`db: 'a:b', cl: 'c'` 與 `db: 'a', cl: 'b:c'` 之鍵同為 `a:b:c`，兩個資料表會寫在一起。檔案內既有之鍵不受影響，照原樣保留。
- 只有大小寫不同之名稱(`k`、`K`)不在檢查之列：在 Windows 等不分大小寫之檔案系統，兩者為同一個檔案；`db`、`cl` 則區分大小寫。

### 輸入之複製時點 (When the input is copied)

`insert`、`insertBulk`、`save`、`del` 之資料與選項，以及 `select`、`delAll` 之條件，皆於呼叫當下(回傳 Promise 之前)讀取並複製，`w-orm-*` 系列一致。呼叫返回後即可改動或重複使用所給之物件(含 `Buffer`)，不必等寫入完成。

- 尚未完成之每次呼叫各持有一份複本：同時送出 100 次、每次 1 MB 之 `Buffer`，約多用 100 MB 記憶體。大量寫入請逐次 `await`。字串之內容不複製。
- 欄位值為 `Error`、`URL` 或帶自訂 `Symbol.toStringTag` 之物件者不複製，寫入時才讀取其內容；含此類值之列請於寫入完成後才改動。列本身帶自訂 `Symbol.toStringTag` 者照常複製其自有欄位。
- 位元組值(`Buffer`、型別陣列、`ArrayBuffer` 等)只複製其位元組，另掛於其上之屬性不存入；內容不能讀取者(緩衝區已分離，或縮小至容不下該值)整批 reject(`invalid data: must be a readable value`)。
- 檢核與寫入皆用該複本，且只讀取自有可列舉之欄位；原型上之存取器不會被呼叫，其值不存入。
- 資料與選項不可讀者，仍於輪到該次操作時才 reject 並發 `error` 事件，次序在先前各次呼叫之後；`select`、`delAll` 之條件不合者，於呼叫當下即 reject 並發 `error` 事件。

### 主鍵之未帶與給了、不可讀之輸入 (Given primary key and unreadable input)

**主鍵 `id` 只有三種「未帶」**：`undefined`、`null`、空字串(含鍵不存在)。`autoGenPk` 為 `true`(預設)時自動產生；為 `false` 時整批 reject(`can not <入口> by data[<k>] without valid id when autoGenPk is false`，`save` 亦同)。

**主鍵只認自有可列舉之資料屬性**：列之 `id` 為繼承(在原型鏈上，如 `Object.assign(Object.create({ id: 'a9' }), { name: 'n' })`，或類別原型上之 getter〔不會被呼叫〕、資料屬性)或自有不可列舉者，一律視為「未帶」，不論繼承值為字串、數字或物件：`autoGenPk` 為 `true` 時補新主鍵並以自有屬性存入，為 `false` 時依上列「未帶」之訊息整批 reject；`del` 對繼承之有效字串 `id` 視為未給(該筆 `ok: 0`，`err` 為 `invalid id: not a string at [data[<k>].id]`)，不刪除同值之既有列；`selectByPk` 收純量 `pk`，不受影響。自有可列舉之 `id`(含遮蔽繼承者、自有存取器經複製成資料屬性)行為不變。原因：資料以 JSON 存檔，只存自有屬性；若把繼承之 `id` 當成已帶，會存入沒有 `id` 欄之列(主鍵遺失)，或與資料庫內同值之既有列衝突(`insert` 靜默跳過、`insertBulk` 整批 reject、`save` 覆寫該既有列、`del` 刪除該既有列)。

**「給了」而非字串者一律拒絕，不補值、不替換為新主鍵**(數字、布林、物件、陣列、`String` 包裝物件、`Symbol`、`BigInt`、`Date`、函數等)：主鍵為資料之身分，呼叫端給了錯值卻被換成新主鍵寫入，事後無從對應。不隨 `autoGenPk` 改變，訊息為固定詞彙 `invalid id: not a string at [data[<k>].id]`，不回顯值；失敗通道依各入口既有者：

| 呼叫 | 給了而非字串之 `id` |
|---|---|
| `insert`、`insertBulk` | 整批 reject，不寫入任何一筆；於 reject 之前發出一次 `error` 事件，不發 `change` |
| `save`、`del` | 該筆 `ok: 0` 附 `err`(`save` 不再補新主鍵插入)，同批其他筆照常處理 |
| `selectByPk` | 回傳 `null`(不 reject、不發事件) |

**呼叫端給的值不可讀**(讀取即拋錯：拋錯之 `Symbol.toStringTag`、已撤銷之 `Proxy`、陷阱拋錯之 `Proxy`、唯一元素之 getter 拋錯之陣列等)者，不被當成「輸入無效」而早退、也不被當成選項預設值，而依原失敗通道以固定詞彙拒絕(不含拋出者之原訊息與值)；可讀而型別不符者(數字、字串等)行為不變，惟 `opt` 與 `opt.url`、`opt.db`、`opt.cl` 給了而無效者拒絕，見〈儲存位置之設定〉：

| 輸入 | 不可讀時 |
|---|---|
| `insert`、`insertBulk`、`save`、`del` 之 `data`(頂層，及資料內之 `id`、列、陣列元素、欄位值等巢狀值於複製時讀取而拋錯者) | 整批 reject(`invalid data: must be a readable value`)，`error` 事件恰一次(`data` 引數為 `null`)，資料庫不變，不補值、不替換 |
| `insert` 之 `option.returnList`、`save` 之 `option.autoInsert` | 整批 reject(`invalid option.<名>: must be a readable value`)，`error` 事件恰一次(`data` 為 `null`) |
| `selectByPk` 之 `pk` | reject(`invalid pk: must be a readable value`)，`error` 事件恰一次(`data` 為 `null`) |
| `opt.url`、`opt.db`、`opt.cl`、`opt.useCache`、`opt.autoGenPk` | 建構時同步 throw(`invalid opt.<名>: must be a readable value`) |

**選項容器本身不可讀**(`option`、建構時之 `opt` 為已撤銷之 `Proxy`、`get` 陷阱拋錯等，讀其成員即拋錯)者，訊息為 `invalid option: must be a readable value`(`insert`、`save` 之 `option`；`insert` 讀 `option` 先於判定 `data`，`save` 先判定並複製 `data` 再讀 `option`；無數據時亦讀取)與 `invalid opt: must be a readable value`(建構時同步 throw)；**容器可讀而其成員為拋錯之存取器**(`opt.<鍵>`、`option.returnList`、`option.autoInsert`)者，訊息為 `invalid <容器>.<鍵>: must be a readable value`；皆走原失敗通道，不轉出存取器或陷阱拋出之文字。

**資料內巢狀之不可讀值**(`id` 值、列之成員、陣列其後之元素、各欄位值為已撤銷之 `Proxy` 或拋錯之存取器等)由複製資料時讀取，其拋錯者與頂層 `data` 不可讀同一通道(`invalid data: must be a readable value`，`error` 事件恰一次且 `data` 引數為 `null`，資料庫不變)；複製處不分辨拋出之原因，故無法複製者(原型為 `null` 之 `Date`、過深之巢狀等)亦同此訊息。複製之後由值之 `toJSON` 等方法所拋出之外來值，維持原通道與原訊息(經診斷遮罩，見下節)。**入口階段(`option` 之讀取、`data` 之判定與複製)之拒絕，`error` 事件之 `data` 引數一律為 `null`**(不把不可讀之值交給訂閱函數)；入口階段之後之拒絕(如 `invalid id`、Date 年份範圍外)與逐筆失敗，`data` 維持為複製或該筆，不變。

### 輸入之列與未給之欄 (Rows and fields that are not given)

適用於 `insert`、`insertBulk`、`save`、`del`，`w-orm-*` 系列一致：

| 輸入 | 處置 |
|---|---|
| 同一物件於一批內出現多次而未帶 `id`，如 `insert([row, row])` | 各自為一列，各自補 `id`；呼叫端之物件不被改寫。帶 `id` 者為同批同主鍵：`insert` 跳過後者，`insertBulk` 整批 reject，`save` 依序套用 |
| 值為 `undefined` 之欄 | 視為未給：新增之列不存入該鍵；`save` 既有之列保留庫內之值，且不計為變更。要清空欄位者給 `null` |
| 巢狀物件內值為 `undefined` 之鍵 | 不存入該鍵，不論深度。`save` 以給了之物件整個取代庫內之欄，故庫內同名之巢狀鍵不保留 |
| 陣列內之 `undefined` 與空位 | 保留位置，存為 `null`；`save` 更新既有陣列時亦同，該位置原有之元素不保留 |
| `[{}]`(唯一之元素為沒有可列舉欄位之物件) | 一列沒有主鍵之資料：`insert`、`insertBulk`、`save` 補 `id` 後寫入(`autoGenPk` 為 `false` 者整批 reject)，`del` 該筆 `ok: 0` |
| 陣列內有元素不是物件，如 `[{ id: 'a' }, null]`、`[5]`(數字、字串、陣列、函數、`Date`、`Map`、`Blob`、`URL` 等皆是；內建型別之值與其子類別之實例，不論有無欄位) | `insert`、`insertBulk`、`save` 整批 reject(`invalid data[<k>]: must be an object`)，`error` 事件恰一次，不寫入任何一筆，與 `autoGenPk` 無關；`del` 該筆 `ok: 0` |
| 帶自訂 `Symbol.toStringTag` 之物件 | 有自有可列舉欄位者為一列，存入其自有欄位；是否為陣列只看 `Array.isArray` |
| 帶 `toJSON` 函數之列 | 存入其輸出，該輸出須保有同一 `id`；否則 `insert`、`insertBulk` 整批 reject 而不寫入任何一筆，`save` 該筆 `ok: 0`，訊息為 `can not <入口> by data[<k>] whose toJSON does not keep the id`。`save` 更新既有之列時只取自有欄位，不使用類別原型上之 `toJSON` |
| 無數據：`[]`、`{}`、`[null]`、`['']`、`[NaN]`、`[[]]`，及不是物件亦不是陣列者，含單獨給予之內建型別之值(`Date`、`Map`、`Blob` 等) | 不寫入亦不發事件：`insert`、`insertBulk` 回 `{ n: 0, nInserted: 0, ok: 1 }`(`insert` 之 `returnList` 為 `true` 者回 `[]`)，`save`、`del` 回 `[]`；惟 `insert`、`save` 之 `option` 不可讀者仍整批 reject |
| `save` 同批內 `id` 相同者 | 依輸入次序套用，以最後一筆為準；較後者未給之欄保留較前者所寫之值 |

`change` 事件於操作整批成功後發出，含 0 筆異動者(實際筆數看 `res`)；其 `data` 為輸入之複本，值為 `undefined` 之鍵仍在其內；`res` 為回傳值之複本，監聽者改寫之不影響回傳值。

`change` 與 `error` 之每個監聽者皆會收到事件。監聽者拋錯，或 `async` 監聽者之 Promise 被拒絕，皆不影響操作之結果與其他監聽者，亦不會成為未處理之拒絕，只各輸出一次診斷(見下文)；操作不等待 `async` 監聽者完成。

### `save` 之更新與比對 (How `save` updates and compares)

- 更新既有之列時，有給之欄以新值整個取代，不分純量、陣列、物件，不往內合併；未給之欄(含值為 `undefined` 者)保留庫內之值。
- 只改物件欄之一個鍵者，先讀出再整欄寫回：

  ```alias
  let u = (await wo.select({ id: 'u1' }))[0]
  await wo.save({ id: 'u1', conf: { ...u.conf, size: 14 } })
  ```

- 只存入列之自有可列舉欄位，原型上之欄位(如類別原型之 getter)不存入。
- 存入後之內容與庫內相同者不寫入而回 `nModified: 0`，含 `Date`、`NaN`、`Map`、`Buffer` 等經 JSON 存入後會改變之值者亦同。
- 列自有 `toJSON` 函數者，以其輸出與庫內比對，相同者同樣不寫入；`toJSON` 每列只執行一次。
- `option.autoInsert` 僅嚴格之 `false` 才不插入；未給或給了而不是布林者(`null`、`0`、`''` 等)取預設 `true`；值不可讀者整批 reject。

### 讀回之型別與所給者不同之值 (Values that read back as another type)

本套件以 JSON 存檔，下列之值於任何深度皆同；內容不存入者不報錯：

| 給了之值 | 讀回 |
|---|---|
| `Date` | ISO 字串 |
| `NaN`、`Infinity`、`-Infinity` | `null` |
| `Buffer` | `{ type: 'Buffer', data: [1, 2] }`，`data` 為各位元組 |
| `Uint8Array`、`Float64Array` 等型別陣列 | 以索引為鍵之物件，如 `{ '0': 1, '1': 2 }` |
| `Map`、`Set`、`RegExp`、`Error`、`Blob`(含 `File`) | 只存入其自有可列舉屬性，沒有者為 `{}`；內容(`Map` 之項目、`Error` 之 `message` 等)不存入。系統錯誤之 `code`、`path` 即為此種屬性，會存入，並與一般欄位同樣檢核 `Date`、字串與 `BigInt` |
| `ArrayBuffer`、`SharedArrayBuffer`、`DataView` | `{}`，內容與另掛於其上之屬性皆不存入 |
| `BigInt`，與元素為 `BigInt` 之型別陣列 | 不能存入，`insert`、`insertBulk`、`save` 皆整批 reject，不論其後是否需要寫檔；`save` 中已判為該筆失敗者(主鍵或字串不合格)不寫入，不計；`Map`、`Set` 之內容不存入，其內者不計。帶 `toJSON` 之列依實際存入者判定：新增時為其輸出，`save` 更新既有之列時為其自有欄位 |

要保存二進位內容者，先自行轉為字串(如 Base64)。

### 診斷輸出與錯誤值之遮罩：`opt.logDetail` 與 `opt.funLog` (Diagnostic output)

遮罩與診斷輸出之實作為 **wsemi 之共用函數**(`getDiag`、`getDiagSecrets`、`maskDiagText`、`maskDiagCopy`、`maskDiagErr`、`getDiagBriefErr`)，本套件只宣告「秘密來源(資料庫檔案位置)、`safeKeys` 與呼叫點」，不自行實作遮罩。選項語意、摘要規則、細節拷貝之形態處置與上限、已知限制，以 wsemi 之 `getDiag` 等函數之 JSDoc 與其規則帳本為準，本節只述本套件之接線。

本套件唯一會寫 console 之情形，是 `change` 或 `error` 事件之**訂閱函數自行拋錯，或其回傳之 Promise 被拒絕**(不影響該次操作之結果與其他訂閱函數，每次各輸出一則診斷；兩站皆輸出至 stdout，即 `console.log`)。服務之 console 常被日誌系統收集，而訂閱函數拋出之錯誤常夾帶它剛處理的資料(主鍵、使用者識別、欄位值)與堆疊，故預設只輸出固定標籤與不含個資之摘要：

| 項目 | 預設 | 說明 |
|---|---|---|
| 訂閱函數拋錯時 | `change handler threw { mode: 'insert', errType: 'Error' }` 或 `error handler threw { mode: 'select', errType: 'Error' }` | 摘要只含操作別(`mode`)、錯誤類別名稱(`errType`，僅內建錯誤類別名〔`Error`、`TypeError`、`RangeError`、`SyntaxError`、`ReferenceError`、`EvalError`、`URIError`、`AggregateError`〕照列，自訂類別名一律列 `Error`；拋出之值非錯誤者為 `string`、`object`、`null` 等型別，`Proxy` 為 `Proxy`)與機器代碼(`errCode`，只取自 `Error` 之自有屬性 `code`，且限系統錯誤名〔`ENOENT`、`EACCES`、`EAI_AGAIN`、`E2BIG` 等〕與 Node 內部代碼之明確集合；整數、`E` 後接數字者〔如 `E123456789`〕、不在集合內之字串、一般物件之 `code` 一律不列，有才列)；**不含**資料值、`id`、訊息文字與堆疊 |
| `opt.logDetail` | `false` | 須為 `true` 才生效，其餘值忽略。`true` 時改為 `console.log(標籤, 細節)`，細節為訂閱函數拋出之值的**遮罩拷貝**(見下)。可能含資料值與 `id`，**僅供除錯** |
| `opt.funLog` | 無 | 函數 `(label, safe, detail)`，須為函數才生效，其餘值忽略。給予時診斷輸出**只**交給它、不寫 console：`label` 為固定標籤，`safe` 為上述摘要，`detail` 為完整細節(訂閱函數拋出之值之**遮罩拷貝**)，可由使用端遮罩後轉送至自己的日誌。`funLog` 拋錯，或回傳 reject 之 promise，皆不影響操作 |

**資料庫檔案位置於診斷輸出一律遮罩**：本套件無帳號與密碼，`opt.url`(資料庫檔案路徑)即連線字串，以 `paths` 向 wsemi 宣告。`opt.url` 之原值、其絕對路徑、`path.normalize` 後之相對路徑、lowdb 底層寫檔所用之暫存檔路徑(`<目錄>/.<檔名>.tmp`，寫檔失敗之系統錯誤訊息會帶它)，及其斜線與反斜線互換、磁碟機代號大小寫互換、UNC 命名空間、JSON 跳脫、`encodeURI`(`file:///` 網址之路徑段)、`encodeURIComponent` 之形式，出現在 `logDetail` 之輸出或 `funLog` 之 `detail`(含字串值、屬性鍵、Symbol 描述與值、巢狀物件、陣列之附加屬性、`cause`、包裝物件)時，皆以 `***` 取代(`file:///` 等前綴不屬路徑而保留)。路徑大小寫其餘部分之改寫、`8.3` 短檔名不在遮罩範圍。建構函式之錯誤訊息(`invalid opt.url: string contains lone surrogate` 等)本為固定詞彙，不回顯 `opt.url`。

**對外之錯誤值(reject、`error` 事件之訊息、`save` 與 `del` 逐筆之 `err`)只遮憑證，不遮儲存路徑**：外來值(lowdb 與檔案系統之錯誤，或你的資料觸發之拋錯，如損毀之資料庫檔之 JSON 剖析錯誤帶出檔案內容片段)其內之憑證——`scheme://帳密@網址`、`password=`、`token=`、`"password":` 一類憑證鍵值對、`Bearer` 權杖——以 `***` 取代。無須遮罩者 reject 之錯誤物件**身分不變**；含憑證者 reject 同類別之副本(`instanceof` 與 `code` 等自有屬性同，訊息與 `stack` 已遮罩，不改動你的原物件)。儲存路徑不屬憑證，故檔案系統錯誤之 `err.path` 與訊息中的路徑照舊完整(需要時請由你自己的日誌策略處理)。套件自身以固定詞彙組成之錯誤(`invalid data: <原因> at [<路徑>]`、`can not insertBulk by existed id[<主鍵>]`、`invalid find: …` 等)**原樣、不經遮罩**。

`detail` 為遮罩拷貝，不執行你的程式(不呼叫 getter 與自訂 `inspect`，不觸發 `Proxy` 的 trap)，大小有界(深度、節點數上限，超過者以 `'[Truncated]'` 標記)，副本不沿用你的原型：自訂 `Error` 子類別之副本其 `name` 屬性保留類別名，但 `util.inspect` 顯示為 `Error`；非 `Error` 之類別實例成為普通物件；函數、`Proxy`、二進位資料、`Promise` 等以標記字串代替。形態處置之完整規則與已知限制(私有欄位無法複製、`Error.prepareStackTrace` 之使用端 hook、短於 4 字元之憑證於對外錯誤值不遮、Node 低於 20.16 時 `Proxy` 不可偵測等)見 wsemi 之 `maskDiagCopy`、`maskDiagErr` 與 `getDiag` 之 JSDoc。

```alias
// 預設：console 只有標籤與摘要
let w = WOrmLowdb({ url: './db.json' })
w.on('change', () => { throw new Error('handler failed for user a@b.c') })
// console: change handler threw { mode: 'insert', errType: 'Error' }

// 除錯：console.log(標籤, 細節)，細節含 Error: handler failed for user a@b.c 與堆疊，資料庫檔案位置仍遮罩
let wd = WOrmLowdb({ url: './db.json', logDetail: true })

// 轉送至自己的日誌：細節請於送出前自行遮罩
let wf = WOrmLowdb({
    url: './db.json',
    funLog: (label, safe, detail) => {
        logger.info({ label, safe }) // safe 不含個資
        // detail 含完整原文，送出前請自行遮罩
    },
})
```

不在範圍：底層 `lowdb`、`mingo` 不自行輸出日誌；Node 本身之警告(如 `MaxListenersExceededWarning`)不經本出口。摘要之 `errType` 僅列內建錯誤類別名、`errCode` 僅列明確集合內之系統代碼，皆不是資料。

### 破壞性變更 (Breaking changes)

原本被接受或被靜默放行之條件，現改為 reject，不設過渡期。

- 變更(錯誤訊息，晚於 1.0.122，不提供相容選項)：`error` 事件之訊息與逐筆 `err`，拋出之值取不到訊息者(如你的 `toJSON` 拋出 `new Error('')`、空字串、`null`、`undefined`)，原本為 `Error`、空字串、`null` 或 `undefined`；現為 `unknown error`。拋出物件而沒有 `message` 者，原本為 `[object Object]`；現為其 JSON 文字，如 `{"code":"X"}`。`reject` 之值不變。以訊息文字判斷者，改依 `reject` 之值判斷。`Date` 範圍外之拒絕訊息，所指之鍵含不可見或會改變顯示次序之字元者(U+0085、U+200B、U+202E、U+2028 等)，原本原樣列出；現以 `?` 代之。
- 變更(帶 `toJSON` 之列與工作目錄，晚於 1.0.121，不提供相容選項；現行規則見上文〈`save` 之更新與比對〉、〈儲存位置之設定〉)：
  1. `save` 更新既有之列而該列自有 `toJSON` 函數者：原本輸出與庫內相同時仍寫入並回 `nModified: 1`，且 `toJSON` 執行 2 次；現不寫入而回 `nModified: 0`，且只執行 1 次。以 `nModified` 計數者留意。
  2. `opt.url` 為相對路徑者(含預設)，建構後切換工作目錄：原本其後之讀寫及於切換後之工作目錄；現一律以建構當時之工作目錄為準。須以切換後之工作目錄為準者，改為切換後才建構，或給絕對路徑。
  3. `opt.url` 為相對路徑者，讀寫檔案失敗時作業系統之錯誤(訊息與其 `path`)內之路徑：Windows 以外原本為相對路徑；現為絕對路徑。Windows 原即為絕對路徑。
- 變更(內建型別之值與不可讀之位元組值，晚於 1.0.120，`w-orm-*` 系列一致，不提供相容選項；現行規則見上文〈輸入之列與未給之欄〉、〈輸入之複製時點〉、〈儲存位置之設定〉)：
  1. 內建型別之值，即使掛有欄位亦不是一列：`Blob`、`File`、`URL`、`Headers`、`AbortSignal` 等與其子類別之實例，以及以內建類別之原型為原型之物件，如 `Object.create(Map.prototype)`、以函數寫成而原型為 `Object.create(Error.prototype)` 之類別。原本存入其自有欄位；現陣列內有此種元素者 `insert`、`insertBulk`、`save` 整批 reject `invalid data[<k>]: must be an object`，單獨給予者視為無數據，`del` 不刪除。`arguments` 於陣列內者亦同。改法為先取出欄位，如 `insert({ ...v })`。以 `class` 繼承 `EventTarget` 或自訂類別者不受影響。
  2. 位元組值所用之 `ArrayBuffer` 已縮小(`resize`)而容不下該值者：原本存為空值；現整批 reject `invalid data: must be a readable value`。改法為縮小前先取得複本。
  3. `opt` 為 `Blob`、`File`、`DOMException` 等內建型別之值者：原本照讀其上之 `url`；現建構時 throw `invalid opt: must be an object`。改法為給一般物件。
  4. `save` 之同一批內，前筆無法序列化(循環參照，或 `toJSON` 之輸出含 `BigInt`)而後筆以同一 `id` 取代該欄者：原本照常存入後筆；現以該錯誤整批 reject，不寫檔。改法為先移除該欄。
- 變更(批次之元素、資料庫檔案與輸入之檢核，晚於 1.0.119，不提供相容選項；現行規則見上文〈輸入之列與未給之欄〉、〈資料庫檔案〉、〈輸入之複製時點〉)：
  1. `insert`、`insertBulk`、`save` 之陣列內有元素不是物件者，如 `[{ id: 'a' }, null]`、`[5]`、`[new Date()]`：原本依元素之種類而異，可能存入一筆不完整之列，或以其他訊息 reject；現一律整批 reject `invalid data[<k>]: must be an object`，不寫入任何一筆。改法為呼叫前先濾除，如 `rows.filter((v) => v)`。以錯誤訊息判斷此情形者須改用新訊息。
  2. 帶自訂 `Symbol.toStringTag` 之物件：原本單獨給予者視為無數據而不寫入；現有自有欄位者為一列而寫入，`del` 則刪除該主鍵之列。不要寫入者先行濾除。
  3. 資料庫檔之根不是物件，或該資料表之值不是陣列者：原本 `insert` 可能回報成功而資料沒有存入，`delAll` 會以空陣列取代原值；現任何操作皆整批 reject 而不改動檔案。改法為修正檔案內容，或改用另一個檔案。
  4. 含 `BigInt` 之 `save`：原本不需要寫檔者(`autoInsert` 為 `false` 而主鍵不存在，或同批內由後一筆取代該欄)照常回傳；現一律整批 reject(已判為該筆失敗者不計)。改法為先轉為字串或數字。
  5. 緩衝區已分離之 `Buffer`(例如其 `ArrayBuffer` 已以 `postMessage` 轉移)：原本存為空值；現與其他緩衝區已分離之位元組值相同，整批 reject `invalid data: must be a readable value`。改法為轉移前先取得複本，或寫入完成後才轉移。
  6. 型別陣列與 `DataView` 上另掛之屬性，如 `Object.assign(new Uint8Array(2), { note: 'x' })`：原本隨索引鍵一併存入；現只存入其內容。改法為把該值放在列之另一欄。
  7. 類別原型上之 `id` 存取器(getter)：現不呼叫，該列視為未帶主鍵；`del` 該筆 `ok: 0`。改法為先轉為一般物件，如 `{ id: row.id, ...row }`。
  8. 一個訂閱函數拋錯時，同一事件之其餘訂閱函數照常收到該事件。以拋錯阻止其後之訂閱函數執行者，須改在各訂閱函數內自行判斷。
  9. 帶 `toJSON` 函數之列，其輸出沒有同一 `id` 者(例如類別之 `toJSON` 未列出 `id`)：原本照存；現 `insert`、`insertBulk` 整批 reject，`save` 該筆 `ok: 0`，訊息為 `can not <入口> by data[<k>] whose toJSON does not keep the id`。改法為令 `toJSON` 之輸出含 `id`，或先轉為一般物件。
- 變更(儲存位置之設定與事件，晚於 1.0.116，`w-orm-*` 系列一致，不提供相容選項；現行規則見上文〈儲存位置之設定〉)：
  1. `opt.url`、`opt.db`、`opt.cl` 給了而不是有內容之字串者(數字、`URL` 物件、空字串，例如設成空字串之環境變數)：原本忽略而用預設，資料寫進 `./db.json`而沒有任何提示；現建構時 throw `invalid opt.<名>: must be a non-empty string`。改法為給字串，或不給而用預設。先前以無效之值寫入者，資料在預設位置。
  2. `opt` 給了而不是物件者，如 `WOrmLowdb('./db.json')`：原本全部用預設；現建構時 throw `invalid opt: must be an object`。類別實例與無原型物件照收。
  3. `save` 之 `option.autoInsert` 之值不可讀者(已撤銷之 `Proxy` 等)：原本視同未給；現整批 reject(`invalid option.autoInsert: must be a readable value`)，`error` 事件恰一次。
  4. `change` 事件之第三個引數 `res` 改為複本：原本與回傳值為同一物件，監聽者改寫會改到呼叫端取得之回傳值；現不影響。以監聽者改寫回傳值者須改在呼叫端處理。
  5. 呼叫 `insert`、`insertBulk`、`save`、`del` 後、完成前改動所給之列或選項者(例如重複使用同一個物件或 `Buffer`)：原本於輪到該次操作時才讀取，呼叫之下一行所做之改動會存入，使用 `dist` 時 `Buffer` 於其後之改動亦會存入；現一律以呼叫當下之內容為準，見上文〈輸入之複製時點〉。先呼叫再補欄位之程式，須改為補完才呼叫。
  6. `opt.url` 之任一段以點結尾者(`k.json.`、`a./b.json`)：原本照收；現建構時 throw `invalid opt.url: must not end with a dot`。改法為將檔案改名(Windows 之檔案總管改不了此種名稱，可用 Node 之 `fs.renameSync`)，並改 `opt.url`。
  7. `opt.db`、`opt.cl` 含冒號者：原本照收，不同之組合可能共用同一組列；現建構時 throw `invalid opt.<名>: must not contain a colon`。改法為改用不含冒號之名稱；既有資料在檔案內以 `<db>:<cl>` 為鍵，將該鍵改為新名稱即可讀到。
- 變更(`save` 更新既有之列，晚於 1.0.115，不提供相容選項；現行規則見上文〈`save` 之更新與比對〉)：
  1. **有給之欄以新值整個取代，不再往內合併**，`w-orm-*` 系列一致。受影響之寫法：以 `save` 只給物件欄之部分鍵，如 `save({ id, conf: { size: 14 } })`。原本 `conf` 之其餘鍵保留；現 `conf` 只剩 `size`，且不報錯。改法為先讀出再整欄寫回：`let u = (await w.select({ id }))[0]; await w.save({ id, conf: { ...u.conf, size: 14 } })`。
  2. 陣列欄同：庫內為 `['a', 'b', 'c']` 而 `save({ id, tags: ['a'] })` 或 `tags: []` 者，原本依索引合併，不寫入而回 `nModified: 0`；現整個取代而回 `nModified: 1`。
  3. 給了之物件或陣列內值為 `undefined` 者：原本保留庫內同名之巢狀鍵或同位置之元素；現不存入該鍵，陣列之元素存為 `null`。
  4. 列之原型上之可列舉欄位：原本更新既有之列時存入；現不存入，與新增之列相同。
  5. 名為 `__proto__` 之自有鍵，其值為物件或陣列者：原本更新既有之列時不存入；現存入，與新增之列相同。
  6. 欄值內有名為 `__wrapped__` 之自有鍵者：原本更新既有之列時該筆 `ok: 0`；現照常更新。
- 變更(輸入之列與未給之欄，晚於 1.0.114，`w-orm-*` 系列一致，不提供相容選項；現行規則見上文〈輸入之列與未給之欄〉)：
  1. `save` 之值為 `undefined` 之欄：原本庫內沒有該欄者(含巢狀物件內之鍵)每次皆寫入並回 `nModified: 1`；現視為未給，其餘內容相同者不寫入而回 `nModified: 0`。儲存內容不變(JSON 本不存該鍵)。以 `nModified` 計數者留意。
  2. 同一物件於一批內出現多次而未帶 `id`，如 `insert([row, row])`：原本 `insert` 只寫入一筆，`insertBulk` 整批 reject(`can not insertBulk by existed id[...]`)，`save` 只存成一筆；現各自補 `id`，寫入多筆。只要一筆者先行去除重複。
  3. 同一物件既為某一列，又為另一列之欄值：原本該欄值被補上 `id`；現欄值不變。
  4. `data` 為 `[{}]`：原本視為無數據，回 `{ n: 0, nInserted: 0, ok: 1 }` 或 `[]`；現為一列沒有主鍵之資料，`insert`、`insertBulk`、`save` 補 `id` 後寫入(`autoGenPk` 為 `false` 者整批 reject)，`del` 該筆 `ok: 0`。不要寫入空列者先行濾除；不在陣列內之 `{}` 仍為無數據。
  5. `save` 無數據(如 `[]`)，而 `option` 或 `option.autoInsert` 讀取即拋錯：原本回 `[]`；現整批 reject，訊息與事件同有數據時。
  6. `save` 更新既有之列，某欄之庫內值為陣列而新值為一般物件、`Buffer` 或型別陣列者：原本依序為保留舊陣列、整批 reject、逐元素混入舊陣列；現以新值整個取代。兩者皆為一般物件或皆為陣列者，晚於 1.0.115 起亦以新值整個取代，見上一條。
  7. `save` 之列含 `Date`、`NaN`、`Map`、`Buffer` 等經 JSON 存入後會改變之值者：原本同值再存每次皆寫入並回 `nModified: 1`；現內容相同者不寫入而回 `nModified: 0`。以 `nModified` 計數者留意。
  8. `save` 之 `option.autoInsert` 為 `null`、`0`、`''`、`NaN`：原本視為 `false`，主鍵不存在者不插入；現取預設 `true` 而插入。不插入者須給 `false`。
  9. `save` 同批內同一 `id` 出現多次，且同一欄先後皆給 `Buffer` 或型別陣列者：原本 `Buffer` 令整批 reject，型別陣列存成陣列；現與分次呼叫之結果相同。
- 移除：白名單以外之全部 `mingo` 運算子(`$not $nor $regex $options $exists $type $mod $elemMatch $size $all $expr $where $bitsAllSet` 等)；`RegExp` 值(`{ name: /x/i }`、`$in: [/x/]`)；陣列字面值之等值、巢狀物件等值(`{ tags: ['x', 'y'] }`、`{ o: { k: 1 } }`)與 `$elemMatch`、`$all`、`$size`(欄位值為陣列時，純量與 `$in` 條件之元素比對語意仍保留)；點路徑(`{ 'o.k': 1 }`)。需要時請 `select()` 後於記憶體過濾。
- 改為 reject(原本靜默放行)：不是條件物件之 `find`(`null`、`[]`、`'x'`、`123`、`true`、函數、`Date`、`Map`、`Set`、僅含 Symbol 鍵之物件、條件在原型上之物件)，原本 `select(find)` 回傳全部數據、`delAll(find)` 刪除全部數據(帶自有鍵之類別實例原本即由 `mingo` 拒收，訊息為 `query criteria must be an object`，現統一為 `invalid find`)；`undefined` 值(`{ age: undefined }`、`$eq: undefined` 原本命中欄位為 null 或缺欄之數據，`$in: [undefined]` 原本無命中，稀疏陣列之洞原被當缺欄)；`NaN`、`Infinity`、函數、`Symbol` 之值；`$nin: []`、`$and: []`、`$or: []`、`$and: [{}]`、`$or: [{}]`、`{ age: {} }`；不合文法之欄名、存取器與不可列舉鍵；巢狀深度超過 32、`$in` 超過 10000 項。
- 新行為：條件內之 Date 可命中(原本因數據為 ISO 字串而條件為 Date，`$eq`、`$gt`、`$gte`、`$lt`、`$lte`、`$in` 恆不命中，`$ne`、`$nin` 恆命中，`delAll` 因而可能刪除全部)；Date 範圍比較之限制見上。
- 改為 reject(Date 範圍)：條件內任何位置之 `Date` 年份小於 0 或大於 9999(如 `new Date(8.64e15)`)，原本轉為帶正負號之 ISO 字串後以字典序比較，結果與時間序顛倒(`$gt` 哨兵命中所有帶日期之數據、`$lt` 哨兵恆無命中)，現整批 reject；數據側見下一條。
- 改為 reject(寫入 Date 範圍，1.0.34 起)：`insert`、`insertBulk`、`save` 寫入之數據內任何深度之 `Date` 年份小於 0 或大於 9999(如以 `new Date(8.64e15)` 作「永不過期」哨兵)，原本照存為 `+yyyyyy-…`、`-yyyyyy-…` 字串(其後會被 `{ t: { $lt: 現在 } }` 因字典序命中而遭 `delAll` 刪除)，現整批 reject，訊息為 `invalid data: Date year is out of range 0000-9999 at [<路徑>]`；請改用 `null` 或 `new Date('9999-12-31T23:59:59.999Z')`。既有資料不遷移，仍有字典序風險，請自行清理或改寫(見上方「寫入數據之 Date」)。
- 錯誤訊息為 `invalid find: <原因> at [<路徑>]`；原本由 `mingo` 拋出錯誤者，現統一為此訊息。
- 改為 reject(字串良構)：主鍵含孤立代理字元或 NUL；寫入資料之字串值或鍵名含孤立代理字元；`opt.url`、`opt.db`、`opt.cl` 含孤立代理字元(建構時 throw)。原本 lowdb 以 JSON 保真而照存，現為系列一致而拒收，見上節「字串良構」。`del` 未給有效 `id` 之 `err` 由 `can not delete by invalid id[<值>]` 改為 `invalid id: <原因> at [data[<k>].id]`(不回顯值)。
- 改為 reject(主鍵給了而非字串)：`insert`、`insertBulk`、`save` 之數據 `id` 為給了而非字串者(如 `5`、`new String('a')`、`{}`、`true`；只有 `undefined`、`null`、空字串視為未帶)，原本 `autoGenPk` 為 `true` 時靜默換成新產生之主鍵寫入(`insert` 回傳 `ok: 1`，呼叫端以為以 `5` 存入而實際存為新主鍵)，`autoGenPk` 為 `false` 時以 `can not <入口> by data[<k>] without valid id when autoGenPk is false` 拒絕；現一律拒絕而不替換，訊息為 `invalid id: not a string at [data[<k>].id]`(`insert`、`insertBulk` 整批 reject，`save` 該筆 `ok: 0` 附 `err`；`save` 於 `autoGenPk` 為 `false` 時原為整批 reject，現為逐筆)，見上節「主鍵之未帶與給了」。
- 改為「未帶」(主鍵只認自有可列舉之資料屬性)：`insert`、`insertBulk`、`save`、`del` 之列，其 `id` 為繼承(原型鏈上)或自有不可列舉者，原本因讀得原型上之值而被判為「已帶」：字串者存入沒有 `id` 欄之列(主鍵遺失)，或與庫內同值之既有列衝突(`insert` 靜默跳過該筆、`insertBulk` 整批 reject、`save` 覆寫該既有列、`del` 刪除該既有列)；繼承之數字、物件則被以 `invalid id: not a string …` 拒絕。現一律視為未帶：`autoGenPk` 為 `true` 時補新主鍵(自有屬性)寫入，為 `false` 時以 `can not <入口> by data[<k>] without valid id when autoGenPk is false` 整批 reject；`del` 之繼承有效字串 `id` 該筆 `ok: 0` 附 `invalid id: not a string at [data[<k>].id]`。自有可列舉之 `id` 不變。若你的程式以類別實例(`id` 為原型上之 getter)或 `Object.create({ id })` 傳列，並期望其 `id` 被當成主鍵，請改為自有屬性(如建構時 `this.id = …`、或傳入前 `Object.assign({}, row, { id: row.id })`)，見上節「主鍵之未帶與給了」。
- 變更(不可讀之輸入，訊息改固定詞彙)：呼叫端給的 `data`、`option.returnList`、`pk`、`opt.url`/`db`/`cl`/`useCache`/`autoGenPk` 為讀取即拋錯之值者，原本拒絕時之訊息為拋出者之原訊息(如 `ownKeys-boom`、`Cannot perform 'Object.prototype.toString' on a proxy that has been revoked`)，現為 `invalid <名稱>: must be a readable value`(不含原訊息與值)；失敗通道(整批 reject 與 `error` 事件恰一次、建構時 throw)不變。可讀性改以 wsemi 之 `chkReadable` 判定(純量選項與 `pk` 只讀型別標籤；`data` 於標籤為一般物件者讀自有鍵與原型鏈，並讀陣列之長度與唯一元素之描述子，對 `Uint8Array`、`Buffer`、`Map` 等其餘標籤不讀鍵、不展開)，故邊界略有調整：布林選項(`opt.useCache`/`autoGenPk`、`option.returnList`)為已撤銷之函數 `Proxy` 者，原本被當成預設值，現為不可讀而拒絕；布林選項為 `has` 陷阱拋錯之 `Proxy` 或自有 `Symbol.toStringTag` 之描述子讀取拋錯之 `Proxy` 者，原本被判為不可讀，現為可讀而型別不符(用預設值)；字串選項與 `pk` 為 `Symbol.toStringTag` 為 `String` 而 `length` 拋錯之物件者，原本被判為不可讀，現為可讀而型別不符(用預設值、`selectByPk` 回 `null`)；空陣列 `Proxy` 之 `getOwnPropertyDescriptor` 陷阱於讀取 `length` 時拋錯者作為 `data`，原本被當成輸入無效而早退，現為不可讀而拒絕。資料內巢狀值之拋錯、選項容器與存取器之拋錯見下一條。
- 變更(不相容，第 557 項全族對齊輪；訊息與事件參數)：① 選項容器本身不可讀：原本為拋出者之原訊息，現為 `invalid option: must be a readable value`(建構為 `invalid opt: …`)；② 存取器拋錯(容器可讀而成員為拋錯之 getter：`opt.<鍵>`、`option.returnList`、`option.autoInsert`)：原本為拋出者之原訊息，現為 `invalid <容器>.<鍵>: must be a readable value`；③ 資料內巢狀之不可讀值(複製資料時拋錯者：`id` 值、列之成員、陣列其後之元素、欄位值為已撤銷之 `Proxy` 或拋錯之存取器)：原本為拋出者之原訊息(`reject` 為拋出者本身)，現為 `invalid data: must be a readable value`(`reject` 為本套件之 `Error`；複製處不分辨原因，原型為 `null` 之 `Date`、過深之巢狀等無法複製者之訊息亦由引擎之原訊息改為此詞彙)；④ 入口階段拒絕(上列 ①②③ 與頂層不可讀之 `data`、不可讀之 `option.returnList`)之 `error` 事件，`data` 引數原本為呼叫端傳入之值(`save` 為其複製)，現為 `null`。失敗通道(整批 reject、`error` 事件恰一次且先於 reject、不發 `change`、資料庫不變、建構時同步 throw)皆不變。複製之後讀取原型上之存取器所拋出之外來值不在此列，維持原訊息與原事件參數。若你的程式比對上述原訊息或讀 `error` 事件之 `data`，請改依固定詞彙。
- 變更(診斷輸出)：`change` 或 `error` 事件之訂閱函數拋錯時，console 輸出由原本的 `console.log(拋出之值)`(整個錯誤含訊息與堆疊，可能夾帶資料值與 `id`)改為 `change handler threw { mode, errType }`(`error handler threw` 同)。**要看原文：加 `logDetail: true`(輸出為遮罩拷貝，`Error` 與純值之文字與舊版相同；資料庫檔案位置以 `***` 取代，限制見上節)，或由 `funLog` 取得。** 只有輸出變動，各操作之 resolve/reject 內容、`change` 與 `error` 事件之參數及發出時機皆不變。新增選項 `opt.logDetail`、`opt.funLog`，見上節「診斷輸出」。(其中 `logDetail` 之輸出格式已由下一條改變。)
- 變更(診斷輸出與錯誤值之遮罩改用 wsemi 共用實作，不保留舊行為、不設別名)：本套件不再自行實作遮罩與診斷輸出(刪除 `src/getDiag.mjs`，其為內部模組、未對外匯出；若你曾直接引用 `w-orm-lowdb/src/getDiag.mjs` 將失效)，改用 wsemi 之 `getDiag` 等函數。對外可觀察之變化：
  1. `opt.logDetail: true` 之輸出由「只輸出細節、不加標籤」(同舊版 `console.log(拋出之值)`)改為 `console.log(標籤, 細節)`，如 `change handler threw Error: …`；細節為遮罩拷貝，自訂 `Error` 子類別於 `util.inspect` 顯示為 `Error`(類別名保留於副本之 `name` 屬性)。
  2. 預設摘要：`errType` 只列內建錯誤類別名，使用端自訂之類別名一律列 `Error`(原本列出符合識別字樣式之類別名)；`errCode` 只列系統錯誤名與 Node 內部代碼之明確集合，原本以樣式放行之字串(`E` 後接大寫英文字母者，不在集合內)不再列。
  3. 對外之錯誤值：外來值內之憑證(`scheme://帳密@網址`、`password=`、`token=` 一類鍵值對、`Bearer` 權杖)原本原樣交出，現以 `***` 取代，含憑證者 reject 之錯誤物件為同類別之副本(身分與你拋出者不同；無憑證者身分不變)；套件自身以固定詞彙組成之錯誤原樣。`save`、`del` 逐筆 `err` 與 `error` 事件之訊息同。儲存路徑不遮(仍完整)。無法在不執行你的程式下檢查者亦視為需處理(fail-closed)：拋出之物件帶自有存取器屬性時，reject 其副本(存取器以 `'[Getter/Setter]'` 取代、getter 不被執行；例：資料觸發 `{ get message() { throw … } }` 之拋出，原本 reject 該物件本身且 `error` 事件之訊息為 `unknown error`，現 reject `{ message: '[Getter/Setter]' }`，事件之訊息為 `[Getter/Setter]`)，可偵測之 `Proxy` 為 `new Error('***')`。
  4. Node 低於 20.16 時 `Proxy` 不可偵測(原本以靜態 `import 'util'` 偵測)，細節拷貝於該環境可能觸發 `Proxy` 之 trap；其餘行為不變。
  各操作之 resolve/reject 成敗、事件參數與發出時機不變。
- 修正(主鍵為 `Object.prototype` 成員名)：主鍵為 `constructor`、`toString`、`valueOf`、`hasOwnProperty`、`__proto__` 等時，原本 `insert` 回 `{ n: 1, nInserted: 0, ok: 1 }` 而靜默不寫入，`insertBulk` 誤報 `can not insertBulk by existed id[...]`，以 `__proto__` 為主鍵之紀錄其欄位名(及 `k`、`v`)還會被誤認為其他主鍵(同批之後筆被判已存在、`del` 誤報已刪)；現主鍵存在與否以 `Map` 判定，與一般字串主鍵行為相同。

## Installation

### Using npm(ES6 module):
```alias
npm i w-orm-lowdb
```

## 用法

以下於本機建立 `./db-demo.json`,免任何前置服務。`url`、`db`、`cl` 未給時用預設 `./db.json`、`worm`、`test`;給了而不是有內容之字串者,建構時拋錯。實例之方法為 `select(find)`、`selectByPk(pk)`、`insert(data, option)`、`insertBulk(data)`、`save(data, option)`、`del(data)`、`delAll(find)`,並發出 `change`、`error` 事件。

```js
import WOrm from 'w-orm-lowdb'

let wo = WOrm({ url: './db-demo.json', db: 'worm', cl: 'users' })

console.log(await wo.insert([{ id: 'peter', value: 123 }, { id: 'rosemary', value: 456 }]))
// => { n: 2, nInserted: 2, ok: 1 }
console.log(await wo.selectByPk('peter'))
// => { id: 'peter', value: 123 }
console.log(await wo.select({ value: { $gt: 200 } }))
// => [ { id: 'rosemary', value: 456 } ]
console.log(await wo.save({ id: 'peter', value: 321 }))
// => [ { n: 1, nInserted: 0, nModified: 1, ok: 1 } ]
console.log(await wo.del([{ id: 'peter' }, { id: 'rosemary' }]))
// => [ { n: 1, nDeleted: 1, ok: 1 }, { n: 1, nDeleted: 1, ok: 1 } ]
```

#### Example
> **Link:** [[dev source code](https://github.com/yuda-lyu/w-orm-lowdblob/master/g-basic.mjs)]
```alias
import WOrm from './src/WOrmLowdb.mjs'
//import WOrm from './dist/w-orm-lowdb.umd.js'
// import w from 'wsemi'

// w.fsDeleteFile('./db.json')

let opt = {
    url: './db.json',
    db: 'worm',
    cl: 'users',
}

let rs = [
    {
        id: 'id-peter',
        name: 'peter',
        value: 123,
    },
    {
        id: 'id-rosemary',
        name: 'rosemary',
        value: 123.456,
    },
    {
        id: '',
        name: 'kettle',
        value: 456,
    },
]

let rsm = [
    {
        id: 'id-peter',
        name: 'peter(modify)'
    },
    {
        id: 'id-rosemary',
        name: 'rosemary(modify)'
    },
    {
        id: '',
        name: 'kettle(modify)'
    },
]

let rsa = [
    {
        id: 'id-rosemary',
        name: 'rosemary',
        value: 654.321,
    },
]

async function test() {

    //wo
    let wo = WOrm(opt)

    //on
    wo.on('change', function(mode, data, res) {
        console.log('change', mode)
    })
    wo.on('error', function(mode, data, err) {
        console.log('error', mode, err)
    })

    //delAll
    await wo.delAll()
        .then(function(msg) {
            console.log('delAll then', msg)
        })
        .catch(function(msg) {
            console.log('delAll catch', msg)
        })

    //insert
    await wo.insert(rs)
        .then(function(msg) {
            console.log('insert then', msg)
        })
        .catch(function(msg) {
            console.log('insert catch', msg)
        })

    //insert by returnList, 回傳與輸入等長保序之逐筆結果, nInserted為1即該筆為新增
    await wo.insert([{ id: 'id-peter' }, { id: 'id-new' }], { returnList: true })
        .then(function(msg) {
            console.log('insert(returnList) then', msg)
        })
        .catch(function(msg) {
            console.log('insert(returnList) catch', msg)
        })

    //insertBulk, 全有全無, 任一筆主鍵已存在即整批reject且不寫入任何一筆
    await wo.insertBulk([{ id: 'id-bulk1' }, { id: 'id-bulk2' }])
        .then(function(msg) {
            console.log('insertBulk then', msg)
        })
        .catch(function(msg) {
            console.log('insertBulk catch', msg.toString())
        })

    //insertBulk by existed id
    await wo.insertBulk([{ id: 'id-bulk3' }, { id: 'id-peter' }])
        .then(function(msg) {
            console.log('insertBulk(existed) then', msg)
        })
        .catch(function(msg) {
            console.log('insertBulk(existed) catch', msg.toString())
        })

    //save
    await wo.save(rsm, { autoInsert: false })
        .then(function(msg) {
            console.log('save then', msg)
        })
        .catch(function(msg) {
            console.log('save catch', msg)
        })

    //selectByPk
    let sp = await wo.selectByPk('id-rosemary')
    console.log('selectByPk', sp)

    //selectByPk by non-existed id
    let spn = await wo.selectByPk('id-non-existed')
    console.log('selectByPk(non-existed)', spn)

    //del by id-new, id-bulk1, id-bulk2
    await wo.del([{ id: 'id-new' }, { id: 'id-bulk1' }, { id: 'id-bulk2' }])
        .then(function(msg) {
            console.log('del(clean) then', msg)
        })
        .catch(function(msg) {
            console.log('del(clean) catch', msg)
        })

    //select all
    let ss = await wo.select()
    console.log('select all', ss)

    //select
    let so = await wo.select({ id: 'id-rosemary' })
    console.log('select', so)

    //select by $and, $gt, $lt
    let spa = await wo.select({ '$and': [{ value: { '$gt': 123 } }, { value: { '$lt': 200 } }] })
    console.log('select by $and, $gt, $lt', spa)

    //select by $or, $gte, $lte
    let spb = await wo.select({ '$or': [{ value: { '$lte': -1 } }, { value: { '$gte': 200 } }] })
    console.log('select by $or, $gte, $lte', spb)

    //select by $or, $and, $ne, $in, $nin
    let spc = await wo.select({ '$or': [{ '$and': [{ value: { '$ne': 123 } }, { value: { '$in': [123, 321, 123.456, 456] } }, { value: { '$nin': [456, 654] } }] }, { '$or': [{ value: { '$lte': -1 } }, { value: { '$gte': 400 } }] }] })
    console.log('select by $or, $and, $ne, $in, $nin', spc)

    // //select by regex //系列條件白名單不支援$regex(含$options), 會整批reject(invalid find: unsupported operator), 須改為select後自行過濾
    // let sr = await wo.select({ name: { $regex: 'PeT', $options: '$i' } })
    // console.log('selectReg', sr)

    //save
    await wo.save(rsa, { autoInsert: true })
        .then(function(msg) {
            console.log('save then', msg)
        })
        .catch(function(msg) {
            console.log('save catch', msg)
        })

    //del
    let d = ss.filter(function(v) {
        return v.name === 'kettle'
    })
    await wo.del(d)
        .then(function(msg) {
            console.log('del then', msg)
        })
        .catch(function(msg) {
            console.log('del catch', msg)
        })

    //del by invalid id, 未帶有效主鍵者為該筆ok為0並附err, 整批仍resolve
    await wo.del([{ name: 'no-id' }])
        .then(function(msg) {
            console.log('del(invalid id) then', msg)
        })
        .catch(function(msg) {
            console.log('del(invalid id) catch', msg)
        })

    //delAll by find
    await wo.delAll({ value: { '$gte': 600 } })
        .then(function(msg) {
            console.log('delAll(find) then', msg)
        })
        .catch(function(msg) {
            console.log('delAll(find) catch', msg)
        })

}
test()
// change delAll
// delAll then { n: 2, nDeleted: 2, ok: 1 }
// change insert
// insert then { n: 3, nInserted: 3, ok: 1 }
// change insert
// insert(returnList) then [ { n: 1, nInserted: 0, ok: 1 }, { n: 1, nInserted: 1, ok: 1 } ]
// change insertBulk
// insertBulk then { n: 2, nInserted: 2, ok: 1 }
// error insertBulk can not insertBulk by existed id[id-peter]
// insertBulk(existed) catch Error: can not insertBulk by existed id[id-peter]
// change save
// save then [
//   { n: 1, nInserted: 0, nModified: 1, ok: 1 },
//   { n: 1, nInserted: 0, nModified: 1, ok: 1 },
//   { n: 0, nInserted: 0, nModified: 0, ok: 1 }
// ]
// selectByPk { id: 'id-rosemary', name: 'rosemary(modify)', value: 123.456 }
// selectByPk(non-existed) null
// change del
// del(clean) then [
//   { n: 1, nDeleted: 1, ok: 1 },
//   { n: 1, nDeleted: 1, ok: 1 },
//   { n: 1, nDeleted: 1, ok: 1 }
// ]
// select all [
//   { id: 'id-peter', name: 'peter(modify)', value: 123 },
//   { id: 'id-rosemary', name: 'rosemary(modify)', value: 123.456 },
//   {
//     id: {auto gen id},
//     name: 'kettle',
//     value: 456
//   }
// ]
// select [ { id: 'id-rosemary', name: 'rosemary(modify)', value: 123.456 } ]
// select by $and, $gt, $lt [ { id: 'id-rosemary', name: 'rosemary(modify)', value: 123.456 } ]
// select by $or, $gte, $lte [
//   {
//     id: {auto gen id},
//     name: 'kettle',
//     value: 456
//   }
// ]
// select by $or, $and, $ne, $in, $nin [
//   {
//     id: 'id-rosemary',
//     name: 'rosemary(modify)',
//     value: 123.456
//   },
//   {
//     id: {auto gen id},
//     name: 'kettle',
//     value: 456
//   }
// ]
// change save
// save then [ { n: 1, nInserted: 0, nModified: 1, ok: 1 } ]
// change del
// del then [ { n: 1, nDeleted: 1, ok: 1 } ]
// error del invalid id: not a string at [data[0].id]
// change del
// del(invalid id) then [ { n: 0, nDeleted: 0, ok: 0, err: 'invalid id: not a string at [data[0].id]' } ]
// change delAll
// delAll(find) then { n: 1, nDeleted: 1, ok: 1 }
```

## Documentation
To view documentation or get support, visit [docs](https://yuda-lyu.github.io/w-orm-lowdbOrm.html).
