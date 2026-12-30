# 累積經驗:主鍵與可讀性

本檔為 `experience.md` 之分冊(2026-12-30 起,只搬移),總說明與索引見該檔.內文之「本檔」「上節」「下表」等為拆分前之說法,所引之條號與節依索引找到所在之檔.

## 第 66 項批 1c run02:主鍵存在性對照表改 Map(R-PKMAP-01)(2026-10-21)

- **判斷成員勿用 `in`(含 wsemi `haskey`)、勿以一般物件存使用端字串為鍵**: 與 w-orm-lmdb(2026-10-12)、w-orm-level 同一規則同一改法(`getKpPk` 回 `Map`)。盤點以「對照表所有讀寫站點」為單位(`haskey`、`get(kp, …)`、`kp[id] =`、`delete kp[id]`),不只找 `haskey`;模組層 `kpGqueue`(鍵為絕對路徑)、`readData` 之 `haskey(lowdb.data, key)`(鍵 `db:cl` 恆含冒號)、`kpDel`(鍵為陣列索引)皆因鍵不可能等於原型成員名而**刻意不套**,以測試佐證(`db`/`cl`/檔名為原型成員名可正常往返),避免為不可觀測之處改碼。
- **修前探針先量清楚各站點實況,不憑推論寫帳本**: 本套件 `save`/`del`/`selectByPk` 因 `get(kp, id, null)` 搭 `iseobj` 對缺席之原型成員名恰回非物件而修前即正確,真正錯的是 `insert`/`insertBulk` 之 `haskey`,以及 `kp['__proto__'] = {k, v}` 改寫原型後主鍵 `k`、`v` 被判存在(`selectByPk('v')` 回 `2`、`del` 誤報已刪、`save` 誤報 `nModified`)。初稿帳本曾臆測「`save` 結果不穩定」而被探針推翻,已更正。
- **變異初版 3 項存活是測試缺格的訊號**: 把 `kp.get` 改回物件取值(D03–D05)原先存活,因缺席之原型成員名不可觀測;補 `__proto__` 列存在時之欄位名交叉案(`name`、`k`、`v` × `selectByPk`/`save`/`del`)後全紅。變異輔助 `inKp`/`getKpObj`/`ObjKp` 以**賦值語意**重建一般物件(`o[a] = b`,含 `__proto__` 改寫原型之特性),才與修前行為完全同義;`Object.fromEntries` 以 CreateDataProperty 建立自有屬性,不重現該特性。
- **兩套件共用測試主體**: `test/unit-protokey.test.mjs` 以標記行 `//=== 以下兩套件相同 ===` 分隔差異處(`mk`、`closeWo`、`before`/`after`)與主體,lowdb 版由 level 版經 `tmp/gen-lowdb-protokey.mjs` 產生,改測試只改 level 版再重新產生。level 因每案開關 LevelDB(約 200 ms)全檔約 57 秒,lowdb 約 2 秒。
- **作業事故(已清除)**: 以 `for p in "路徑:檔名"` 之 `${p%%:*}` 拆分時被磁碟機代號 `C:` 之冒號截斷,於 lmdb 工作目錄誤建空資料夾 `./C/tmp/pre/{src,test}`(無檔案),已即時 `rmdir` 清除並回驗;含磁碟機代號之路徑勿以冒號作分隔符。

## wsemi 判斷函數不拋錯後之防線修復(olw492i)(2026-11-19)

