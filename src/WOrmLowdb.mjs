import fs from 'fs'
import path from 'path'
import { isDeepStrictEqual } from 'util'
import { Low } from 'lowdb'
import { DataFile } from 'lowdb/node'
import { Query } from 'mingo'
import get from 'lodash-es/get.js'
import each from 'lodash-es/each.js'
import map from 'lodash-es/map.js'
import filter from 'lodash-es/filter.js'
import size from 'lodash-es/size.js'
import cloneDeep from 'lodash-es/cloneDeep.js'
import evem from 'wsemi/src/evem.mjs'
import evEmit from 'wsemi/src/evEmit.mjs'
import fsRealPath from 'wsemi/src/fsRealPath.mjs'
import genIDSeq from 'wsemi/src/genIDSeq.mjs'
import pmSeries from 'wsemi/src/pmSeries.mjs'
import isarr from 'wsemi/src/isarr.mjs'
import isbol from 'wsemi/src/isbol.mjs'
import isestr from 'wsemi/src/isestr.mjs'
import iseobj from 'wsemi/src/iseobj.mjs'
import haskey from 'wsemi/src/haskey.mjs'
import cvOrmFind from 'wsemi/src/cvOrmFind.mjs'
import chkOrmStr from 'wsemi/src/chkOrmStr.mjs'
import chkOrmData from 'wsemi/src/chkOrmData.mjs'
import chkReadable from 'wsemi/src/chkReadable.mjs'
import getDiag from 'wsemi/src/getDiag.mjs'
import getDiagSecrets from 'wsemi/src/getDiagSecrets.mjs'
import copyRows, { chkRows } from './copyRows.mjs'
import hasRows, { isRow } from './hasRows.mjs'
import dropUndefined from './dropUndefined.mjs'
import isSameJson from './isSameJson.mjs'
import chkBigInt from './chkBigInt.mjs'
import toJsonRow from './toJsonRow.mjs'
import toAbsPath from './toAbsPath.mjs'
import { chkOpt, getLoc } from './chkStoreOpt.mjs'


//kpFile, 以資料庫檔案為鍵之行程層登記: pm為序列化佇列(詳見下方serialize說明), vers為各資料表之版次, 每次寫入操作後加一, 供各實例判定其快取是否仍有效(帳本R-FILEKEY-01)
let kpFile = new Map()


//getFileKey, 資料庫檔案之鍵: 同一檔案之不同寫法(相對路徑、.與..、經目錄連結)得同一鍵; 檔案尚未建立者為上層資料夾之真實路徑加檔名;
//Windows之檔名不分大小寫, 故統一為小寫; 其他平台大小寫不同者為不同檔案;
//上層資料夾先由系統解析, 使目錄連結之後接..者與實際開啟之檔案一致(path.resolve以字面消去.., 於Windows以外之平台會指到他處); 上層資料夾不存在者依path.resolve
let getFileKey = (f) => {
    let p = path.resolve(f)
    try {
        p = path.join(fs.realpathSync.native(path.dirname(f)), path.basename(f))
    }
    catch (err) {}
    p = fsRealPath(p) ?? p
    return process.platform === 'win32' ? p.toLowerCase() : p
}


//setOwnErr, 套件自身以固定詞彙組成之錯誤(mkErr建立者)之集合: 其訊息不含後端、驅動與使用端之錯誤原文, 交出時不經診斷遮罩(帳本R-DIAG-01規則4);
//固定字串經遮罩挖空會讓缺口反推短密碼, 且遮罩只應用於外來值; 以WeakSet判定(不讀錯誤物件之任何屬性, Proxy亦安全)
let setOwnErr = new WeakSet()


//mkErr, 建立套件自身以固定詞彙組成之錯誤並登錄
let mkErr = (msg) => {
    let err = new Error(msg)
    setOwnErr.add(err)
    return err
}


//isOwnErr, 是否為套件自身以固定詞彙組成之錯誤
let isOwnErr = (err) => {
    return err !== null && typeof err === 'object' && setOwnErr.has(err)
}


//setReadErr, 「呼叫端給的值不可讀」之拒絕(mkReadErr建立者)之集合(帳本R-WRITE-ERR-01規則7、8): 此類拒絕之error事件, 其data引數一律為null(不把不可讀之值交給訂閱函數);
//以WeakSet判定(不讀錯誤物件之任何屬性, Proxy亦安全), 單一來源於emitError, 故各入口(option與data之讀取、判定與複製, 及selectByPk)不須逐點傳null
let setReadErr = new WeakSet()


//mkReadErr, 建立「呼叫端給的值不可讀」之固定詞彙錯誤invalid <名稱>: must be a readable value(不含值與原例外文字)並登錄為自有錯誤與不可讀拒絕
let mkReadErr = (name) => {
    let err = mkErr(`invalid ${name}: must be a readable value`)
    setReadErr.add(err)
    return err
}


//isReadErr, 是否為「呼叫端給的值不可讀」之拒絕
let isReadErr = (err) => {
    return err !== null && typeof err === 'object' && setReadErr.has(err)
}


//getOptVal, 取呼叫端給的選項容器(建構之opt, 方法之option)之成員值(帳本R-WRITE-ERR-01規則8): 讀取拋錯者一律轉固定詞彙而不轉出拋出者之原訊息:
//容器本身不可讀(已撤銷之Proxy、get陷阱與Symbol.toStringTag拋錯者等, 以chkReadable判定)為invalid <容器名>: must be a readable value(容器名為opt或option);
//容器可讀而該成員為存取器且拋錯(chkReadable不呼叫存取器)為invalid <容器名>.<鍵>: must be a readable value;
//兩者皆走站點原失敗通道(寫入入口之try: error事件恰一次後reject; 建構: 同步throw); def為成員缺值時之預設(同lodash get)
let getOptVal = (container, key, name, def) => {
    try {
        return get(container, key, def)
    }
    catch (err) {
        if (chkReadable(container) !== '') {
            throw mkReadErr(name)
        }
        throw mkReadErr(`${name}.${key}`)
    }
}


//cloneInput, 複製呼叫端給的資料, 回傳各列之陣列(與外部數據脫勾, 逐列各自複製(見copyRows, 帳本R-ROWUNIT-01、R-OWNDATA-01); 帳本R-WRITE-ERR-01規則8): 讀取資料內之成員(id、列之成員、陣列之元素、各欄位值)而拋錯者
//(已撤銷之Proxy、拋錯之存取器與陷阱等巢狀不可讀值, 及原型為null之Date、緩衝區已分離之位元組值、過深之巢狀等無法複製者)一律轉固定詞彙invalid data: must be a readable value而不轉出拋出者之原訊息,
//與頂層data不可讀同一通道(寫入入口之try: error事件恰一次後reject, data引數為null, 資料庫不變); 複製處不分辨頂層與巢狀、不分辨拋出之原因
let cloneInput = (data) => {
    try {
        return copyRows(data)
    }
    catch (err) {
        throw mkReadErr('data')
    }
}


//chkKeyPart, 檢核組成儲存鍵<db>:<cl>之名稱, 回傳null(合格)或固定原因字串: 名稱本身含冒號者, 不同之組合可得同一鍵(帳本R-STOREOPT-01)
let chkKeyPart = (v) => {
    return v.includes(':') ? 'must not contain a colon' : null
}


//assertReadable, 呼叫端給的值之可讀性檢核(單一來源, 帳本R-WRITE-ERR-01規則7): 以wsemi之chkReadable分辨「不可讀」與「可讀而型別不符」, 不可讀者拋出固定詞彙之錯誤
//invalid <名稱>: must be a readable value(不含值與原例外文字), 由站點所在之try(寫入入口與selectByPk)或建構函式之同步throw走原失敗通道;
//why: wsemi之判斷函數(isestr、isbol、iseobj、isearr、haskey等)對讀取即拋錯之值(拋錯之Symbol.toStringTag、已撤銷之Proxy、陷阱拋錯之Proxy、元素getter拋錯之陣列)一律回false而不拋錯(1.9.69起),
//本套件原借判斷函數之拋錯, 使此類輸入走「error事件恰一次後reject、資料庫不變」: 判斷函數不再拋錯後, 此類值被當成「輸入無效」而早退(回n為0、不發事件)或被當成選項預設值, 防線失效,
//故凡判定呼叫端給的值之站點, 於判斷函數回false(無效或不可讀, 二者判斷函數不分)時, 以本函數明確區分: 不可讀者拋出, 可讀而型別不符者(數字、字串等)不拋, 仍依判斷函數判為無效, 行為不變;
//判斷函數回true(有效)時不檢核(其已讀成功, 其後之cloneDeep等照常讀取, 讀取次序與次數同修前, 有效資料之路徑零額外成本), 且檢核於判斷函數之後, 故不致把「第2次讀取才拋錯」之值由原通道改判為早退
//opt為chkReadable之選項: 純量站點(opt.useCache/autoGenPk、option.returnList、option.autoInsert、pk、錯誤之message)不給, 只讀型別標籤; 資料站點見assertReadableData
let assertReadable = (v, name, opt) => {
    if (chkReadable(v, opt) !== '') {
        throw mkReadErr(name)
    }
}


//assertReadableData, 各寫入入口之data(iseobj與isearr所判者)之可讀性檢核: chkReadable之ownKeys(自有鍵, 並對標籤為[object Object]者沿原型鏈讀自有鍵與其描述子(字串與Symbol鍵), 為iseobj之for...in之超集)
//與elements:'first'(讀length, 且length為1時讀唯一元素之描述子, 同isearr);
//ownKeys只於標籤為[object Object]者給: iseobj只對此標籤讀鍵(其餘標籤於isobj即回false, 不讀鍵), 而chkReadable之ownKeys對任何標籤皆讀Reflect.ownKeys,
//型別陣列與Buffer之鍵為全部索引, 誤傳(可讀而型別不符, 早退)時一次展開同量之字串(1e7位元組約數秒、數百MB, 極端者因配置失敗被誤判為不可讀), 故以標籤先行決定選項(標籤之讀取拋錯者同為不可讀, 與chkReadable之標籤讀取同源);
//chkReadable不呼叫存取器, 而hasRows於length為1時會呼叫唯一元素之getter, 並讀自訂標籤之物件之鍵, 其拋錯者無從由chkReadable偵測, 故於此以try自讀一次(同hasRows之範圍), 拋錯者同為不可讀;
//其餘元素與巢狀值由其後之cloneInput讀取, 其拋錯者於try內走同一錯誤路徑(同為固定詞彙invalid data: must be a readable value)
let assertReadableData = (v) => {
    let tag = ''
    try {
        tag = Object.prototype.toString.call(v)
    }
    catch (err) {
        throw mkReadErr('data')
    }
    assertReadable(v, 'data', { ownKeys: tag === '[object Object]', elements: 'first' })
    try {
        isRow(Array.isArray(v) && v.length === 1 ? v[0] : v)
    }
    catch (err) {
        throw mkReadErr('data')
    }
}


//copyIn, 判定並複製呼叫端給的data, 供四個寫入入口共用: 有列者回傳複本(cloneInput), 無數據者回傳null, 不可讀者拋固定詞彙;
//判定為無列時才以assertReadableData分辨「不可讀」與「輸入無效」(帳本R-WRITE-ERR-01規則7), 判定為有列者不檢核(不增加讀取)
let copyIn = (data) => {
    if (!hasRows(data)) {
        assertReadableData(data)
        return null
    }
    return cloneInput(data)
}


//takeIn, 於呼叫當下同步執行fn以讀取選項並複製資料(統一規格T12, 帳本R-ORMSTR-01規則1), 其後之檢核與寫入皆只用所得, 呼叫返回後改動輸入者不影響本次操作;
//回傳取用函數, 由各Core於try內呼叫: fn拋錯者此時才重拋, 仍輪到時才以既有通道回報(error事件恰一次後reject), 與先前各次操作之事件先後不變
let takeIn = (fn) => {
    try {
        let r = fn()
        return () => r
    }
    catch (err) {
        return () => {
            throw err
        }
    }
}


