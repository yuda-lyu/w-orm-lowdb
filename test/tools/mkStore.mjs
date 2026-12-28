import fs from 'fs'
import WOrm from '../../src/WOrmLowdb.mjs'


//mkStore, 供w-orm-lowdb、w-orm-level、w-orm-lmdb內容相同之測試檔共用之介面, 只有本檔隨後端而異
//  name為測試之名稱, 資料庫一律建於test/_tmp/<name>; mk()每次給一個全新之資料表, 並記錄其事件
export let mkStore = (name) => {
    let root = `./test/_tmp/${name}`
    let n = 0
    let init = () => {
        fs.rmSync(root, { recursive: true, force: true })
        fs.mkdirSync(root, { recursive: true })
    }
    let mk = async (opt = {}) => {
        n++
        let wo = WOrm({ url: `${root}/c${n}.json`, db: 'worm', cl: 't', ...opt })
        let evs = []
        wo.on('error', (mode, data, err) => evs.push(['error', mode, data, err]))
        wo.on('change', (mode, data, res) => evs.push(['change', mode, data, res]))
        return { wo, evs }
    }
    let clean = async () => {
        fs.rmSync(root, { recursive: true, force: true })
    }
    return { init, mk, clean }
}


//isJson, 是否以JSON存放: 為true者位元組值與Map等經JSON存入後會改變
export let isJson = true