- **症狀與成因**: wsemi 1.9.69 起判斷函數(`isestr`、`isbol`、`iseobj`、`isearr`、`haskey`)對讀取即拋錯之值回 `false`;本庫之「error 事件恰一次後 reject」等防線有一部分是借判斷函數之拋錯成立,連動跟跑時 `unit-write-pre-error` 轉紅 12 案.**只修紅燈會漏站點**: 測試只紅在寫入入口之 `data`,實際行為差異於探測集合(21 種敵意值 × 29 個入口呼叫形 = 609 格)共 123 格,其中 111 格(`selectByPk` 之 pk、`insert` 之 `option.returnList`、建構函式 5 個選項、`getErrMsg`、其餘敵意值之 `data`)無任何既有測試.
- **找站點之法(新舊並跑)**: `npm pack wsemi@<舊版>` 解到 `./tmp/<任務>/old/node_modules/wsemi`,把 `src/` 複本放 `./tmp/<任務>/old/src/`(裸引用自 `./tmp/…` 向上解析到 repo 之 `node_modules`,不需 junction),以同一支探測腳本對「舊 wsemi」「HEAD + 新 wsemi」「修後」三者各跑一次,逐入口餵敵意值,比對行為(resolve/reject、事件、資料庫).`git archive HEAD src test` 解到 `./tmp/` 作修前紅.修後與舊 wsemi 之差異須只剩訊息文字與自動產生之主鍵.
- **探針之讀取範圍須逐判斷函數對齊修前**(外審一輪即指出首版範圍有偏): 首版以「標籤 + `ownKeys` 等」一體之探針涵蓋所有站點,實測 `isbol`(修前為 lodash `isBoolean`,另讀 `Symbol.toStringTag` 之 `has` 陷阱與屬性描述子,函數值不讀)、`isestr`(標籤式,標籤為 `String` 者另讀 `length`)、`iseobj`(for…in,含原型鏈上之 Proxy,只走字串鍵)之讀取集合各不同,一體探針會在某些值上「多拋」(修前可讀者變不可讀)或「少拋」.改為 `probeReadable(值, kind)` 三種 kind 後,對 21 種敵意值 × 13 站點之 R/. 表與修前舊 wsemi **逐格相同**(`tmp` 表 `table.mjs` 之輸出).
- **探針放在判斷函數回 `false` 之後,不放前面**: 放前面會多讀一次——「第 2 次讀取才拋錯」之值(單元素陣列之 `[0]` getter、`ownKeys` 陷阱)原本為「判斷函數第 1 次讀成功而有效 → `cloneDeep` 第 2 次讀拋錯 → 原通道」,探針先讀第 1 次後判斷函數讀第 2 次拋錯被吞成 `false` 而早退,**探針自己造成回歸**(變異 P01 驗證).放後面另有好處: 有效資料之路徑零額外讀取與成本.以「同形陣列單獨呼叫 `isearr` + `cloneDeep` 之 getter 讀取次數」為基準鎖定讀取次數(不寫死數字,wsemi 內部讀取數改變時不致誤紅).
- **容易漏之站點**: `getErrMsg` 之 `isestr(message)`——呼叫端拋出之值其 `message` 為不可讀者(已撤銷之 Proxy 等),修前 `del` 逐筆之 `procMsg`(不包 `try`)拋錯使整批 reject,修後(未探針)改為該筆 `ok:0` 附 `[object Object]`.只靠「新舊並跑」之敵意值集合含「拋出值之 `message` 為敵意值」才掃得到(`emitError` 有 `try` 與 `diag.err` 先處理,走它掃不到).
- **等價/不測之處**: 拋出者為 `Reflect.has` 陷阱而其他讀取皆可者,於 `isestr` 站點修前不讀(`has` 陷阱拋錯之 Proxy 當 `pk` 修前回 `null`),探針依 kind 不讀,對照案鎖定.包裝物件(`new String`/`new Boolean`)之行為改變來自 wsemi 1.9.69 之「只收原始值」(`{ id: new String('x') }` 修前 reject `invalid id: not a string`,現被視為無有效主鍵而改用自動產生之主鍵;`opt.db` 為 `new String` 修前建構時 throw,現用預設),非探針所致,不在規則 7 範圍;依 dspec〈輸入參數之檢測機制〉(使用者 2026-11-16 定甲,W-20)判斷函數只收原始值、以其守門者收到包裝物件依失敗通道處理(opt 視為未給),屬預期,非缺陷.
- **變異之設計**: 以 `quiet-run --lock` 逐變異各跑一次,變異置於 `./tmp/…/mut/<編號>/src` 副本(不動 repo);除「各站點移除探針」外,另做「探針本體缺一項讀取」「過度擴大(讀函數值、`str` 讀 `has`、`data` 對非 Array 標籤皆走訪、陣列讀全部元素、改含 Symbol 鍵)」「次序(探針移到判斷函數之前)」「種類誤用」四類;過度擴大類須有對照案才殺得死,故對照案刻意含: `Map` 標籤之 Proxy 其 `ownKeys` 拋錯者、只有 Symbol 鍵之 Proxy、`[1]` 讀取次數、有效單元素陣列之讀取次數.
- **本 repo 之工作樹換行為 LF**(`autocrlf` 為 true,提交時由 git 轉換): 前述「Edit/Write 皆保持 CRLF」已過時,以 `grep -c "$(printf '\r')$"` 實測為 0.

