# 規則帳本

本檔為套件設計與開發階段之規則帳本,為要求程式碼須長成什麼樣,或由規格產出之測試(項目/說明/流程)有哪些,包含軸、單一擁有者、已知限制、破壞性變更紀錄,以及對應是哪些測試檔案或指令等,由agent自行編列、擴充與維護.

## 分冊索引

2026-12-30 起依類型分冊(只搬移,條號、節號、標題與內容不變).他處所引之「rulebook.md 之某條」依下表找到所在之檔.新增時編號續用、寫入所屬分冊,並更新本表.

| 檔 | 內容 | 條號或節 |
|---|---|---|
| `rulebook.md`(本檔) | 總說明、分冊索引、輸入之列與事件二類之指引 | — |
| `rulebook_row.md` | 輸入之列:列之單位、值為 `undefined` 之欄、`[{}]`、無數據時之選項檢核、同批同主鍵、`save` 之取代與內容相同之判定、`autoInsert`、位元組值之複製、`change` 事件之 `res`、各寫入入口之對照表 | R-ROWUNIT-01、R-UNDEF-01、R-EMPTYROW-01、R-EMPTYOPT-01、R-SAMEPK-01、R-MERGETYPE-01、R-SAMEJSON-01、R-AUTOINS-01、R-VIEWBYTES-01、R-EVENTRES-01 |
| `rulebook_evt.md` | 事件經 `evEmit` 派發、批次之元素須為物件、輸入之複製、同一檔案之不同寫法、檔案之根與資料表之形狀、`BigInt` 與 `toJSON` | R-EVSEND-01、R-ROWSHAPE-01、R-OWNDATA-01、R-FILEKEY-01、R-DBFILE-01、R-BIGINT-01、R-ROWKEY-01 |
| `rulebook_find.md` | 條件(find)之入口檢核、條件內 Date 之範圍檢核、支援範圍、系列條件白名單、`delAll` 與 find 之頂層語意 | R-FIND-01、R-FIND-02、〈條件(find)之支援範圍〉、〈delAll 與 find 之頂層語意〉、〈系列條件白名單〉 |
| `rulebook_write.md` | 寫入資料內 Date 之範圍檢核;寫入入口之前置處理與錯誤路徑(「error 事件恰一次 → reject」);規則 8 入口階段拒絕之固定詞彙與 `error` 事件之 `data` 為 `null` | R-DATE-01、R-WRITE-ERR-01(規則 1～6、8) |
| `rulebook_str.md` | 主鍵、寫入資料、opt 不得含孤立代理字元(主鍵並不得含 NUL) | R-ORMSTR-01 |
| `rulebook_pk.md` | 主鍵「給了而非字串」即拒絕、「未帶」只有三種;只認自有可列舉之資料屬性;主鍵存在性之對照表以 `Map` 判定 | R-PKGIVEN-01、R-PKOWN-01、R-PKMAP-01 |
| `rulebook_readable.md` | 呼叫端給的值須先經可讀性檢核(wsemi `chkReadable`)、第 557 項修訂 | R-WRITE-ERR-01(規則 7 與其修訂) |
| `rulebook_conn.md` | 決定儲存位置之設定給了而無效者,建構時拒絕 | R-STOREOPT-01 |
| `rulebook_diag.md` | 依 dspec〈診斷輸出與遮罩〉用 wsemi 共用實作之宣告、接線與站點 | R-DIAG-01 |
| `rulebook_breaking.md` | 各次不相容變更 | 〈破壞性變更紀錄〉 |

## R-ROWUNIT-01、R-UNDEF-01、R-EMPTYROW-01、R-EMPTYOPT-01、R-SAMEPK-01、R-MERGETYPE-01、R-SAMEJSON-01、R-AUTOINS-01、R-VIEWBYTES-01、R-EVENTRES-01 輸入之列與事件

見分冊 `sgud/rule/rulebook_row.md`:列之單位、值為 `undefined` 之欄、`[{}]`、無數據時之選項檢核、同批同主鍵、`save` 之取代與內容相同之判定、`autoInsert`、位元組值之複製、`change` 事件之 `res`,及各寫入入口之對照表.

## R-EVSEND-01、R-ROWSHAPE-01、R-OWNDATA-01、R-FILEKEY-01、R-DBFILE-01、R-BIGINT-01、R-ROWKEY-01 事件、列之形狀、輸入之複製與資料庫檔案

見分冊 `sgud/rule/rulebook_evt.md`:`change`、`error` 經 wsemi `evEmit` 派發、批次之元素須為物件、檢核與寫入皆不執行呼叫端之程式、同一檔案之不同寫法共用佇列與快取版次、檔案之根與資料表之形狀、`BigInt` 之入口檢核、`toJSON` 之輸出須保有同一 `id`.