//insertIn、saveIn、rowsIn, 各寫入入口之讀取, 讀取次序為insert先選項後資料、save先資料後選項; 於入口函數之外為之, 令排隊中之操作不持有呼叫端之原物件
//option容器不可讀或成員為拋錯之存取器者經getOptVal轉固定詞彙(invalid option: / invalid option.<鍵>: must be a readable value); 值不可讀者亦拋出, 不被isbol判為預設值(帳本R-WRITE-ERR-01規則7)
let insertIn = (data, option) => takeIn(() => {
    let returnList = getOptVal(option, 'returnList', 'option')
    if (!isbol(returnList)) {
        assertReadable(returnList, 'option.returnList')
        returnList = false
    }
    return { returnList, data: copyIn(data) }
})
let saveIn = (data, option) => takeIn(() => {
    data = copyIn(data)

    //autoInsert, 僅嚴格等於false者不插入, 其餘(未給、true與可讀之非布林值)一律用預設(帳本R-AUTOINS-01)
    let autoInsert = getOptVal(option, 'autoInsert', 'option')
    if (!isbol(autoInsert)) {
        assertReadable(autoInsert, 'option.autoInsert')
        autoInsert = true
    }
    return { data, autoInsert }
})
let rowsIn = (data) => takeIn(() => copyIn(data))


/**
 * 操作資料庫(lowdb)
 *
 * 回傳物件為EventEmitter，除各操作函數外另發出change與error兩事件，供呼叫端於單一處集中觀察資料異動與失敗。
 * 事件僅為附加通知，其所送出之資訊皆另有正規管道(操作結果經resolve、整批性錯誤經reject、逐筆失敗經該筆之err欄位)，
 * 故不監聽亦能取得完整資訊，且監聽與否不改變任何操作之回傳值。
 *
 * change事件，參數為(mode, data, res)，於操作整批成功後發出(含0筆異動，如主鍵全數已存在、未命中、內容相同；實際筆數看res)：
 * mode為操作別字串，可為'insert'、'insertBulk'、'save'、'del'、'delAll'；save內若逐筆走自動插入則該筆另發出mode為'insert'之事件。
 * data為本次操作之輸入數據，delAll固定為null。
 * res為本次操作之回傳結果之複本，改寫之不影響回傳值。
 * 逐筆函數以整批為單位發出一次而不逐筆發出，select與selectByPk不發出本事件；無數據(如[])而回空結果者亦不發出。
 *
 * error事件，參數為(mode, data, err)，於操作發生錯誤時發出：
 * mode為操作別字串，可為'select'、'selectByPk'、'insert'、'insertBulk'、'save'、'del'、'delAll'。
 * data為本次操作之輸入數據，無輸入數據者為null；入口階段(option之讀取、data之判定與複製)之拒絕，data一律為null(不把不可讀之值交給訂閱函數)。
 * err為錯誤訊息字串，內容與正規管道所送出者一致。
 * 整批性錯誤於reject之前發出；逐筆失敗於該筆結果定案後發出，每筆一次。
 * insert、insertBulk、save與del因輸入本身導致之失敗(如選項或資料不可讀、原型為null之Date使複製拋錯、存取器拋錯)亦屬整批性錯誤，同樣於reject之前恰發出一次、不發出change事件、資料庫不變；
 * 入口階段之失敗(option容器或成員不可讀、data頂層或內部巢狀之值不可讀、無法複製)，err為固定詞彙invalid <名稱>: must be a readable value(不含拋出者之原訊息與值)，data為null；
 * 其後之失敗(如toJSON拋出之外來值)，data為複本，err為拋出者之原訊息(呼叫端自行拋出之值或訊息原樣通過，無法轉為字串者以固定訊息unknown error取代)，本套件不另行回顯數據內容。
 *
 * 每個訂閱函數皆會被呼叫；訂閱函數同步拋錯，或其回傳之Promise被拒絕者，各輸出一則診斷(見下述診斷輸出)，不影響本次操作之結果，亦不影響其餘訂閱函數。
 *
 * 註: 逐筆失敗時整批仍resolve，故收到本事件不表示該次呼叫失敗；正常結果(如查無數據、主鍵未命中、全數已存在)不發出本事件。
 *
 * 註: 本套件之主鍵欄位固定為id，尚未支援指定其他欄位為主鍵。
 * 註: 本套件之寫入為[整檔讀出、記憶體修改、整檔寫回]，其原子性由行程內之序列化佇列提供，
 * 故僅單一行程內併發成立，跨行程併發不成立，詳見README之併發保證宣告。
 * 註: 數據以JSON存檔，Date存入後為ISO字串；insert、insertBulk與save寫入之Date年份須介於0000-9999，範圍外(如new Date(8.64e15))整批reject，詳見各函數與README。
 *
 * 決定儲存位置之設定(w-orm系列規則): opt.url、opt.db、opt.cl給了而不是有內容之字串(數字、布林、物件、空字串等)者，建構時同步throw，訊息為invalid opt.<名>: must be a non-empty string；
 * opt本身給了而不是物件(字串、數字、函數、陣列、Map等)者為invalid opt: must be an object。皆先於建立任何檔案與資料夾，訊息不含輸入值，不改用預設(否則資料寫進沒有人指定之位置而沒有提示)。
 * undefined與null為未給，取預設；只有空白之字串照收；類別實例、無原型物件等照收，繼承而來之鍵亦讀取。
 * opt.url之任一段(以/與\分段)以點結尾者(如'k.json.'、'a./b.json')為invalid opt.url: must not end with a dot，段落為.或..者照收：檔案總管等Windows程式去除結尾之點而開到另一個檔，全平台一律拒絕。
 * opt.db、opt.cl含冒號者為invalid opt.<名>: must not contain a colon：檔案內以<db>:<cl>為鍵，db為'a:b'、cl為'c'與db為'a'、cl為'b:c'將共用同一組列。
 *
 * 主鍵(id)之未帶與給了(w-orm系列規則): 只有id為undefined、null、空字串(含鍵不存在)視為未帶，autoGenPk為true時自動產生，為false時整批reject(can not <入口> by data[k] without valid id when autoGenPk is false)；
 * 其餘一律視為給了，給了而非字串者(數字、布林、物件、陣列、String包裝物件、Symbol、BigInt等)一律拒絕而不補值、不替換為新主鍵(主鍵為資料之身分，換成新值寫入事後無從對應)，不隨autoGenPk改變，
 * 訊息為固定詞彙invalid id: not a string at [data[k].id]而不回顯值，失敗通道依各入口既有者: insert與insertBulk整批reject，save與del該筆ok為0並附err，selectByPk回null；
 * 主鍵只認自有可列舉之資料屬性: 列之id為繼承(原型鏈上，如Object.create({ id: 'a9' })或類別原型上之getter、資料屬性)或自有不可列舉者視為未帶，不論繼承值為何(字串、數字、物件)，
 * autoGenPk為true時自動產生並以自有屬性寫入，為false時依「未帶」整批reject；del對繼承之有效字串id視為未給(該筆ok為0並附invalid id: not a string at [data[k].id])，不刪除同值之既有列；
 * 原因: 序列化只存自有屬性，若把繼承之id當成已帶，會寫入無id欄之列(主鍵遺失)或與資料庫內同值之既有列衝突、覆寫或誤刪；selectByPk收純量pk，無此問題；
 *
 * 輸入之列與未給之欄(w-orm系列規則):
 * 1. 陣列之每個元素各為一列：同一物件於一批內出現多次而未帶id者([row, row])各自補id而為多列，呼叫端之物件不被改寫；
 * 2. insert、insertBulk、save之值為undefined之欄視為未給：不存入該鍵(含巢狀物件內之鍵)，陣列內之undefined元素存為null；save既有之列保留庫內之值且不計為變更，須清空者給null；
 * 3. [{}]為一列沒有主鍵之資料：insert、insertBulk、save補id後寫入(autoGenPk為false者整批reject)，del該筆ok為0；[]、{}、[null]等無數據者回空結果，惟insert與save之option不可讀者仍整批reject；
 * 4. save同批內id相同者依輸入次序套用，以最後一筆為準；
 * 5. save更新既有之列時，有給之欄以新值整個取代，不分純量、陣列、物件，不往內合併；只要改物件欄之部分鍵者，先讀出再整欄寫回；存入後之內容與庫內相同者不寫入，nModified為0。
 *
 * 6. 是否為陣列只看Array.isArray；帶自訂型別標籤(Symbol.toStringTag)而有欄位之物件為一列，只存入其自有欄位；
 * 7. insert、insertBulk、save之整批中有不是物件之元素(null、數字、字串、陣列、函數，及Date、Map、Blob、URL等內建型別與其子類別之實例，不論有無欄位)者，先於任何讀取與寫入整批reject，訊息為invalid data[<索引>]: must be an object，不隨autoGenPk改變；del之此類元素為該筆ok為0；
 * 8. 只存入自有可列舉之欄位，繼承而來之存取器不讀取；複本(含error與change事件之data)上，繼承之可列舉存取器與名為id、toJSON之存取器讀得undefined或其上層之資料屬性；
 * 9. insert、insertBulk、save之資料含JSON不能存入之BigInt者，不論是否需要寫檔，一律整批reject(save中已判為該筆失敗者不計；帶toJSON之列依實際存入者判定：新增時為其輸出，save更新既有之列時為其自有欄位；同批之後筆以同一主鍵取代者亦同)；內容不能讀取之位元組值(緩衝區已分離，或縮小至容不下該值)視為不可讀而整批reject；
 * 10. 帶toJSON函數之列存入其輸出，該輸出須保有同一id，否則拒絕，訊息為can not <入口> by data[k] whose toJSON does not keep the id；insert與insertBulk整批reject，save該筆ok為0並附err。
 *
 * 資料庫檔案之內容: 根不是一般物件，或本資料表之值不是陣列者，各操作皆整批reject而不寫檔，訊息為invalid database file: root must be an object、invalid database file: table must be an array。
 *
 * 輸入之複製時點(w-orm系列規則，帳本R-ORMSTR-01規則1)：insert、insertBulk、save、del之data與option，以及select、delAll之find，皆於呼叫當下(回傳Promise之前)讀取並複製，
 * 呼叫返回後改動所給之物件(含Buffer之內容)不影響該次操作，排隊中之每次呼叫各持有一份複本；資料與選項不可讀者之拒絕仍於輪到時回報，條件不合者則於呼叫當下即拒絕。欄位值為Error、URL與帶自訂型別標籤(Symbol.toStringTag)之物件者不複製而沿用原物件，其內容於呼叫後改動者仍會寫入。
 *
 * 呼叫端給的值不可讀(讀取即拋錯，如拋錯之Symbol.toStringTag、已撤銷之Proxy、陷阱拋錯之Proxy、元素getter拋錯之陣列)者，於wsemi之判斷函數判為無效之分支以wsemi之chkReadable分辨，走原失敗通道並以固定詞彙拒絕，不被判為輸入無效而早退或當成選項預設值：
 * 寫入入口(insert、insertBulk、save、del)之data、insert之option.returnList、save之option.autoInsert與selectByPk之pk為整批reject(error事件恰一次後reject，資料庫不變)，建構函式之opt.url、opt.db、opt.cl、opt.useCache、opt.autoGenPk為同步throw，
 * 訊息為invalid data: must be a readable value、invalid option.returnList: must be a readable value、invalid option.autoInsert: must be a readable value、invalid pk: must be a readable value、invalid opt.<名>: must be a readable value(不含拋出者之原訊息與值)；
 * 可讀而型別不符者(數字、字串等)行為不變(輸入無效之早退、選項用預設、selectByPk回null)，惟opt本身與opt.url、opt.db、opt.cl則拒絕，見上述決定儲存位置之設定；
 * 選項容器本身不可讀(opt或option為已撤銷之Proxy、get陷阱拋錯等，讀其成員即拋錯)者為invalid option: must be a readable value(建構為invalid opt: …)，容器可讀而成員為拋錯之存取器者為invalid <容器>.<鍵>: must be a readable value
 * (opt.<鍵>、option.returnList、option.autoInsert)，資料內巢狀之不可讀值(複製資料時拋錯者: id值、列之成員、陣列其後之元素、欄位值為已撤銷之Proxy或拋錯之存取器等，複製處不分辨拋出之原因)為invalid data: must be a readable value，皆走原失敗通道，不轉出拋出者之原訊息；
 *
 * 字串良構(w-orm系列規則，wsemi之chkOrmStr與chkOrmData): lowdb以JSON檔存放，孤立代理字元(String.prototype.isWellFormed()為false)可保真，本身不致相撞，
 * 惟系列其他後端(UTF-8、BSON儲存)會改寫為U+FFFD，為使更換後端時資料行為一致，全系列一律於任何讀取與寫入之前拒收：
 * 1. 主鍵(id)不得含孤立代理字元與NUL，不隨autoGenPk改變；
 * 2. 寫入資料(insert、insertBulk、save)之字串值與鍵名(含巢狀物件、陣列元素、Map與Set之項目、Error與RegExp之文字)不得含孤立代理字元，值與鍵名之NUL不拒；
 * 3. opt.url、opt.db、opt.cl含孤立代理字元者於建構時throw，訊息為invalid opt.<名>: string contains lone surrogate。
 * 處置與無效主鍵同形：insert與insertBulk整批reject而不寫入任何一筆(error事件先於reject)，save與del該筆ok為0並附err(同批其他筆照常)，selectByPk回null；
 * 訊息為固定詞彙而不回顯值：invalid id: 原因 at [data[k].id]、invalid data: 原因 at [data[k].路徑](k為批次索引，單一物件為0；不合格之鍵名以<invalid key>標示)，
 * 原因為string contains lone surrogate、string contains NUL(僅主鍵)、not a string或string is empty(del之id未給、非字串或空字串)。
 * U+FFFD本身與成對代理(emoji等)為良構，照常接受。既有資料不遷移，檢出與清除法見README。
 *
 * 診斷輸出與錯誤值之遮罩(w-orm系列規則，共用實作為wsemi之getDiag系列函數，選項名稱與語意同w-serv-orm、w-orm-reladb，細節見wsemi之getDiag): 本套件唯一會寫console之情形，為change或error事件之訂閱函數自行拋錯或其回傳之Promise被拒絕(不影響本次操作之結果，僅輸出診斷)，
 * 一律經wsemi之getDiag所回傳之單一出口。預設只輸出固定標籤與不含個資之摘要，例如change handler threw { mode: 'insert', errType: 'Error' }
 * (操作別、內建錯誤類別名稱與機器代碼如ENOENT，自訂類別名稱與未列入之代碼一律以Error或省略)，不含資料值、id、訂閱函數拋出之錯誤原文與堆疊。
 * 1. opt.logDetail為true時，改為console.log(標籤, 細節)，細節為訂閱函數拋出之值的遮罩拷貝，可能含資料值與id，僅供除錯；
 * 2. opt.funLog(label, safe, detail)為函數時，診斷輸出只交給它而不寫console，safe為不含個資之摘要，detail為完整細節(遮罩拷貝，有深度與節點數上限，不沿用原型、不執行使用端程式)，供使用端遮罩或轉送；
 * 3. 資料庫檔案位置(opt.url、其絕對路徑、path.normalize後之路徑與lowdb底層寫檔用之暫存檔路徑)於診斷輸出(預設、logDetail、funLog之細節)一律以***取代；
 * 4. 對外之錯誤值(操作reject之錯誤、error事件之訊息、save與del逐筆之err)若為外來值(lowdb、檔案系統之錯誤，或呼叫端資料觸發之拋錯)，其內之憑證(scheme://帳密@網址、password=與token=等憑證鍵值對、Bearer權杖)以***取代，
 *    其餘(含資料庫檔案位置)原樣；無須遮罩者回傳原物件，有者回傳同類別之副本；套件自身以固定詞彙組成之錯誤(如invalid data: 原因 at [路徑])原樣、不經遮罩；
 * 5. 選項型別錯誤者忽略並用預設，與useCache、autoGenPk一致；各操作之resolve/reject成敗與事件payload及時機皆不受診斷輸出影響，funLog拋錯或回傳reject之promise亦不影響操作。
 *
 * opt.url為相對路徑者，以建構當時之工作目錄為準，其後切換工作目錄不影響本實例。
 *
 * @class
 * @param {Object} [opt={}] 輸入設定物件，預設{}；給了而不是物件者建構時throw
 * @param {String} [opt.url='./db.json'] 輸入資料庫位置字串，預設'./db.json'；給了而不是有內容之字串，含孤立代理字元，或任一段以點結尾者，建構時throw，不改用預設
 * @param {String} [opt.db='worm'] 輸入使用資料庫名稱字串，預設'worm'；給了而不是有內容之字串，含孤立代理字元，或含冒號者，建構時throw
 * @param {String} [opt.cl='test'] 輸入使用資料表名稱字串，預設'test'；給了而不是有內容之字串，含孤立代理字元，或含冒號者，建構時throw
 * @param {Boolean} [opt.useCache=false] 輸入是否使用select快取，預設false；同一行程內對同一檔案、同一資料表之寫入(不論由哪個實例)皆使快取失效，他行程之寫入則不會，故適用於單程序操作
 * @param {Boolean} [opt.autoGenPk=true] 輸入insert、insertBulk與save於數據未帶主鍵(本套件為id欄位，id為undefined、null、空字串、無此鍵，或id非自有可列舉之屬性〔繼承、自有不可列舉〕)時是否自動產生主鍵值，預設true；給false代表主鍵改由呼叫端自備，套件不產生亦不檢查其唯一性，未帶主鍵者將reject；給了而非字串之主鍵不論此選項一律拒絕而不替換
 * @param {Boolean} [opt.logDetail=false] 輸入診斷輸出是否改為含資料值與錯誤原文之完整細節(console.log(標籤, 細節)，僅供除錯)，須為true才生效，其餘值忽略，預設false；資料庫檔案位置仍以***遮罩
 * @param {Function} [opt.funLog=null] 輸入診斷輸出函數(label, safe, detail)，須為函數才生效，其餘值忽略，預設無；給予時診斷輸出只交給它而不寫console，safe為不含個資之摘要，detail為完整細節之遮罩拷貝(無細節時不傳此引數)，其拋錯或回傳reject之promise皆不影響操作
 * @returns {Object} 回傳操作資料庫物件，各事件功能詳見說明
 */