## 主鍵「給了而非字串」拒絕與改用 wsemi `chkReadable`(第 557 項,oro557a)(2026-11-20)

- **「未帶」只能用 `===` 判,不可再借判斷函數**: 1.9.69 起 `isestr` 只收原始值,原 `procPk` 之 `!isestr(v.id)` 把 `5`、`new String('a')` 等「給了」之值當成「未帶」靜默換成新主鍵(`autoGenPk` 為 `true` 時)或以「缺主鍵」訊息拒絕(`false` 時).改為 `isNoPk`(`id === undefined || null || ''`),其餘一律原樣交給後續 `chkPk`(`getWellFormedMsg`)依既有通道拒絕: `insert`/`insertBulk` 整批 reject、`save` 逐筆 `ok:0`——`save` 於 `autoGenPk:false` 時原為整批 reject,現為逐筆,屬隨「給了」而非「未帶」之自然結果(與 w-orm-mongodb 之 `api-pk-given` 同).
- **先用探針量修前,別憑推論**: 修前表(`tmp` 之 `probe.mjs`,入口 × 輸入 × `autoGenPk`,128 列)顯示 `del`/`selectByPk` 修前已拒(`ok:0`/回 `null`),只有 `insert`/`insertBulk`/`save` 靜默換 id;資料內「讀取即拋錯之 id 值」(已撤銷之 Proxy、`toStringTag` 拋錯、`ownKeys` 拋錯)修前即由 `cloneDeep` 拋出而 reject(訊息為拋出者之原訊息,非固定詞彙),不在判斷函數站點內,維持.
- **`chkReadable` 不呼叫存取器**: 原本地探針於 `length` 為 1 之陣列自讀 `[0]`(`isearr` 也讀,getter 拋錯即回 `false`),`chkReadable(v, { elements: 'first' })` 對存取器元素只取描述子不呼叫,偵測不到;規則二.3 允許於呼叫端 try 內自讀,故 `assertReadableData` 於 `chkReadable` 通過後以標籤為 `[object Array]` 且 `length === 1` 時 `Reflect.get(v, 0)`,失敗同為不可讀(固定詞彙).檢核之標籤須取自 `chkReadable` 已讀成功者,不重新讀不可讀之值.
- **讀取範圍跟著判斷函數之語意走,不跟舊探針走**: 舊探針之 `'bol'` 讀 `has` 陷阱與屬性描述子、`'str'` 對 `String` 標籤另讀 `length`,是為對齊 wsemi 1.9.68 之 lodash `isBoolean`/標籤式 `isstr`;1.9.70 之 `isbol`/`isestr` 為 `typeof`,規則二.4 對照為 `chkReadable(v)`(只標籤),故這幾種值由「不可讀」變「可讀而型別不符」(用預設);函數值則由「不讀」變「讀標籤」(已撤銷之函數 Proxy 作布林選項改為拒絕);空陣列 Proxy 之 `getOwnPropertyDescriptor` 於讀 `length` 時拋錯者作 `data` 由「早退」變「拒絕」(`elements:'first'` 以描述子讀).測試 `KINDS` 之 `str`/`bol`/`data` 旗標依 `chkReadable` 之文件化讀取範圍手寫,不由被測函數產生,再與實測核對一致.
- **`ownKeys:true` 對大型別陣列有成本,須以標籤先行**(唯讀複審實測發現,首版照規則字面對所有標籤給 `ownKeys:true`): `chkReadable` 之 `ownKeys` 對任何標籤皆讀 `Reflect.ownKeys`,`insertBulk(Buffer.alloc(1e7))`(可讀而型別不符,應早退)約 6.7 秒、堆積增 845MB,5e7 者配置失敗而被誤判為不可讀;舊本地探針與 `iseobj` 都只對 `[object Object]` 讀鍵.改為先讀標籤、只對 Object 標籤給 `ownKeys`,並以「標籤偽裝為 `Uint8Array`/`Map`/`Date` 之物件其 `ownKeys` 陷阱計次為 0」鎖定(只看耗時之測試不穩,計次才有鑑別力).已回饋 wsemi(提供淺選項或略過 ArrayBuffer 視圖).教訓: 規則字面之呼叫形(`{ ownKeys: true }`)未必等於舊探針之範圍,**移除本地探針前先以「大型/特殊標籤之無效輸入」量成本與行為**.
- **改測試須分辨「依舊行為之斷言」與「真缺陷」**: `unit-wellformed` 之一案以 `{ id: 12345 }` 當「未帶有效 id」驗證補主鍵(即 1.9.69 之靜默換 id 被寫成預期),規則一明令禁止,故改 `{ id: null }`(仍屬未帶);非放寬,是規格翻譯修正,並於 README 不相容變更與帳本載明.
- **變異腳本之測試集不必含全套**: 含 `unit-wellformed`(每案約 45 秒)使單一變異逾 50 秒,36 項須半小時;只取 `unit-pk-given`、`unit-readable-probe`、`unit-write-pre-error`、`unit-autogenpk` 約 8 秒/項.

