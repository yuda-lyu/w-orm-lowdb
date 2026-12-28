import assert from 'assert/strict'
import fs from 'fs'
import path from 'path'
import WOrm from '../src/WOrmLowdb.mjs'
import { badVals, badOpts, locNames, runCode, rootOf } from './tools/storeOptCases.mjs'


//決定儲存位置之設定(統一規格T14, 帳本R-STOREOPT-01):
//  規則1 opt.url、opt.db、opt.cl: undefined、null為未給而取預設; 給了而不是有內容之字串者, 建構時同步拋invalid opt.<鍵>: must be a non-empty string
//  規則2 opt本身: undefined、null取全部預設; 給了而不是物件者拋invalid opt: must be an object; 類別實例、無原型物件等照收, 繼承之鍵照讀
//  規則3 先於建立任何檔案與資料夾; 訊息為固定詞彙(逐案比對全文, 故不含輸入值)
//  規則4 不可讀者與含孤立代理字元者之訊息不變; 每鍵只讀一次
//  規則5 其餘鍵給了而型別不符者仍忽略並用預設
//  規則6 opt.url之任一段以點結尾者拋invalid opt.<鍵>: must not end with a dot, 段落為.或..者與結尾為空白者照收
//  規則7 opt.db、opt.cl含冒號者拋invalid opt.<鍵>: must not contain a colon; 二者不組成路徑, 以點結尾者照收
//資料檔於首次寫入時才建立, 故照收之案皆寫入一筆; 預設位置為相對路徑, 故無效值與取預設之案皆於子行程內執行, 其工作目錄為自建之空夾
describe('storeopt', function() {
    let root = rootOf('storeopt')
    let src = new URL('../src/WOrmLowdb.mjs', import.meta.url).href
    let nDir = 0
    let bad = null

    //mkDir, 每案一個空夾
    let mkDir = () => {
        let d = path.join(root, `c${nDir++}`)
        fs.mkdirSync(d, { recursive: true })
        return d
    }

    //names, 夾內之資料表位置<檔案>:<db>:<cl>
    let names = (d) => fs.readdirSync(d, { recursive: true, withFileTypes: true })
        .filter((v) => v.isFile())
        .map((v) => path.join(v.parentPath, v.name))
        .flatMap((f) => Object.keys(JSON.parse(fs.readFileSync(f, 'utf8'))).map((k) => `${path.relative(d, f)}:${k}`))
        .sort()

    before(function() {
        fs.rmSync(root, { recursive: true, force: true })
        let d = mkDir()
        bad = runCode(src, d, `r = await tryCases(WOrm, ${JSON.stringify(d)}, { url: './u.json', db: 'd', cl: 'c' }, ['url'])`)
    })

    after(function() {
        fs.rmSync(root, { recursive: true, force: true })
    })

    for (let key of ['url', 'db', 'cl']) {
        for (let [nm] of badVals) {
            it(`opt.${key} is ${nm}: throws and creates nothing`, function() {
                assert.deepEqual(bad[`opt.${key} is ${nm}`], [`invalid opt.${key}: must be a non-empty string`, []])
            })
        }

        it(`opt.${key} has a lone surrogate: throws and creates nothing`, function() {
            assert.deepEqual(bad[`opt.${key} has a lone surrogate`], [`invalid opt.${key}: string contains lone surrogate`, []])
        })

        it(`opt.${key} has a NUL: accepted when constructing, ${key === 'url' ? 'then every operation rejects with the error of the file system' : 'and used as given'}`, async function() {
            let d = mkDir()
            let loc = { url: 'u.json', db: 'd', cl: 'c', [key]: 'a\u0000b' }
            let wo = WOrm({ ...loc, url: path.join(d, loc.url) })
            let evs = []
            wo.on('error', (...args) => evs.push(args))
            if (key === 'url') {
                for (let [fn, op] of Object.entries({ insert: () => wo.insert({ id: 'a' }), select: () => wo.select() })) {
                    evs.length = 0
                    await assert.rejects(op(), { code: 'ERR_INVALID_ARG_VALUE' }, fn)
                    assert.deepEqual(evs.map((v) => v[0]), [fn])
                }
                assert.deepEqual(fs.readdirSync(d), [])
                return
            }
            await wo.insert({ id: 'a' })
            assert.deepEqual(await wo.select(), [{ id: 'a' }])
            assert.deepEqual(names(d), [`${loc.url}:${loc.db}:${loc.cl}`])
            assert.deepEqual(evs, [])
        })

        it(`opt.${key} of whitespace only is used as given`, async function() {
            let d = mkDir()
            let loc = { url: 'u.json', db: 'd', cl: 'c', [key]: ' ' }
            await WOrm({ ...loc, url: path.join(d, loc.url) }).insert({ id: 'a' })
            assert.deepEqual(names(d), [`${loc.url}:${loc.db}:${loc.cl}`])
        })

        it(`opt.${key} is read once`, async function() {
            let loc = { url: path.join(mkDir(), 'u.json'), db: 'd', cl: 'c' }
            let v = loc[key]
            let n = 0
            Object.defineProperty(loc, key, {
                get: () => {
                    n++
                    return v
                }
            })
            await WOrm(loc).insert({ id: 'a' })
            assert.equal(n, 1)
        })
    }

    for (let key of ['url']) {
        for (let [v, isBad] of locNames) {
            let nm = `opt.${key} is ${JSON.stringify(v)}`
            if (isBad) {
                it(`${nm}: throws and creates nothing`, function() {
                    assert.deepEqual(bad[nm], [`invalid opt.${key}: must not end with a dot`, []])
                })
                continue
            }
            it(`${nm}: accepted`, function() {
                assert.equal(bad[nm][0], 'constructed')
            })
        }
    }

    //冒號分隔資料庫名稱與資料表名稱(<db>:<cl>), 名稱本身含冒號者不同之組合可得同一鍵
    for (let key of ['db', 'cl']) {
        for (let v of [':', 'a:b', ':a', 'a:']) {
            it(`opt.${key} is ${JSON.stringify(v)}: throws and creates nothing`, function() {
                let d = mkDir()
                assert.throws(() => WOrm({ url: path.join(d, 'u.json'), db: 'd', cl: 'c', [key]: v }), (err) => err.message === `invalid opt.${key}: must not contain a colon`)
                assert.deepEqual(fs.readdirSync(d), [])
            })
        }

        it(`opt.${key} ends with a dot, or has a full-width colon or a slash: used as given`, async function() {
            let d = mkDir()
            for (let v of ['k.', 'k', 'a：b', 'a/b.']) {
                await WOrm({ url: path.join(d, 'u.json'), db: 'd', cl: 'c', [key]: v }).insert({ id: 'a' })
            }
            assert.deepEqual(names(d), ['a/b.', 'a：b', 'k', 'k.'].map((v) => key === 'db' ? `u.json:${v}:c` : `u.json:d:${v}`).sort())
        })
    }

    it('the rows an earlier version stored under a name with a colon stay in the file', async function() {
        let url = path.join(mkDir(), 'u.json')
        let old = { 'a:b:c': [{ id: 'x', v: 1 }] }
        fs.writeFileSync(url, JSON.stringify(old))
        await WOrm({ url, db: 'd', cl: 'c' }).insert({ id: 'a' })
        assert.deepEqual(JSON.parse(fs.readFileSync(url, 'utf8')), { ...old, 'd:c': [{ id: 'a' }] })
    })

    for (let [nm] of badOpts) {
        it(`opt is ${nm}: throws and creates nothing`, function() {
            assert.deepEqual(bad[`opt is ${nm}`], ['invalid opt: must be an object', []])
        })
    }

    it('opt is a revoked Proxy of a function: still reported as unreadable', function() {
        let { proxy, revoke } = Proxy.revocable(() => {}, {})
        revoke()
        assert.throws(() => WOrm(proxy), (err) => err.message === 'invalid opt: must be a readable value')
    })

    //照收之物件, 其url、db、cl皆須採用
    class Cfg {
        constructor(url) {
            this.u = url
        }

        get url() {
            return this.u
        }

        get db() {
            return 'd'
        }

        get cl() {
            return 'c'
        }
    }
    class Tagged extends Cfg {
        get [Symbol.toStringTag]() {
            return 'Tagged'
        }
    }
    for (let [nm, mk] of [
        ['plain object', (o) => o],
        ['object without prototype', (o) => Object.assign(Object.create(null), o)],
        ['object inheriting the keys', (o) => Object.create(o)],
        ['class instance with getters', (o) => new Cfg(o.url)],
        ['class instance with its own tag', (o) => new Tagged(o.url)],
        ['Proxy of a plain object', (o) => new Proxy(o, {})],
        ['module namespace', (o) => import(`data:text/javascript,${encodeURIComponent(`export let url = ${JSON.stringify(o.url)}, db = 'd', cl = 'c'`)}`)],
        ['object whose tag cannot be read', (o) => Object.defineProperty(o, Symbol.toStringTag, {
            get() {
                throw new Error('a')
            }
        })],
    ]) {
        it(`opt is a ${nm}: its url, db and cl are used`, async function() {
            let d = mkDir()
            await WOrm(await mk({ url: path.join(d, 'u.json'), db: 'd', cl: 'c' })).insert({ id: 'a' })
            assert.deepEqual(names(d), ['u.json:d:c'])
        })
    }

    //run, 於子行程以工作目錄為空夾逐一建構, 回傳夾內之資料表位置
    let run = (code) => {
        let d = mkDir()
        runCode(src, d, `
            for (let args of ${code}) {
                await WOrm(...args).insert({ id: 'a' })
            }`)
        return names(d)
    }

    it('undefined and null are not given: the defaults are used', function() {
        assert.deepEqual(run('[[], [undefined], [null], [{}], [{ url: undefined, db: undefined, cl: undefined }], [{ url: null, db: null, cl: null }]]'), ['db.json:worm:test'])
        assert.deepEqual(run('[[{ db: "d", cl: "c" }], [{ url: "./u.json", cl: "c", db: null }], [{ url: "./u.json", db: "d", cl: undefined }]]'), ['db.json:d:c', 'u.json:d:test', 'u.json:worm:c'])
    })

    it('opt.url is relative to the current folder of a drive (C:./k): accepted', function() {
        let isWin = process.platform === 'win32'
        let pre = isWin ? process.cwd().slice(0, 2) : 'c:'
        assert.deepEqual(run(`[[{ url: '${pre}./k.json', db: 'd', cl: 'c' }]]`), [`${isWin ? '' : 'c:./'}k.json:d:c`])
    })

    it('other options of a wrong type are still ignored', async function() {
        let wo = WOrm({ url: path.join(mkDir(), 'u.json'), db: 'd', cl: 'c', useCache: 'yes', autoGenPk: 0, logDetail: 1, funLog: 'f' })
        assert.deepEqual(await wo.insert({ v: 1 }), { n: 1, nInserted: 1, ok: 1 })
    })

})