function WOrmLowdb(opt = {}) {

    //_cache, select之快取{ver, rows}: rows為全表數據, ver為讀取時之版次, 與現行版次不同者無效
    let _cache = null

    //選項值為呼叫端給的值: 判斷函數回false時先經assertReadable, 不可讀者(拋錯之Symbol.toStringTag、已撤銷之Proxy等)建構時同步throw固定詞彙之錯誤invalid opt.<名>: must be a readable value,
    //不被判斷函數吞成預設值(帳本R-WRITE-ERR-01規則7); 可讀而型別不符者, useCache與autoGenPk仍忽略並用預設, opt本身與url、db、cl則拒絕(chkOpt、getLoc, 帳本R-STOREOPT-01);
    //成員之讀取經getOptVal(帳本R-WRITE-ERR-01規則8): opt容器本身不可讀者建構時同步throw invalid opt: must be a readable value,
    //成員為拋錯之存取器者throw invalid opt.<名>: must be a readable value, 皆不轉出拋出者之原訊息

    //chkOpt, 先於讀取任何鍵
    chkOpt(opt)

    //url
    let url = getLoc('url', getOptVal(opt, 'url', 'opt'), './db.json')

    //db, 雖為JSON內之鍵而可保真, 孤立代理字元仍一律拒收(同一應用更換後端時行為一致), cl亦同
    let db = getLoc('db', getOptVal(opt, 'db', 'opt'), 'worm', chkKeyPart)

    //cl
    let cl = getLoc('cl', getOptVal(opt, 'cl', 'opt'), 'test', chkKeyPart)

    //useCache
    let useCache = getOptVal(opt, 'useCache', 'opt')
    if (!isbol(useCache)) {
        assertReadable(useCache, 'opt.useCache')
        useCache = false
    }

    //autoGenPk, 主鍵由誰產生為整個資料表之政策, 故為建構層設定, 不可於各寫入函數之option逐次覆寫,
    //否則同一資料表將混入兩種來源之主鍵而難以追溯
    let autoGenPk = getOptVal(opt, 'autoGenPk', 'opt')
    if (!isbol(autoGenPk)) {
        assertReadable(autoGenPk, 'opt.autoGenPk')
        autoGenPk = true
    }

    //key
    let key = `${db}:${cl}`

    //parseDb, 剖析資料庫檔案之內容, 根須為一般物件(帳本R-DBFILE-01); 須於此拋出: lowdb遇剖析結果為null、0等值時沿用記憶體內之舊資料, 其後之寫入會覆蓋該檔
    let parseDb = (s) => {
        let v = JSON.parse(s)
        if (v === null || typeof v !== 'object' || Array.isArray(v)) {
            throw mkErr('invalid database file: root must be an object')
        }
        return v
    }

    //fpAbs, 資料庫檔案之絕對路徑, 於建構當下即定案(帳本R-STOREOPT-01規則9): 讀寫皆於其後之操作才進行, 其間工作目錄可能改變
    let fpAbs = toAbsPath(url)

    //adapter, 同lowdb之JSONFile而另檢核根
    let adapter = new DataFile(fpAbs, { parse: parseDb, stringify: (data) => JSON.stringify(data, null, 2) })

    //lowdb
    let lowdb = new Low(adapter, {})

    //ee
    let ee = evem() //採eventemitter3, 其於'error'無監聽者時僅回傳false而不拋出, 故操作行為不因監聽者之有無而改變

    //diag, 診斷輸出之單一出口(帳本R-DIAG-01, 實作為wsemi之getDiag, 建構時讀opt.logDetail與opt.funLog取快照, 其後不再讀opt), src內不得直接呼叫console;
    //預設只輸出固定標籤與不含個資之摘要, logDetail改輸出細節, funLog取代console收完整細節;
    //資料庫檔案位置(本套件之連線字串)以paths宣告, 於診斷輸出(含細節)一律以***遮罩: opt.url原樣、絕對路徑、path.normalize後之相對路徑,
    //以及lowdb底層steno寫檔所用之暫存檔(<目錄>/.<檔名>.tmp, 寫檔失敗之系統錯誤訊息會帶它; 路徑經path.join正規化, 故相對與絕對各取一個);
    //路徑不屬憑證, 對外之錯誤值(diag.err、diag.mask)不遮, 只遮網址帳密與憑證鍵值對; safe只用到mode(恆含errType、errCode)
    let tmpOf = (f) => path.join(path.dirname(f), `.${path.basename(f)}.tmp`)
    let diag = getDiag(opt, {
        secrets: getDiagSecrets({ paths: [url, fpAbs, path.normalize(url), tmpOf(url), tmpOf(fpAbs)] }),
        safeKeys: ['mode'],
    })

    //procErr, 對外之錯誤值(reject與error事件): 外來值(lowdb、steno、檔案系統之錯誤與呼叫端資料觸發之拋錯)經diag.err移除憑證, 無須處理者回原物件;
    //套件自身以固定詞彙組成之錯誤(mkErr建立者)原樣, 不經遮罩(帳本R-DIAG-01規則4)
    let procErr = (err) => {
        return isOwnErr(err) ? err : diag.err(err)
    }

    //file, 本資料庫檔案之行程層登記, 同一資料庫檔案之全部操作一律序列化
    let gkey = getFileKey(url)
    if (!kpFile.has(gkey)) {
        kpFile.set(gkey, { pm: Promise.resolve(), vers: new Map() })
    }
    let file = kpFile.get(gkey)

    //getVer, 本資料表之版次
    let getVer = () => {
        return file.vers.get(key) ?? 0
    }

    //dropCache, 版次加一, 令同一行程內各實例對本資料表之快取皆失效
    let dropCache = () => {
        file.vers.set(key, getVer() + 1)
    }

    /**
     * 序列化同一資料庫檔案之操作
     *
     * 本套件之寫入為[整檔讀出、記憶體修改、整檔寫回]，lowdb無條件寫入亦無比較並交換，
     * 故insert之[檢查主鍵不存在與寫入]與save之[查找主鍵與更新或插入]，其原子性只能由行程內之序列化達成。
     * 採Promise鏈而非[布林旗標配合輪詢等待]，係因後者之[檢查旗標]與[設定旗標]之間隔有await，
     * 並非原子之test-and-set，多個等候者之輪詢若落在同一批timer觸發即會同時進入臨界區；
     * 且輪詢函數逾時後為resolve而非reject，等滿即照樣放行。Promise鏈為嚴格FIFO且無逾時放行，由結構保證互斥。
     * select亦納入序列化，令其不致與寫入之整檔替換交錯。
     *
     * 註: 佇列為module層之變數，僅同一行程內共享，故跨行程併發不受此保護。
     */
    let serialize = (fn) => {

        //pmPrev, 恆為已攔截錯誤之Promise, 故前一次操作失敗不會中斷佇列
        let pmPrev = file.pm

        //pm
        let pm = pmPrev.then(() => {
            return fn()
        })

        //update, 存入已攔截錯誤者, 避免本次reject成為unhandled
        file.pm = pm.catch(() => {})

        return pm
    }

    //reIsoDate, 西元0000-9999年之toISOString()恆為24字元YYYY-MM-DDTHH:mm:ss.sssZ, 字典序即時間序;
    //年份<0或>9999者帶-yyyyyy-/+yyyyyy-前綴(27字元), 且'+'<'-'<數字, 字典序與時間序顛倒, 故不符此形者視為範圍外
    let reIsoDate = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/

    //pathKey, 路徑段(欄名或運算子名,皆已通過cvOrmFind之文法): 過長者截短, 規則同cvOrmFind之訊息(單鍵>30字元取前30加...,
    //截斷處切開代理對而成孤立之高代理碼元者, cvOrmFind以?取代)
    let pathKey = (k) => {
        if (k.length <= 30) {
            return k
        }
        let t = k.slice(0, 30)
        let c = t.charCodeAt(29)
        if (c >= 0xD800 && c <= 0xDBFF) {
            t = `${t.slice(0, 29)}?`
        }
        return `${t}...`
    }

    //pathStr, 路徑字串化: 全路徑>120字元取...加末100字元, 規則同cvOrmFind之訊息; 切點為成對代理之低位者往後移一碼元, 使訊息維持良構
    let pathStr = (s) => {
        if (s.length <= 120) {
            return s
        }
        let from = s.length - 100
        let c = s.charCodeAt(from)
        if (c >= 0xDC00 && c <= 0xDFFF) {
            from++
        }
        return `...${s.slice(from)}`
    }

    //reIdent, 數據之鍵為一般識別字者於路徑以.鍵表示, 其餘以括號法表示
    let reIdent = /^[\p{L}_$][\p{L}\p{M}\p{N}_$]*$/u

    //pathSeg, 數據之鍵於路徑之表示: 數據之鍵不受條件白名單之欄名文法約束(可含空白,點,括號,引號,換行,孤立代理碼元),
    //故非一般識別字者以JSON字串括號法表示, 過長者依pathKey截短
    let pathSeg = (k) => {
        let t = pathKey(k)
        return reIdent.test(k) ? `.${t}` : `[${JSON.stringify(t)}]`
    }

    //isDateNode, 是否為JSON序列化時會經toJSON轉為日期字串之Date: 須有可呼叫之toJSON(此判斷同時避免對每個物件節點都以拋錯探測內部槽),
    //且以Date.prototype.getTime證明內部槽為Date(不受Symbol.toStringTag、instanceof、被覆寫之getTime影響, 跨realm之Date亦可)
    let isDateNode = (v) => {
        if (typeof v.toJSON !== 'function') {
            return false
        }
        try {
            Date.prototype.getTime.call(v)
            return true
        }
        catch (err) {
            return false
        }
    }

    //chkDataDate, 寫入前之Date範圍檢核(帳本R-DATE-01), 供insert、insertBulk與save於cloneDeep之後(即檢核實際寫入之複本)、readData之前呼叫:
    //走訪數據複本任何深度之Date, 以JSON.stringify(即寫檔時之序列化, 檢查之值即使用之值)判定, 序列化為字串者須為reIsoDate之形(年份0000-9999),
    //範圍外(年份<0或>9999)者fail-closed: 拋出invalid data(由呼叫端既有catch走emitError後reject, 整批不寫檔), 不回顯值;
    //無效Date序列化為null故不檢(既有處置不變); 已是字串者、非Date之toJSON物件(含Buffer)與Map/Set內之Date不檢, 其餘ArrayBuffer視圖(無toJSON者, 序列化時其自有屬性照常輸出)依一般物件走訪;
    //ks為由根起之鍵序列(陣列索引記number, 物件之鍵記string, 僅於拋出時才組成路徑), seen為已走訪物件集合(進入時加入、不移除):
    //循環參照遇回邊即略過(仍由寫檔時之JSON序列化報錯), 共用參照(菱形圖)亦只走訪一次, 時間為O(節點+邊)
    let chkDataDate = (v, ks = [], seen = new WeakSet()) => {
        if (v === null || typeof v !== 'object' || seen.has(v)) {
            return
        }
        if (ArrayBuffer.isView(v) && typeof v.toJSON === 'function') {

            //Buffer: JSON序列化取其toJSON之輸出({type,data}), 不含自有屬性, 不走訪(避免逐位元組走訪)
            return
        }
        if (isDateNode(v)) {
            let s = JSON.stringify(v)
            if (typeof s === 'string' && s.charAt(0) === '"' && !reIsoDate.test(s.slice(1, -1))) {
                let p = `data${ks.map((k) => (typeof k === 'number' ? `[${k}]` : pathSeg(k))).join('')}`
                throw mkErr(`invalid data: Date year is out of range 0000-9999 at [${pathStr(p)}]`)
            }
            return
        }
        seen.add(v)
        if (Array.isArray(v)) {

            //陣列以索引走訪(JSON序列化亦逐索引, 空洞為null)
            for (let i = 0; i < v.length; i++) {
                ks.push(i)
                chkDataDate(v[i], ks, seen)
                ks.pop()
            }
        }
        else {
            for (let k of Object.keys(v)) {
                ks.push(k)
                chkDataDate(v[k], ks, seen)
                ks.pop()
            }
        }
    }

    //isoFind, 把cvOrmFind所回傳複本內之Date就地轉為ISO字串(轉譯層): 數據以JSON存檔, Date於寫入時已成toISOString()之字串,
    //條件內之Date不轉則恆不命中; 複本僅含null原型物件、密集陣列、純量與有效Date(無共享參照、無環), 就地轉換不影響呼叫端之find
    //轉換所得之字串須為reIsoDate之形(檢查之值即使用之值), 範圍外(年份<0或>9999)者fail-closed: 拋出invalid find(帳本R-FIND-02), 不回顯值, p為路徑
    let isoFind = (v, p = 'find') => {
        if (v instanceof Date) {
            let s = v.toISOString()
            if (!reIsoDate.test(s)) {
                throw new Error(`invalid find: Date year is out of range 0000-9999 at [${pathStr(p)}]`)
            }
            return s
        }
        if (v !== null && typeof v === 'object') {

            //物件與陣列皆以Object.keys走訪(陣列為密集, 鍵即索引)
            let isArr = Array.isArray(v)
            for (let k of Object.keys(v)) {
                v[k] = isoFind(v[k], isArr ? `${p}[${k}]` : `${p}.${pathKey(k)}`)
            }
        }
        return v
    }

    //hasProtoName, 檢核後複本之欄名是否同於Object.prototype之成員(constructor、toString、valueOf、hasOwnProperty等):
    //此類欄名屬白名單內之合法欄名, 但mingo以屬性存取取值, 數據無此自有欄位時會取到繼承之成員(函數)而非缺欄,
    //使{constructor:null}無命中、{constructor:{$ne:null}}命中全部(delAll因而刪光); 欄名只會出現於複本之鍵(含$and/$or內之子條件)
    let hasProtoName = (fc) => {
        for (let k of Object.keys(fc)) {
            if (k === '$and' || k === '$or') {
                for (let sub of fc[k]) {
                    if (hasProtoName(sub)) {
                        return true
                    }
                }
            }
            else if (k in Object.prototype) {
                return true
            }
        }
        return false
    }

    //mkMatch, 依檢核後複本建立逐筆命中判定, select與delAll共用同一判定(系列最低要求①: select命中之數據即delAll刪除之數據);
    //欄名同於Object.prototype成員者, 改以null原型之淺複本(只含自有可列舉欄位)判定, 令其與一般不存在之欄位同為缺欄語意, 命中者仍回傳原數據
    let mkMatch = (fc) => {
        let q = new Query(fc)
        if (!hasProtoName(fc)) {
            return (v) => q.test(v)
        }
        return (v) => q.test(v !== null && typeof v === 'object' ? Object.assign(Object.create(null), v) : v)
    }

    //procFind, 條件之入口檢核(帳本R-FIND-01), 供select與delAll於serialize佇列之外、讀取之前呼叫:
    //不合白名單者發出error事件(於reject之前)並回{err}, 由呼叫端reject, 不占用佇列; 合法者回{fc}為全新複本(null原型, 與呼叫端之find脫勾),
    //其後一律只用此複本; 複本無自有鍵(未給、undefined、{})為全部
    let procFind = (mode, find) => {
        try {
            return { fc: isoFind(cvOrmFind(find)) }
        }
        catch (err) {
            emitError(mode, null, err)
            return { err }
        }
    }

    //emitChange, 操作整批成功後發出(含0筆異動), 事件僅為附加通知不承擔回傳義務
    //經wsemi之evEmit派發(統一規格T10.1第3條): 每個訂閱函數皆會被呼叫, 其同步拋錯與回傳之Promise被拒絕者各經diag輸出一次(預設只列操作別與錯誤類別/代碼, 原文為細節), 輸出至stdout(level預設log), 不影響本次操作之結果
    //有訂閱者時傳入res之複本: res即回傳予呼叫端之物件, 訂閱者若改寫之將改變回傳結果(統一規格T10.1第4條)
    let emitChange = (mode, data, res) => {
        if (ee.listenerCount('change') > 0) {
            evEmit(ee, 'change', [mode, data, cloneDeep(res)], {
                funError: (err) => {
                    diag('change handler threw', { mode, ...diag.brief(err) }, () => err)
                },
            })
        }
    }

    //emitError, 操作發生錯誤時發出, 錯誤訊息一律轉為字串; 派發方式同emitChange
    //拋出之值本身可能無法轉為字串(如呼叫端之存取器拋出null原型物件, 或其message存取器拋錯), 此時以固定訊息取代, 令error事件仍恰發出一次(帳本R-WRITE-ERR-01), reject之值不變;
    //「呼叫端給的值不可讀」之拒絕(isReadErr: option與data之讀取、判定與複製, 及selectByPk之pk)屬入口階段之拒絕, data引數一律為null, 不把不可讀之值交給訂閱函數(帳本R-WRITE-ERR-01規則8)
    let emitError = (mode, data, err) => {
        let msg = 'unknown error'
        try {
            msg = getErrMsg(err)
        }
        catch (errMsg) {
            //無法轉為字串者沿用固定訊息
        }
        evEmit(ee, 'error', [mode, isReadErr(err) ? null : data, msg], {
            funError: (errEmit) => {
                diag('error handler threw', { mode, ...diag.brief(errEmit) }, () => errEmit)
            },
        })
    }

    //getErrMsg, 取錯誤訊息字串, 供逐筆結果之err欄位與error事件使用
    let getErrMsg = (err) => {
        let m = get(err, 'message')
        if (isestr(m)) {
            return m
        }

        //m為呼叫端拋出之值之message(可為不可讀者, 如已撤銷之Proxy): 判斷函數回false時以assertReadable區分, 不可讀者拋出固定詞彙之錯誤invalid err.message: must be a readable value(帳本R-WRITE-ERR-01規則7);
        //emitError包try而以固定訊息取代(同修前), 逐筆結果之procMsg不包try, 其拋出者經pmSeries使整批reject(同修前)
        assertReadable(m, 'err.message')
        return String(err)
    }

    //procMsg, 逐筆結果之err欄位(字串, 於建立時遮罩): 外來值之錯誤訊息經diag.mask移除憑證, 套件自身以固定詞彙組成之錯誤(mkErr建立者)原樣(帳本R-DIAG-01規則4)
    let procMsg = (err) => {
        let msg = getErrMsg(err)
        return isOwnErr(err) ? msg : diag.mask(msg)
    }

    //assertRows, 整批之各元素須為物件, 供insert、insertBulk與save共用, 不合者拋出為整批性錯誤(帳本R-ROWSHAPE-01)
    let assertRows = (data) => {
        let msg = chkRows(data)
        if (msg !== null) {
            throw mkErr(msg)
        }
    }

    //isNoPk, 主鍵是否為「未帶」(帳本R-PKGIVEN-01): 只有undefined、null與空字串(含鍵不存在)為未帶;
    //其餘一律為「給了」, 給了而非字串者(數字、布林、物件、陣列、String包裝物件、Symbol、BigInt等)不補值亦不替換, 留給後續chkPk依固定詞彙拒絕(invalid id: not a string at [data[k].id]),
    //因主鍵為資料之身分, 呼叫端給了錯值卻換成新id寫入, 事後無從對應;
    //判定不得改用isestr等語意隨wsemi版本改變之判斷函數(1.9.69起isestr只收原始值, 原寫法即因此把String包裝物件靜默換成新id), 一律以===比對, 不呼叫被檢測值之任何方法或陷阱
    let isNoPk = (id) => {
        return id === undefined || id === null || id === ''
    }

    //isOwnPk, 列(已cloneDeep之複本)之id是否為自有可列舉之屬性(帳本R-PKOWN-01): 主鍵只認自有可列舉之資料屬性,
    //繼承(原型鏈上, 如Object.create({ id })或類別原型上之getter/資料屬性)者視為未帶: 複製保留原型, 故v.id會讀得原型上之資料屬性而判為已帶(存取器已由copyRows遮蔽),
    //但序列化(JSON.stringify)只存自有屬性, 結果為寫入無id欄之列(主鍵遺失), 或與資料庫內同值之既有列衝突/覆寫/刪除;
    //自有不可列舉者於複製時已不被複製(cloneDeep只取自有可列舉鍵), 故於複本上不會出現, 此處以propertyIsEnumerable兼判之;
    //只在需要分辨時才呼叫(先以既有路徑v.id取值, 值為未帶者免查), 且propertyIsEnumerable不呼叫getter、不讀值, 不致多讀有效輸入
    let isOwnPk = (v) => {
        return Object.prototype.propertyIsEnumerable.call(v, 'id')
    }

    //setPk, 於列(已cloneDeep之複本)補上主鍵值: 非自有可列舉者(缺此屬性、繼承者)以defineProperty定義自有可列舉之資料屬性, 遮蔽原型上之值,
    //不得以賦值(v.id = id): 原型上之id為唯讀(frozen)或僅有getter者, 嚴格模式下賦值會拋TypeError, 賦值亦會觸發原型上之setter而不產生自有屬性;
    //自有可列舉者(含值為undefined、null、空字串)其鍵序不變
    let setPk = (v, id) => {
        Object.defineProperty(v, 'id', { value: id, writable: true, enumerable: true, configurable: true })
    }

    //procPk, 依autoGenPk處理各數據之主鍵, 供insert、insertBulk與save共用
    //未帶主鍵者: id為未帶之值(undefined、null、空字串、無此鍵), 或id非自有可列舉之屬性(繼承, 帳本R-PKOWN-01, 不論繼承值為何);
    //autoGenPk為true時對未帶主鍵者補值; 為false時不補值, 未帶主鍵者屬呼叫端未履行契約, 拋出為整批性錯誤,
    //且檢查於任何寫入之前完成, 故不會有部份筆數已寫入而整批失敗之情形;
    //給了主鍵者(自有可列舉, 不論是否為字串、不論autoGenPk)一律原樣通過, 其格式由其後之chkPk(getWellFormedMsg)檢核, 失敗通道依各入口既有者(insert與insertBulk整批reject, save逐筆ok為0), 不隨autoGenPk改變
    //先以既有路徑取值(v.id、get(v, 'id')), 判定時值為未帶者短路不查描述子(isNoPk為真即不呼叫isOwnPk; 補值時setPk另查一次以選定寫入方式), 故有效輸入之讀取次序與次數同修前
    let procPk = (data, fnName) => {
        if (autoGenPk) {
            return map(data, function(v) {
                if (isNoPk(v.id) || !isOwnPk(v)) {
                    setPk(v, genIDSeq())
                }
                return v
            })
        }
        each(data, function(v, k) {
            if (isNoPk(get(v, 'id')) || !isOwnPk(v)) {
                throw mkErr(`can not ${fnName} by data[${k}] without valid id when autoGenPk is false`)
            }
        })
        return data
    }

    //chkPk, 主鍵之檢核, 回傳null(合格)或固定原因字串(不回顯值), 供寫入前(procWellFormed)、selectByPk與del共用:
    //空字串非有效主鍵(同isestr); 其餘依wsemi之chkOrmStr: 非字串、含NUL(主鍵併入NUL, 與find同標準)、含孤立代理字元
    //(lowdb以JSON存檔可保真, 但全系列一律拒收, 使同一應用更換後端時資料行為一致; 孤立代理字元之主鍵於其他後端會被改寫為U+FFFD而命中他筆)
    let chkPk = (id) => {
        if (id === '') {
            return 'string is empty'
        }
        return chkOrmStr(id)
    }

    //getWellFormedMsg, 檢核第k筆之主鍵與資料, 回傳null(合格)或錯誤訊息; 訊息為固定詞彙而不回顯值, 路徑含批次索引(單一物件呼叫之索引為data[0]),
    //與wsemi之cvOrmFind及案例表同詞彙:
    //  invalid id: <原因> at [data[<k>].id]
    //  invalid data: <原因> at [data[<k>].<路徑>]
    //1.作用於procPk之後(已複製並補主鍵)之複本, 且其後之判定、寫入皆只用該複本, 檢查之值即使用之值: 自有存取器於複製時已轉為資料屬性, 繼承之存取器已遮蔽(帳本R-OWNDATA-01)
    //2.同一筆主鍵先於資料; 資料(chkOrmData)檢鍵名與字串值(含巢狀物件、陣列、Map、Set、Error與RegExp之文字)之孤立代理字元, 值與鍵名之NUL不拒
    //3.不隨autoGenPk改變: 如實存放性檢核, 非格式偏好
    let getWellFormedMsg = (v, k) => {
        let r = chkPk(v.id)
        if (r !== null) {
            return `invalid id: ${r} at [data[${k}].id]`
        }
        let e = chkOrmData(v, { root: `data[${k}]` })
        if (e !== null) {
            return `invalid data: ${e.reason} at [${e.path}]`
        }
        return null
    }

    //procWellFormed, 供insert與insertBulk於任何寫入之前檢核各筆: 任一筆不合格即拋出為整批性錯誤(以索引最小者為準)而不寫入任何一筆
    let procWellFormed = (data) => {
        each(data, function(v, k) {
            let msg = getWellFormedMsg(v, k)
            if (msg !== null) {
                throw mkErr(msg)
            }
        })
    }

    //isSameStored, 兩列存入後之內容是否相同(帳本R-UNDEF-01、R-SAMEJSON-01): 值為undefined之欄不會存入(JSON), 故兩側皆先去除再比對;
    //仍不同者再以JSON存入後之內容比對(isSameJson): Date、NaN、Map等之值存入後會改變, 不如此則同值再存恆判為不同; 只於前者不同時才做, 內容相同者無額外成本;
    //不用lodash之isEqual: 其遇自有鍵__wrapped__拋錯;
    //讀取拋錯者(未被cloneDeep複製之物件上之存取器)視為不同, 由其後之寫檔以既有通道回報
    let isSameStored = (vm, vv) => {
        try {
            if (isDeepStrictEqual(vm, vv)) {
                return true
            }
            vm = dropUndefined(vm)
            vv = dropUndefined(vv)
            return isDeepStrictEqual(vm, vv) || isSameJson(vm, vv)
        }
        catch (err) {
            return false
        }
    }

    //toRow, 第k筆實際存入之列(toJsonRow, 帳本R-ROWKEY-01), 供insert、insertBulk與save共用, 帶toJSON而其輸出沒有同一主鍵者拋錯
    let toRow = (v, fnName, k) => {
        let row = toJsonRow(v)
        if (row === null) {
            throw mkErr(`can not ${fnName} by data[${k}] whose toJSON does not keep the id`)
        }
        return row
    }

    //toStored, 同批前筆剛寫入之列為記憶體內之物件而非讀自檔案, 取其存入後之內容, 令同批與分批之結果相同; 無法序列化者拋出原錯誤
    let toStored = (v) => {
        return JSON.parse(JSON.stringify(v))
    }

    //readData, 讀取資料庫檔案並取得本資料表之陣列
    //註: 使用lowdb.read()初始化後須馬上檢測, 若無key則須先創建空陣列
    let readData = async() => {
        await lowdb.read()
        if (!haskey(lowdb.data, key)) {
            lowdb.data[key] = []
        }
        if (!Array.isArray(lowdb.data[key])) {
            throw mkErr('invalid database file: table must be an array')
        }
        return lowdb.data[key]
    }

    //writeData, 以新陣列取代本資料表後寫檔
    //寫檔失敗時還原記憶體狀態, 令reject之後之記憶體與檔案一致,
    //否則殘留之修改會於下次寫入時被一併帶出, 使本應未生效之數據落盤
    let writeData = async(arrOld, arrNew) => {
        lowdb.data[key] = arrNew
        try {
            await lowdb.write()
        }
        catch (err) {
            lowdb.data[key] = arrOld
            throw err
        }
    }

    //getKpPk, 由數據陣列建立[主鍵值 => {k, v}]之Map, k為所在索引
    //僅收錄具有效主鍵值者, 令資料表內若有主鍵值無效之殘留數據不致被誤配為命中
    //須用Map而非一般物件加in(haskey)或lodash get: 主鍵為constructor、toString、__proto__等Object.prototype成員名時, 走原型鏈恆有值(帳本R-PKMAP-01)
    let getKpPk = (ltdt) => {
        let kp = new Map()
        each(ltdt, (v, k) => {
            let id = get(v, 'id')
            if (isestr(id)) {
                kp.set(id, { k, v })
            }
        })
        return kp
    }

    //getData
    let getData = async() => {

        //check
        if (useCache && _cache?.ver === getVer()) {
            return cloneDeep(_cache.rows) //與外部使用數據脫勾
        }

        //read
        let ltdt = await readData()

        //cloneDeep, 數據為lowdb內部的記憶體狀態本體, 須cloneDeep與外部使用數據脫勾
        ltdt = cloneDeep(ltdt)

        if (useCache) {
            _cache = { ver: getVer(), rows: ltdt }
            return cloneDeep(ltdt) //與外部使用數據脫勾
        }
        return ltdt
    }

    /**
     * 查詢數據
     *
     * 條件find僅支援系列白名單(規則同delAll之第1-3點，見delAll)，與delAll共用同一檢核，select(find)命中之數據即delAll(find)刪除之數據
     * 條件內之Date年份須介於0000-9999，範圍外整批reject；資料庫檔內既有之範圍外Date字串(1.0.34起寫入已拒收範圍外Date)無法以Date條件正確比較(規則同delAll之第6點，見README)
     *
     * @memberOf WOrmLowdb
     * @param {Object} [find={}] 輸入查詢條件物件(系列白名單，規則同delAll之第1-3點); 未給、undefined或{}回傳全部數據; 非條件物件或白名單外運算子整批reject
     * @returns {Promise} 回傳Promise，resolve回傳數據陣列，無符合數據回傳空陣列，reject回傳Error物件
     */
    async function selectCore(find) {

        //find, 入口檢核後之複本(procFind), 不再讀取呼叫端之條件
        let isErr = false

        //res
        let res = null
        try {

            //ltdt
            let ltdt = await getData()

            //filter, 複本無自有鍵(未給、undefined、{})為全部
            if (Reflect.ownKeys(find).length > 0) {

                //find, 與delAll共用同一逐筆判定
                res = ltdt.filter(mkMatch(find))
                // console.log('res', res)

            }
            else {
                res = ltdt
            }

            //check
            if (!isarr(res)) {
                isErr = true
                res = new Error(`can not select by find[${JSON.stringify(find)}]`)
            }

        }
        catch (err) {
            isErr = true
            res = procErr(err)
        }

        //check
        if (isErr) {

            //emit, 整批性錯誤須於reject之前發出
            emitError('select', null, res)

            return Promise.reject(res)
        }

        return res
    }
    async function select(find = {}) {

        //check find, 置於serialize佇列之外, 錯誤不占佇列(R-FIND-01)
        let pf = procFind('select', find)
        if (pf.err) {
            return Promise.reject(pf.err)
        }

        return serialize(() => selectCore(pf.fc))
    }

    /**
     * 由主鍵查詢單筆數據
     * 註: 本套件之主鍵欄位固定為id，尚未支援指定其他欄位為主鍵
     * 註: lowdb無索引，本函數仍須讀取全表，故較select僅省去查詢條件之過濾而無數量級之效能差異，
     * 提供本函數係為與其他w-orm系列套件維持同一組函數
     *
     * @memberOf WOrmLowdb
     * @param {String} pk 輸入主鍵值字串，本套件之主鍵欄位為id；給了而非字串(數字、String包裝物件等)或不合格(空字串、含NUL或孤立代理字元)者視為無效主鍵而回傳null，讀取即拋錯之值(如已撤銷之Proxy)則reject(invalid pk: must be a readable value)
     * @returns {Promise} 回傳Promise，resolve回傳數據物件，若無此主鍵或主鍵值無效則回傳null，reject回傳Error物件
     */
    async function selectByPkCore(pk) {
        let isErr = false

        //res
        let res = null
        try {

            //check, pk為呼叫端給的值: isestr回false時以assertReadable區分, 不可讀者(拋錯之Symbol.toStringTag、已撤銷之Proxy等)拋出invalid pk: must be a readable value, 走catch之error事件後reject, 不被判為無效主鍵而回null(帳本R-WRITE-ERR-01規則7);
            //可讀而非字串者(數字、String包裝物件等, 即給了而非字串)維持回null(本入口對無效主鍵之既有通道, 帳本R-PKGIVEN-01)
            if (!isestr(pk)) {
                assertReadable(pk, 'pk')

                //未給有效主鍵值視為查無數據
                return null
            }

            //check, 含NUL或孤立代理字元之主鍵亦屬無效(chkPk): 此類主鍵不可能由本套件寫入(寫入側已拒收), 回null而不reject, 不發出error事件
            if (chkPk(pk) !== null) {
                return null
            }

            //ltdt
            let ltdt = await getData()

            //查找資料表內pk, 判定基準與insert、insertBulk、save、del內對既有數據之認定一致(皆以id之字串值比對)
            let kp = getKpPk(ltdt)
            let r = kp.get(pk)

            //check
            if (iseobj(r)) {
                res = r.v
            }
            else {
                //不存在此主鍵, 回傳null
                res = null
            }

        }
        catch (err) {
            isErr = true
            res = procErr(err)
        }

        //check
        if (isErr) {

            //emit, 整批性錯誤須於reject之前發出
            emitError('selectByPk', null, res)

            return Promise.reject(res)
        }

        return res
    }
    async function selectByPk(pk) {
        return serialize(() => selectByPkCore(pk))
    }

    /**
     * 插入數據，僅於主鍵不存在時寫入，已存在者跳過且不覆寫
     *
     * 數據內任何深度(頂層欄位、巢狀物件、陣列內)之Date年份須介於0000-9999(序列化為固定24字元之ISO字串，字典序即時間序)，
     * 範圍外(年份小於0或大於9999，如以new Date(8.64e15)作永不過期哨兵)整批reject且不寫入任何一筆，訊息為invalid data: Date year is out of range 0000-9999 at [路徑]，
     * 不回顯值，於reject之前發出一次error事件、不發出change事件；無效Date維持序列化為null存入；永不過期請改用null或new Date('9999-12-31T23:59:59.999Z')；
     * 資料庫檔內既有之範圍外Date字串不遷移，仍無法以Date條件正確比較，詳見README
     *
     * @memberOf WOrmLowdb
     * @param {Object|Array} data 輸入數據物件或陣列；id給了而非字串者整批reject(invalid id: not a string at [data[k].id])而不替換為新主鍵，id為繼承或自有不可列舉者視為未帶(只認自有可列舉之屬性)，讀取即拋錯者整批reject(invalid data: must be a readable value)
     * @param {Object} [option={}] 輸入設定物件，預設為{}；容器本身不可讀者(如已撤銷之Proxy)整批reject(invalid option: must be a readable value)，成員為拋錯之存取器者整批reject(invalid option.<鍵>: must be a readable value)
     * @param {Boolean} [option.returnList=false] 輸入是否改回傳逐筆結果布林值，預設false；非布林值忽略並用預設，讀取即拋錯者整批reject(invalid option.returnList: must be a readable value)。給true時回傳與輸入等長保序之陣列，各筆為{n,nInserted,ok}，nInserted為1即該筆為新增；聚合計數只回答有幾筆是新的，逐筆結果方能回答是哪幾筆，供下游僅對新資料執行昂貴動作。回傳形式由呼叫點靜態決定，共用之結果處理程式碼不可跨不同取值之呼叫點混用
     * @returns {Promise} 回傳Promise，resolve依returnList回傳插入結果：預設回傳聚合物件{n,nInserted,ok}，n為輸入筆數、nInserted為實際插入筆數；returnList為true時回傳逐筆陣列，各筆n恆為1(主鍵命中或經插入)、ok恆為1(insert之錯誤皆屬整批性而reject，不進逐筆)；reject回傳Error物件
     */
    async function insertCore(getIn) {
        let isErr = false
        let data = null

        //res
        let res = null
        try {

            //getIn, 取呼叫當下所讀得者(insertIn), 讀取時拋錯者於此重拋, 走同一錯誤路徑(error事件恰一次後reject, data引數為null, 帳本R-WRITE-ERR-01)
            let r = getIn()
            let returnList = r.returnList
            data = r.data

            //check, 無數據者直接回傳, 不經catch之後之收尾且不發事件
            if (data === null) {
                if (returnList) {
                    //輸入無效, 對齊save與del之空陣列規定
                    return []
                }
                return {
                    n: 0,
                    nInserted: 0,
                    ok: 1,
                }
            }

            //check, 各元素須為物件, 先於主鍵之判定(帳本R-ROWSHAPE-01)
            assertRows(data)

            //check id
            data = procPk(data, 'insert')

            //check Date, 複本內任何深度之Date年份須介於0000-9999, 範圍外整批reject(帳本R-DATE-01)
            chkDataDate(data)

            //check well-formed, 主鍵(併入NUL)與資料之孤立代理字元, 須於任何讀取與寫入之前完成, 只用上方cloneDeep之複本;
            //置於Date檢核之後: 兩者並存時先報Date(既有行為與測試不變)
            procWellFormed(data)

            //check BigInt, 含不能存入之BigInt者整批reject(帳本R-BIGINT-01)
            chkBigInt(data)

            //rows, 各筆實際存入之列, 其主鍵須與給了者相同(帳本R-ROWKEY-01), 檢查與存入為同一份
            let rows = map(data, (v, k) => toRow(v, 'insert', k))

            //read
            let arrOld = await readData()

            //kp
            let kp = getKpPk(arrOld)

            //each
            let nAll = size(data)
            let ltdone = []
            let ltpush = []
            each(data, (v, k) => {

                //check
                if (!kp.has(v.id)) {
                    //未存在v.id

                    //push
                    ltpush.push(rows[k])

                    //update, 須同步更新kp, 否則同批含重複主鍵者會全數寫入而出現重複主鍵
                    kp.set(v.id, { k: -1, v })

                    ltdone.push(true)
                }
                else {
                    //已存在v.id(含同批重複之非首筆)則不push
                    ltdone.push(false)
                }

            })

            //write, 未有須插入者即不寫檔, 全數已存在屬正常結果
            if (size(ltpush) > 0) {
                await writeData(arrOld, [...arrOld, ...ltpush])
            }

            //res
            if (returnList) {
                //逐筆結果, 與輸入等長保序, 元素沿用逐筆結果之家族形狀(同save與del之元素)
                //n恆為1(主鍵命中既有或經插入而產生), ok恆為1(insert之錯誤皆屬整批性而reject, 不進逐筆),
                //資訊由nInserted承載, filter(v=>v.nInserted===1)之長度必等於聚合模式之nInserted
                res = map(ltdone, function(done) {
                    return {
                        n: 1,
                        nInserted: done ? 1 : 0,
                        ok: 1,
                    }
                })
            }
            else {
                res = {
                    n: nAll,
                    nInserted: size(ltpush),
                    ok: 1,
                }
            }

        }
        catch (err) {
            isErr = true
            res = procErr(err)
        }

        //update, 不能保證插入多少, 一律重設快取
        dropCache()

        //emit, 於change可能須使用select, 故須放在重設快取之後
        if (!isErr) {
            emitChange('insert', data, res)
        }

        //check
        if (isErr) {

            //emit, 整批性錯誤須於reject之前發出
            emitError('insert', data, res)

            return Promise.reject(res)
        }

        return res
    }
    async function insert(data, option = {}) {

        //getIn, 於呼叫當下讀取輸入, 不等佇列輪到
        let getIn = insertIn(data, option)

        return serialize(() => insertCore(getIn))
    }

    /**
     * 批次插入數據，全批視為一個單位，全部插入成功或一筆都不寫入
     * 註: 本函數非insert之加速版，兩者衝突政策不同。insert於主鍵已存在時跳過該筆而整批ok為1，
     * 本函數則整批reject且不寫入任何一筆；同批含重複主鍵者亦視為衝突。確無衝突時兩者結果相同
     * 註: 於本套件不會較insert快，因兩者皆為一次讀檔與一次寫檔，
     * 提供本函數係為與其他w-orm系列套件維持同一組函數，令呼叫端得於各套件間替換而不須改寫呼叫
     * 註: 數據內任何深度之Date年份須介於0000-9999，範圍外(如new Date(8.64e15))整批reject且不寫入任何一筆，規則同insert，詳見insert與README
     *
     * @memberOf WOrmLowdb
     * @param {Object|Array} data 輸入數據物件或陣列；id給了而非字串者整批reject(invalid id: not a string at [data[k].id])而不替換為新主鍵，id為繼承或自有不可列舉者視為未帶(只認自有可列舉之屬性)，讀取即拋錯者整批reject(invalid data: must be a readable value)
     * @returns {Promise} 回傳Promise，resolve回傳插入結果物件{n,nInserted,ok}，n為輸入筆數、nInserted成功時恆等於n，任一筆主鍵已存在則reject回傳Error物件
     */
    async function insertBulkCore(getIn) {
        let isErr = false
        let data = null

        //res
        let res = null
        try {

            //getIn, 取呼叫當下所讀得者(rowsIn), 讀取時拋錯者於此重拋, 走同一錯誤路徑(同insert)
            data = getIn()

            //check, 無數據者直接回傳, 不經catch之後之收尾且不發事件
            if (data === null) {
                return {
                    n: 0,
                    nInserted: 0,
                    ok: 1,
                }
            }

            //check, 各元素須為物件, 先於主鍵之判定(帳本R-ROWSHAPE-01)
            assertRows(data)

            //check id
            data = procPk(data, 'insertBulk')

            //check Date, 複本內任何深度之Date年份須介於0000-9999, 範圍外整批reject(帳本R-DATE-01)
            chkDataDate(data)

            //check well-formed, 同insert(置於Date檢核之後)
            procWellFormed(data)

            //check BigInt, 含不能存入之BigInt者整批reject(帳本R-BIGINT-01)
            chkBigInt(data)

            //rows, 各筆實際存入之列, 其主鍵須與給了者相同(帳本R-ROWKEY-01), 檢查與存入為同一份
            let rows = map(data, (v, k) => toRow(v, 'insertBulk', k))

            //read
            let arrOld = await readData()

            //kp
            let kp = getKpPk(arrOld)

            //nAll
            let nAll = size(data)

            //check, 主鍵檢查於任何寫入之前一次完成, 任一筆衝突即整批中止,
            //同批含重複主鍵者亦於此被偵測為衝突(kp隨檢查同步更新)
            let pkConflict = null
            each(data, (v) => {
                if (kp.has(v.id)) {
                    pkConflict = v.id
                    return false //中止each
                }
                kp.set(v.id, { k: -1, v })
            })

            //check
            if (pkConflict !== null) {
                throw mkErr(`can not insertBulk by existed id[${pkConflict}]`)
            }

            //write, 全部通過檢查方寫入, 且寫檔為單次[寫暫存檔後更名]之原子替換,
            //故全有全無成立: 檢查失敗時尚未修改任何狀態, 寫檔失敗時writeData會還原記憶體
            await writeData(arrOld, [...arrOld, ...rows])

            //res, 未衝突則全數插入, 故nInserted恆等於n
            res = {
                n: nAll,
                nInserted: nAll,
                ok: 1,
            }

        }
        catch (err) {
            isErr = true
            res = procErr(err)
        }

        //update, 不能保證插入多少, 一律重設快取
        dropCache()

        //emit, 於change可能須使用select, 故須放在重設快取之後
        if (!isErr) {
            emitChange('insertBulk', data, res)
        }

        //check
        if (isErr) {

            //emit, 整批性錯誤須於reject之前發出
            emitError('insertBulk', data, res)

            return Promise.reject(res)
        }

        return res
    }
    async function insertBulk(data) {

        //getIn, 於呼叫當下讀取輸入, 不等佇列輪到
        let getIn = rowsIn(data)

        return serialize(() => insertBulkCore(getIn))
    }

    /**
     * 儲存數據，以主鍵為準更新既有數據：有給之欄位(自有可列舉且值不為undefined)以新值整個取代，不分純量、陣列、物件，未給之欄位保留；主鍵不存在且autoInsert為true時改為插入
     *
     * 數據內任何深度之Date年份須介於0000-9999，範圍外(如new Date(8.64e15))整批reject且不寫入任何一筆(逐筆失敗之ok為0機制不適用)，規則同insert，詳見insert與README；
     * autoInsert為false而主鍵不存在(不會寫入)者亦先經同一檢核；寫入之Date皆來自已檢核之數據，已存在於資料庫之字串不檢核
     *
     * @memberOf WOrmLowdb
     * @param {Object|Array} data 輸入數據物件或陣列；id給了而非字串者該筆ok為0並附err(invalid id: not a string at [data[k].id])而不替換為新主鍵，id為繼承或自有不可列舉者視為未帶(只認自有可列舉之屬性；autoGenPk為true時補新主鍵，為false時整批reject)，讀取即拋錯者整批reject(invalid data: must be a readable value)
     * @param {Object} [option={}] 輸入設定物件，預設為{}；容器本身不可讀者(如已撤銷之Proxy)整批reject(invalid option: must be a readable value)，成員為拋錯之存取器或不可讀之值者整批reject(invalid option.<鍵>: must be a readable value)
     * @param {boolean} [option.autoInsert=true] 輸入是否於儲存時發現原本無數據，則自動改以插入處理，預設為true；僅嚴格給false才不插入，其餘可讀之值(含null、0、''、'false')一律視同true，值本身不可讀者整批reject(invalid option.autoInsert: must be a readable value)
     * @returns {Promise} 回傳Promise，resolve回傳與輸入等長之儲存結果陣列，各筆為{n,nInserted,nModified,ok}，n為命中或新增之筆數(未命中且不插入者為0)，單筆失敗者n為1、ok為0並附err，reject回傳Error物件
     */
    async function saveCore(getIn) {
        let isErr = false
        let data = null

        //res
        let res = null
        try {

            //getIn, 取呼叫當下所讀得者(saveIn), 讀取時拋錯者於此重拋, 走同一錯誤路徑(同insert)
            let r = getIn()
            let autoInsert = r.autoInsert
            data = r.data

            //check, 無數據者於選項檢核(saveIn)之後才回傳(帳本R-EMPTYOPT-01), 不經catch之後之收尾且不發事件
            if (data === null) {
                return []
            }

            //check, 各元素須為物件, 先於主鍵之判定(帳本R-ROWSHAPE-01)
            assertRows(data)

            //check id
            data = procPk(data, 'save')

            //check Date, 複本內任何深度之Date年份須介於0000-9999, 範圍外整批reject(帳本R-DATE-01); 其後寫入之Date皆來自此複本
            chkDataDate(data)

            //msgs, 各筆主鍵(併入NUL)與資料之良構檢核結果(合格者為null), 於任何讀取與寫入之前完成, 只用上方cloneDeep之複本;
            //save為逐筆函數, 不合格者僅該筆失敗(ok為0並附err), 同批其他筆照常處理
            let msgs = map(data, function(v, k) {
                return getWellFormedMsg(v, k)
            })

            //check BigInt, 含不能存入之BigInt者整批reject(帳本R-BIGINT-01); 已判為該筆失敗者不寫入, 不檢核
            chkBigInt(data.filter((v, k) => msgs[k] === null))

            //read
            let arrOld = await readData()

            //arrNew, 逐筆修改於複本上進行, 全部完成後方取代與寫檔
            let arrNew = [...arrOld]

            //kp
            let kp = getKpPk(arrNew)

            //fatals, 逐筆處理中須令整批拒絕之錯誤(帳本R-BIGINT-01、R-ROWKEY-01規則3): 須寫入而無法序列化者, 不因同批後筆取代其內容而不回報
            let fatals = []
            let orFatal = (f) => {
                try {
                    return f()
                }
                catch (err) {
                    fatals.push(err)
                    throw err
                }
            }

            //pmSeries, 回呼之第二參數為批次索引
            let b = false
            res = await pmSeries(data, async(v, k) => {

                //rest
                let rest = null

                try {

                    //不合格者以該筆失敗回報(下方catch組成ok為0之結果), 先於該筆之任何讀取與寫入
                    if (msgs[k] !== null) {
                        throw mkErr(msgs[k])
                    }

                    //查找資料表內v.id
                    let r = kp.get(v.id)

                    //existed
                    let existed = iseobj(r)

                    //check
                    if (existed) {
                        //已存在v.id

                        //vv, 現值; 本批前筆所寫入者取其存入後之內容
                        let vv = r.isNew ? orFatal(() => toStored(r.v)) : r.v

                        //vIn, 有給之欄: v之自有可列舉欄位去除值為undefined者(帳本R-MERGETYPE-01), 原型上之欄位不屬該列(同insert);
                        //已於入口檢核(msgs); 現值vv之既有內容不檢核: 舊資料之孤立代理字元不遷移(lowdb保真而留存), 不得使對該列之無關更新被拒
                        let vIn = Object.fromEntries(Object.entries(v).filter((e) => e[1] !== undefined))

                        //check BigInt, 原型有toJSON之列於入口不檢核(其輸出由寫入時判定), 更新時存入者為自有欄位, 故於此檢核
                        if (typeof v.toJSON === 'function') {
                            orFatal(() => chkBigInt(vIn))
                        }

                        //vm, 更新後實際存入之列, 另建新物件以免污染原數據: 有給之欄以新值整個取代, 未給之欄保留現值(帳本R-MERGETYPE-01);
                        //合併後仍有toJSON者先取其輸出, 令比對與寫入為同一份而toJSON只執行一次, 其主鍵須與給了者相同(帳本R-ROWKEY-01)
                        let vm = toRow({ ...vv, ...vIn }, 'save', k)

                        //判定基準為[更新後之列與現值相同], 而非[待寫入物件與現值全等],
                        //令nModified忠實反映是否真的寫入, 僅給部份欄位且值皆相同者不應回報已修改
                        if (isSameStored(vm, vv)) {
                            //更新後與現值相同不須寫入, 惟已命中v.id故n為1
                            rest = {
                                n: 1,
                                nInserted: 0,
                                nModified: 0,
                                ok: 1,
                            }
                        }
                        else {
                            //更新後與現值不同須寫入

                            //update
                            arrNew[r.k] = vm
                            kp.set(v.id, { k: r.k, v: vm, isNew: true })

                            b = true

                            rest = {
                                n: 1,
                                nInserted: 0,
                                nModified: 1,
                                ok: 1,
                            }
                        }

                    }
                    else {
                        //不存在v.id, 若autoInsert則須插入
                        if (autoInsert) {

                            //row, 其主鍵須與給了者相同(帳本R-ROWKEY-01)
                            let row = toRow(v, 'save', k)

                            //push
                            kp.set(v.id, { k: size(arrNew), v: row, isNew: true })
                            arrNew.push(row)

                            b = true

                            rest = {
                                n: 1,
                                nInserted: 1,
                                nModified: 0,
                                ok: 1,
                            }

                        }
                        else {
                            //未命中且未開啟autoInsert, 未命中故n為0
                            rest = {
                                n: 0,
                                nInserted: 0,
                                nModified: 0,
                                ok: 1,
                            }
                        }
                    }

                }
                catch (err) {

                    //本筆失敗不中斷整批, 以ok為0並附err回報, 由呼叫端逐筆檢查
                    rest = {
                        n: 1,
                        nInserted: 0,
                        nModified: 0,
                        ok: 0,
                        err: procMsg(err),
                    }

                }

                return rest
            })

            //check, 以批次內最先者之原錯誤整批拒絕, 先於寫檔
            if (fatals.length > 0) {
                throw fatals[0]
            }

            //write
            if (b) {
                await writeData(arrOld, arrNew)
            }

        }
        catch (err) {
            isErr = true
            res = procErr(err)
        }

        //update, 不能保證變更多少, 一律重設快取
        dropCache()

        //emit, 於change可能須使用select, 故須放在重設快取之後
        if (!isErr) {

            //emit, 逐筆失敗於該筆結果定案後發出, 每筆一次
            //此事件之發出不表示整批失敗, 整批仍resolve, 該筆以ok為0回報
            each(res, (rest, k) => {
                if (get(rest, 'ok') === 0) {
                    emitError('save', [get(data, k)], get(rest, 'err'))
                }
            })

            //emit, 逐筆插入另發出mode為insert之事件, 供呼叫端區辨新增與更新
            //逐筆結果與輸入等長保序, 故由nInserted即可定位係哪幾筆走插入, 不須另行記錄
            each(res, (rest, k) => {
                if (get(rest, 'nInserted') === 1) {
                    emitChange('insert', [get(data, k)], rest)
                }
            })

            //emit, 逐筆失敗之error事件已於上方發出, 故必早於本整批change
            emitChange('save', data, res)

        }

        //check
        if (isErr) {

            //emit, 整批性錯誤須於reject之前發出
            emitError('save', data, res)

            return Promise.reject(res)
        }

        return res
    }
    async function save(data, option = {}) {

        //getIn, 於呼叫當下讀取輸入, 不等佇列輪到
        let getIn = saveIn(data, option)

        return serialize(() => saveCore(getIn))
    }

    /**
     * 刪除數據，依主鍵刪除
     *
     * @memberOf WOrmLowdb
     * @param {Object|Array} data 輸入數據物件或陣列；id非字串(含未給、繼承或自有不可列舉者，只認自有可列舉之屬性)者該筆ok為0並附err，讀取即拋錯者整批reject(invalid data: must be a readable value)
     * @returns {Promise} 回傳Promise，resolve回傳與輸入等長之刪除結果陣列，各筆為{n,nDeleted,ok}，n為主鍵命中筆數，未給有效id者n為0、ok為0並附err，處理時拋錯者n為1、ok為0並附err，reject回傳Error物件
     */
    async function delCore(getIn) {
        let isErr = false
        let data = null

        //res
        let res = null
        try {

            //getIn, 取呼叫當下所讀得者(rowsIn), 讀取時拋錯者於此重拋, 走同一錯誤路徑(同insert)
            data = getIn()

            //check, 無數據者直接回傳, 不經catch之後之收尾且不發事件
            if (data === null) {
                return []
            }

            //read
            let arrOld = await readData()

            //kp
            let kp = getKpPk(arrOld)

            //pmSeries, 回呼之第二參數為批次索引
            let kpDel = {}
            let b = false
            res = await pmSeries(data, async(v, k) => {

                //rest
                let rest = null

                try {

                    //id
                    let id = isRow(v) ? get(v, 'id') : undefined //不是物件之元素為未給(帳本R-ROWSHAPE-01)
                    //check, 主鍵之檢核(chkPk): 非字串、空字串、含NUL、含孤立代理字元者皆無效
                    let msgPk = chkPk(id)

                    //check, 主鍵只認自有可列舉之屬性(帳本R-PKOWN-01): 有效字串而為繼承者視為未給, 同未給id之處置(chkPk(undefined), 訊息not a string),
                    //不得以原型上之值刪除同值之既有列; 已為無效者(繼承之空字串、數字等)沿用上方原訊息(不多查描述子)
                    if (msgPk === null && !isOwnPk(v)) {
                        msgPk = chkPk(undefined)
                    }

                    //check
                    if (msgPk !== null) {
                        //未給有效v.id視為該筆數據有問題而無法處理, 以ok為0並附err回報,
                        //與[已給v.id但查無數據]之ok為1有別, 二者須可由ok分辨; 訊息為固定詞彙, 含批次索引而不回顯值
                        //註: 亦不可將無效主鍵送進查詢條件, 故於此直接定案
                        rest = {
                            n: 0,
                            nDeleted: 0,
                            ok: 0,
                            err: `invalid id: ${msgPk} at [data[${k}].id]`,
                        }
                    }
                    else {

                        //查找資料表內v.id
                        let r = kp.get(id)

                        //check
                        if (iseobj(r)) {
                            //已存在v.id則須刪除

                            //push
                            kpDel[r.k] = true

                            //update, 須同步移除, 否則同批重複主鍵者會重複計入nDeleted
                            kp.delete(id)

                            b = true

                            rest = {
                                n: 1,
                                nDeleted: 1,
                                ok: 1,
                            }

                        }
                        else {
                            //不存在v.id則不刪除, 未命中故n為0
                            rest = {
                                n: 0,
                                nDeleted: 0,
                                ok: 1,
                            }

                        }

                    }

                }
                catch (err) {

                    //本筆失敗不中斷整批, 以ok為0並附err回報, 由呼叫端逐筆檢查
                    rest = {
                        n: 1,
                        nDeleted: 0,
                        ok: 0,
                        err: procMsg(err),
                    }

                }

                return rest
            })

            //write
            if (b) {
                let arrNew = filter(arrOld, (v, k) => {
                    return !haskey(kpDel, k)
                })
                await writeData(arrOld, arrNew)
            }

        }
        catch (err) {
            isErr = true
            res = procErr(err)
        }

        //update, 不能保證刪除多少, 一律重設快取
        dropCache()

        //emit, 於change可能須使用select, 故須放在重設快取之後
        if (!isErr) {

            //emit, 逐筆失敗於該筆結果定案後發出, 每筆一次
            //此事件之發出不表示整批失敗, 整批仍resolve, 該筆以ok為0回報
            each(res, (rest, k) => {
                if (get(rest, 'ok') === 0) {
                    emitError('del', [get(data, k)], get(rest, 'err'))
                }
            })

            //emit, 逐筆失敗之error事件已於上方發出, 故必早於本整批change
            emitChange('del', data, res)

        }

        //check
        if (isErr) {

            //emit, 整批性錯誤須於reject之前發出
            emitError('del', data, res)

            return Promise.reject(res)
        }

        return res
    }
    async function del(data) {

        //getIn, 於呼叫當下讀取輸入, 不等佇列輪到
        let getIn = rowsIn(data)

        return serialize(() => delCore(getIn))
    }

    /**
     * 依條件刪除多筆數據(破壞性操作，須審慎使用，非必要不用；刪除單筆請用del)
     *
     * 使用須知:
     * 1. 不給條件即刪除全部數據: find未給、為undefined或為{}時，刪除資料表內全部數據，不另行確認。
     *    給了條件才是部分刪除。
     * 2. 傳了值卻不是條件物件(null、陣列含[]與[{...}]、字串、數值、布林、函數、Date、RegExp、Map、Set、類別實例等)
     *    一律整批reject，不視為{}，不刪除任何數據。
     * 3. 條件僅支援系列白名單: 欄位等值{欄:純量}(多欄為AND)、欄位運算子$eq $ne $gt $gte $lt $lte(值為純量)與
     *    $in $nin(值為純量陣列)、文件層$and $or(值為條件物件之非空陣列)。純量為字串(不含NUL字元與孤立代理字元)、有限數字、布林、有效Date(年份須介於0000-9999，範圍外整批reject，見第6點)；
     *    null僅可用於欄位等值、$eq、$ne。白名單外之運算子($not $nor $regex $options $exists $where $expr $like $ilike等)、
     *    欄位層$and/$or、子查詢、函數值、Symbol鍵、undefined值、空的$nin/$and/$or等一律整批reject，
     *    訊息為invalid find: 原因 at [路徑]，且不刪除任何數據。
     * 4. 與select共用同一檢核與同一條件，select(find)命中之數據即本函數刪除之數據；
     *    建議先以select(find)確認命中範圍再刪除(useCache開啟且他行程已寫入時，select可能回傳快取，而本函數一律直讀資料庫)。
     * 5. 條件值若來自可能為undefined、null或空陣列之變數，呼叫端須先自行判斷；undefined值會reject而非被忽略，
     *    空的$nin會reject，$in:[]則為恆假(刪除0筆)。
     * 6. 語意差異(依後端，見README): MongoDB式: $ne(比較值非null時)與$nin會命中欄位為null或缺欄之數據，$ne:null則排除之；
     *    欄名同於Object.prototype成員(constructor、toString等)者，數據無此自有欄位時視為缺欄；
     *    Date條件於本後端轉為ISO字串後以字典序比較(與字串型欄位亦會比較)：條件內任何位置之Date其年份須介於0000-9999，
     *    範圍外(年份小於0或大於9999，如new Date(8.64e15)、new Date(-8.64e15))整批reject，訊息為invalid find: Date year is out of range 0000-9999 at [路徑]，
     *    不回顯值，不讀檔、不刪除任何數據；數據側自1.0.34起insert、insertBulk與save寫入時已拒收範圍外Date，
     *    但資料庫檔內既有之範圍外Date字串(舊版以new Date(8.64e15)作永不過期哨兵存入者)仍無法以Date條件正確比較
     *    (例如{t:{$lt:現在}}會命中哨兵並將其刪除)，請自行清理或改寫，見README。
     *    需明確表達時可用可攜寫法: 排除NULL為{$and:[{f:{$ne:null}},{f:{$ne:x}}]}，含NULL為{$or:[{f:null},{f:{$ne:x}}]}。
     *
     * n與nDeleted皆為實際刪除筆數，不取全表筆數。條件無命中時回{n:0,nDeleted:0,ok:1}，不視為錯誤。
     *
     * @memberOf WOrmLowdb
     * @param {Object} [find={}] 輸入刪除條件物件，不給予find則代表刪除全部數據
     * @returns {Promise} 回傳Promise，resolve回傳刪除結果物件{n,nDeleted,ok}，reject回傳Error物件
     */
    async function delAllCore(find) {

        //find, 入口檢核後之複本(procFind), 不再讀取呼叫端之條件
        let isErr = false

        //res
        let res = null
        try {

            //read
            let arrOld = await readData()

            //filter
            let nAll = size(arrOld)
            let nDel = 0
            let arrNew = null
            if (Reflect.ownKeys(find).length > 0) {

                //match, 與select共用同一逐筆判定
                let match = mkMatch(find)

                //filter, 以與select同一條件逐筆判定, 保留未命中者
                arrNew = filter(arrOld, (v) => {
                    return !match(v)
                })

                //nDel
                nDel = nAll - size(arrNew)
                // console.log('nDel', nDel)

            }
            else {
                //find未給或為空物件時刪除全部數據

                //nDel
                nDel = nAll

                //empty
                arrNew = []

            }

            //write, 無命中即不寫檔, 屬正常結果
            if (nDel > 0) {
                await writeData(arrOld, arrNew)
            }

            //res, n為實際刪除筆數而非全表筆數, 故與nDeleted同值
            res = {
                n: nDel,
                nDeleted: nDel,
                ok: 1,
            }

        }
        catch (err) {
            isErr = true
            res = procErr(err)
        }

        //update, 不能保證刪除多少, 一律重設快取
        dropCache()

        //emit, 於change可能須使用select, 故須放在重設快取之後
        if (!isErr) {
            emitChange('delAll', null, res)
        }

        //check
        if (isErr) {

            //emit, 整批性錯誤須於reject之前發出
            emitError('delAll', null, res)

            return Promise.reject(res)
        }

        return res
    }
    async function delAll(find = {}) {

        //check find, 置於serialize佇列之外, 錯誤不占佇列(R-FIND-01)
        let pf = procFind('delAll', find)
        if (pf.err) {
            return Promise.reject(pf.err)
        }

        return serialize(() => delAllCore(pf.fc))
    }

    //bind
    ee.select = select
    ee.selectByPk = selectByPk
    ee.insert = insert
    ee.insertBulk = insertBulk
    ee.save = save
    ee.del = del
    ee.delAll = delAll

    return ee
}


export default WOrmLowdb