## 全族對齊輪 A1–A6(第 557 項,oro557a2)(2026-11-20)

- **先以同一探針逐代號實測修前,再只改不合者**: 276 格探針(代號 × 入口 × 輸入形狀,修前取 `git archive HEAD` 之 `src`)顯示 A5(`selectByPk` 不可讀 `pk`)、A6(主鍵給了而非字串)修前已合,只補測試;A1–A4 不合.不合者之改法共四個單一來源(`mkReadErr`/`isReadErr`、`getOptVal`、`cloneInput`),站點不逐點改寫語意.
- **A4 以「錯誤種類」登錄而非逐點傳 `null`**: 入口階段拒絕皆為固定詞彙之「不可讀」錯誤,於 `mkReadErr` 登錄 `WeakSet`,`emitError`(單一發射點)見 `isReadErr` 即傳 `null`;各 `*Core` 之 `emitError('insert', data, res)` 呼叫不動.代價: 以種類判定,故 `err.message` 不可讀者(複製之後拋出)之事件 `data` 亦為 `null`(已入帳本已知限制⑤).變異 A4-01/03/04/05/06 證明站點與登錄缺一即紅.
- **A1/A2 之分辨**: `get(容器, 鍵)` 拋錯時以 `chkReadable(容器)`(只讀標籤)判斷,非空即容器不可讀(`invalid opt`/`invalid option`),否則視為成員存取器(`invalid opt.<鍵>`/`invalid option.<鍵>`).`chkReadable` 不呼叫存取器、不拋錯,故可放在 `catch` 內.只對字串鍵拋錯之 `get` 陷阱 Proxy 會判為成員(與系列參考實作同,見帳本限制⑥).
- **複製處之 catch 不分辨原因 = 無法複製者之訊息一併改**: `cloneInput` 之 catch 無從分辨「呼叫端存取器拋出」與「lodash/引擎自拋」(原型為 `null` 之 Date 之 `Cannot convert object to primitive value`、20000 層巢狀之 `Maximum call stack size exceeded`),故一併轉固定詞彙(README 不相容變更已載).
- **舊測試承擔了兩種職責,改釘時須分開**: `unit-write-pre-error` 之 `thrownValues`(8 種拋出值型別 × 4 入口)與 `unit-diaglog-wire` 之 R01/B 組,原以「資料內自有存取器拋出」為外來錯誤之觸發,同時驗證(i)入口階段拒絕之通道與(ii)外來錯誤之身分/遮罩(R-DIAG-01、fail-closed 副本).A3 後自有存取器於複製階段即轉固定詞彙,(i)改釘固定詞彙,(ii)改以**複製之後才讀取之原型上 `id` 存取器**觸發(`Object.create({ get id() { throw … } }, …)`;`del` 之逐筆讀取另有既有案),不可直接刪案而失去(ii).
- **失敗斷言勿對不可讀之值用 `assert.equal(值, null)`**: 修前紅時 `ev.data` 為敵意物件(已撤銷 Proxy、`get` 陷阱拋錯之 Proxy),`assert.strict.equal` 產生訊息時檢視該值,mocha 於中途無摘要即以離開碼 0 結束(`quiet-run` 警告「未見測試摘要行」);改 `assert.ok(值 === null, 訊息)`(布林比對)後修前紅正常報 293 案.
- **A1–A4 變異之設計**: 44 項(`./tmp` 副本,`unit-diaglog-wire` 不列入——其靜態計數 `throw mkErr(`/`throw mkReadErr(` 會被任何改動擊殺而掩蓋行為測試之鑑別力);站點移除/改回舊寫法逐點(建構 5、`insert`、`save`、複製 4)、單一來源改壞(`getOptVal` 4 種、`cloneInput` 3 種、`emitError`/`mkReadErr` 登錄)、名稱改錯、過度擴大;另重跑既有規則二變異 24 項,唯 R-26(標籤讀取失敗改吞掉,其後 `chkReadable` 自行再讀而同樣判不可讀)為等價存活.
- **派工條款不適用本庫時,以「實測前提 + 偵測器」收尾,不補功能**(oro557a3): 條款「已關閉之實例收到不可讀之資料容器 → error 事件 `data` 為 `null`」依 w-orm-level、w-orm-lmdb 之 `procClosed` 擬定;本庫無 `close()`(實測 `Object.keys(wo)` 只有 `select`/`selectByPk`/`insert`/`insertBulk`/`save`/`del`/`delAll` 與事件發射器之 `_events`/`_eventsCount`),故 `src` 0 改動、不補 `close()`(補了即新增公開入口,逾出「上列以外之行為不變」).以 `unit-readable-align` A7 組(成員名全集 + `Symbol.dispose`/`asyncDispose` + 一案對照)釘住前提;偵測器之鑑別力以 5 項加入終態入口之變異(轉紅)與 2 項對照(未變異、加入非終態成員 `count` 仍綠)證明,故不用「恰為 7 個入口」之成員快照(那會把任何合法新增入口也判為紅,屬現狀指紋).
- **唯讀複審(sonnet)之處置**: 未給結論,回報 D1(複製之後讀取之外來值:原型 `id` 存取器、可列舉繼承存取器、巢狀 `Error` 值之 `message` 存取器〔`cloneDeep` 對 `Error` 以參照帶過〕仍轉出原文)、D2(只對字串鍵拋錯之 `get` 陷阱 Proxy 判為成員)、D3(`err.message` 不可讀者 `data` 亦為 `null`)——皆非回歸(新舊相同或條款解釋差異),已入帳本限制①⑤⑥並列需裁示,不擅自擴大條款範圍.

## 主鍵只認自有可列舉之資料屬性(第 569 項,olw569)(2026-11-20)

- **成因在「複製保留原型 + 序列化只存自有」之組合**: lodash `cloneDeep` 之複本保留原型、只複製自有可列舉鍵,故自有不可列舉之 `id` 已不在複本上(原即視為未帶),缺陷只在「原型鏈上有 `id`」: `v.id` 讀得繼承值而判已帶,`JSON.stringify` 不存之.後果依庫內有無同值列分兩路——無同值列: 寫入**無 id 欄**之列;有同值列: `insert` 靜默跳過、`insertBulk` 整批 reject、`save` 合併覆寫、`del` 刪除該既有列(後者比「主鍵遺失」更危險).**測試須兩種變體各一案**(`collide` 真/假),只測一種會漏另一路.
- **判定放在複本上、取值先於查描述子**: 先以既有路徑 `v.id`/`get(v,'id')` 取值,值為未帶者短路;只有值為「給了」才 `propertyIsEnumerable.call(v,'id')`(不呼叫 getter、不讀值).類別實例原型上之 `get id()` 於 `procPk` 讀 1 次(修前 4 次: 判定、`chkPk`、`kp.has`、`kp.set` 各讀),補值後落在自有資料屬性;自有存取器於複製時讀 1 次不變.變異 M07(先查自有再取值)使繼承存取器 0 次而轉紅,故「讀取次數恆為 1」之斷言兼鎖取值順序.
- **補值不可用賦值**: 類別原型上僅有 getter 之 `id`、frozen 原型上之 `id`,於嚴格模式(ESM)`v.id = x` 拋 `TypeError`(或觸發原型 setter 而不產生自有屬性);改 `Object.defineProperty(v,'id',{value,writable,enumerable,configurable:true})`(`setPk`).自有可列舉者與**非物件之列**維持賦值,使非物件列之原生 `TypeError` 訊息不變(`insert([5])` 等既有行為).變異 M04(恆賦值)12 案轉紅.
- **`del` 只對「有效字串且繼承」改訊息**: 先 `chkPk(id)`,仍為有效(`null`)才查自有,繼承者改走 `chkPk(undefined)`(同未給 id,`not a string`);已無效者(繼承空字串 `string is empty`、繼承數字 `not a string`)沿用原訊息,不為了統一訊息而多查描述子.
- **等價變異 E01**: `isOwnPk` 改 `hasOwnProperty` 存活——複本之自有屬性必為可列舉(`cloneDeep` 不複製不可列舉鍵),二者於本站點等價;保留 `propertyIsEnumerable` 以字面對齊「自有可列舉」之規格.
- **核實派工前提,別照單釘**: 派工寫「寫入之列只含自有可列舉之欄位(現況即如此)」,探針實測 `insert`/`insertBulk`/`save` 插入路徑成立,但 `save` 更新既有列之合併路徑(`merge({}, v)` 以 `keysIn`)會併入原型上之可列舉非 id 欄位(帶 `extra` 之原型列,庫內該列多出 `extra`).未改(與 `id` 無關、逾出「上列以外行為不變」),列需裁示;測試只釘成立之路徑,不把不一致釘成規格.
- **他庫探針之作法**: 以他庫已安裝之 `src` 直接 `import`、資料庫位置全落本庫 `./tmp/olw569/other/<庫>/`(不在他庫內寫檔),種子列取與繼承值同 id 者以顯出「跳過/覆寫/刪除」;level 與 lmdb 之 40 格輸出逐格相同,且與本庫修前同形.mongodb、postgresql、reladb、mdb 需資料庫服務,以唯讀程式碼判定(結果見該輪報告).
- **變異腳本**: `tmp/olw569/mutate.mjs`(副本於 `./tmp/olw569/mut/<名>`,以 `child_process.spawnSync` 起 mocha、`windowsHide:true`,整支包在單一 `quiet-run --lock` 內),因 `./tmp/…/mut/<名>/test` 位於 repo 之下,`node_modules` 由上層解析,不必複製或連結;`./tmp` 隨結案清除.
