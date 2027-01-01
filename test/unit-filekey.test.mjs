import assert from 'assert/strict'
import fs from 'fs'
import path from 'path'
import WOrm from '../src/WOrmLowdb.mjs'


//rulebook R-FILEKEY-01: 同一資料庫檔案之不同寫法共用同一序列化佇列與快取版次; 同一行程內任一實例對同一資料表之寫入皆使快取失效
//rulebook R-DBFILE-01: 根不是一般物件或資料表之值不是陣列者, 各操作皆以固定訊息整批拒絕而不寫檔


describe('unit-filekey', function() {
    let root = './test/_tmp/filekey'
    let isWin = process.platform === 'win32'
    let n = 0

    before(function() {
        fs.rmSync(root, { recursive: true, force: true })
        fs.mkdirSync(root, { recursive: true })
    })
    after(function() {
        fs.rmSync(root, { recursive: true, force: true })
    })

    let mkDir = () => {
        n++
        let fd = `${root}/d${n}`
        fs.mkdirSync(fd)
        return fd
    }
    let ids = (rs) => rs.map((v) => v.id).sort()
    let rej = async (p) => {
        let r = await p.then((v) => ({ v }), (err) => ({ err }))
        assert.ok('err' in r, `應reject而實際resolve: ${JSON.stringify(r.v)}`)
        assert.ok(r.err instanceof Error)
        return r.err.message
    }

    //SPELL, 同一檔案之各種寫法, 第一個為基準
    let SPELL = {
        '相對路徑': (fd) => `${fd}/Db.json`,
        '絕對路徑': (fd) => path.resolve(fd, 'Db.json'),
        '含.之路徑': (fd) => `${fd}/./Db.json`,
        '含..之路徑': (fd) => {
            fs.mkdirSync(`${fd}/x`, { recursive: true }) //Windows以外之平台, 中間之資料夾須存在
            return `${fd}/x/../Db.json`
        },
        '連續之分隔字元': (fd) => `${fd}//Db.json`,
        '經目錄連結': (fd) => {
            let link = `${fd}-link`
            fs.symlinkSync(path.resolve(fd), link, 'junction')
            return `${link}/Db.json`
        },
    }
    if (isWin) {
        SPELL['檔名之大小寫不同'] = (fd) => `${fd}/dB.JSON`
        SPELL['資料夾之大小寫不同'] = (fd) => `${fd.toUpperCase()}/Db.json`
        SPELL['反斜線'] = (fd) => path.normalize(`${fd}/Db.json`)
    }
    else {
        //目錄連結之後接..者, 由系統解析為連結目標之上層; Windows則先以字面消去, 指連結所在之資料夾
        SPELL['目錄連結之後接..'] = (fd) => {
            fs.mkdirSync(`${fd}/sub`, { recursive: true })
            fs.mkdirSync(`${fd}-lk`, { recursive: true })
            fs.symlinkSync(path.resolve(fd, 'sub'), `${fd}-lk/k`)
            return `${fd}-lk/k/../Db.json`
        }
    }

    describe('同一檔案之不同寫法', function() {
        for (let [name, spell] of Object.entries(SPELL)) {
            for (let isExist of [false, true]) {
                it(`${name}(${isExist ? '檔案已存在' : '檔案尚未建立'}): 併發寫入不遺失, 且使彼此之快取失效`, async function() {
                    let fd = mkDir()
                    let url0 = SPELL['相對路徑'](fd)
                    if (isExist) {
                        fs.writeFileSync(url0, '{"worm:t":[]}')
                    }
                    let a = WOrm({ url: url0, db: 'worm', cl: 't', useCache: true })
                    let b = WOrm({ url: spell(fd), db: 'worm', cl: 't', useCache: true })
                    let want = []
                    let pms = []
                    for (let i = 0; i < 6; i++) {
                        pms.push(a.insert({ id: `a${i}` }), b.insert({ id: `b${i}` }))
                        want.push(`a${i}`, `b${i}`)
                    }
                    await Promise.all(pms)
                    want.sort()
                    assert.deepEqual(ids(await a.select()), want)
                    assert.deepEqual(ids(await b.select()), want)
                    assert.deepEqual(ids(JSON.parse(fs.readFileSync(url0, 'utf8'))['worm:t']), want)

                    await b.delAll()
                    assert.deepEqual(await a.select(), [])
                    await a.insert({ id: 'z' })
                    assert.deepEqual(await b.select(), [{ id: 'z' }])
                })
            }
        }

        //Windows之檔名不分大小寫, 逐字元比對: Σ於字尾與字中皆對應σ; İ與i加組合符號為不同檔案
        for (let [na, nb, isSame] of [['ΑΣ_x', 'ασ_x', true], ['ΑΣ.json', 'ασ.json', true], ['İ.json', 'i\u0307.json', false]]) {
            (isWin ? it : it.skip)(`檔名${na}與${nb}(檔案尚未建立)為${isSame ? '同一' : '不同'}檔案: 併發寫入不遺失, ${isSame ? '且使彼此之快取失效' : '且不影響彼此之快取'}`, async function() {
                let fd = mkDir()
                let a = WOrm({ url: `${fd}/${na}`, db: 'worm', cl: 't', useCache: true })
                let b = WOrm({ url: `${fd}/${nb}`, db: 'worm', cl: 't', useCache: true })
                let pms = []
                let wa = []
                let wb = []
                for (let i = 0; i < 6; i++) {
                    pms.push(a.insert({ id: `a${i}` }), b.insert({ id: `b${i}` }))
                    wa.push(`a${i}`)
                    wb.push(`b${i}`)
                }
                await Promise.all(pms)
                assert.deepEqual(ids(await a.select()), isSame ? [...wa, ...wb] : wa)
                assert.deepEqual(ids(await b.select()), isSame ? [...wa, ...wb] : wb)
                assert.equal(fs.readdirSync(fd).length, isSame ? 1 : 2)

                //a之快取仍在, 於b寫入後是否失效
                fs.writeFileSync(`${fd}/${na}`, '{"worm:t":[{"id":"now"}]}')
                await b.insert({ id: 'k' })
                assert.deepEqual(ids(await a.select()), isSame ? ['k', 'now'] : wa)
            })
        }

        it('Windows以外之平台: 大小寫不同者為不同檔案, 其餘寫法仍為同一檔案', async function() {
            let desc = Object.getOwnPropertyDescriptor(process, 'platform')
            for (let [platform, name, isSame] of [['linux', 'dB.JSON', false], ['darwin', 'dB.JSON', false], ['linux', './Db.json', true], ['win32', 'dB.JSON', true]]) {
                let fd = mkDir()
                let a = null
                let b = null
                Object.defineProperty(process, 'platform', { ...desc, value: platform })
                try {
                    a = WOrm({ url: `${fd}/Db.json`, db: 'worm', cl: 't', useCache: true })
                    b = WOrm({ url: `${fd}/${name}`, db: 'worm', cl: 't' })
                }
                finally {
                    Object.defineProperty(process, 'platform', desc)
                }

                //以快取是否失效觀察兩者是否視為同一檔案
                assert.deepEqual(await a.select(), [])
                await b.insert({ id: 'k' })
                fs.writeFileSync(`${fd}/Db.json`, '{"worm:t":[{"id":"now"}]}')
                assert.deepEqual(ids(await a.select()), isSame ? ['now'] : [], `${platform} ${name}`)
            }
        })

        it('目錄連結之後接..者, 以該平台實際開啟之檔案判定是否為同一個: Windows為連結所在之資料夾, 其他平台為連結目標之上層', async function() {
            let fd = mkDir()
            let fd2 = mkDir()
            fs.mkdirSync(`${fd}/sub`)
            fs.symlinkSync(path.resolve(fd, 'sub'), `${fd2}/lk`, 'junction')
            for (let d of [fd, fd2]) {
                fs.writeFileSync(`${d}/Db.json`, '{"worm:t":[]}')
            }
            let a = WOrm({ url: `${fd}/Db.json`, db: 'worm', cl: 't', useCache: true })
            let a2 = WOrm({ url: `${fd2}/Db.json`, db: 'worm', cl: 't', useCache: true })
            assert.deepEqual(await a.select(), [])
            assert.deepEqual(await a2.select(), [])

            //b寫入後, 只有實際開啟同一檔案者之快取失效
            await WOrm({ url: `${fd2}/lk/../Db.json`, db: 'worm', cl: 't' }).insert({ id: 'k' })
            assert.deepEqual(ids(await a.select()), isWin ? [] : ['k'])
            assert.deepEqual(ids(await a2.select()), isWin ? ['k'] : [])
        })

        it('檔案連結與其目標為同一檔案, 連至他處者不是', async function() {
            let orig = fs.realpathSync.native
            for (let isSame of [true, false]) {
                let fd = mkDir()
                let fd2 = mkDir()
                let a = WOrm({ url: `${fd}/Db.json`, db: 'worm', cl: 't', useCache: true })
                fs.writeFileSync(`${fd}/Db.json`, '{"worm:t":[]}')
                assert.deepEqual(await a.select(), [])

                //檔案連結於Windows須有權限才能建立, 故以注入重現: fd2/ln.json解析為fd/Db.json
                let b = null
                fs.realpathSync.native = (p, ...args) => {
                    return isSame && String(p).endsWith('ln.json') ? orig(`${fd}/Db.json`, ...args) : orig(p, ...args)
                }
                try {
                    b = WOrm({ url: `${fd2}/ln.json`, db: 'worm', cl: 't' })
                }
                finally {
                    fs.realpathSync.native = orig
                }
                await b.insert({ id: 'k' })
                fs.writeFileSync(`${fd}/Db.json`, '{"worm:t":[{"id":"now"}]}')
                assert.deepEqual(ids(await a.select()), isSame ? ['now'] : [])
            }
        })

        it('取不到真實路徑者(循環之連結)以絕對路徑為鍵: 仍可建立實例而各操作拒絕; 連結修復後, 不同寫法之實例併發寫入不遺失', async function() {
            let fd = mkDir()
            fs.symlinkSync(path.resolve(fd, 'b'), `${fd}/a`, 'junction')
            fs.symlinkSync(path.resolve(fd, 'a'), `${fd}/b`, 'junction')
            let a = WOrm({ url: `${fd}/a/Db.json`, db: 'worm', cl: 't' })
            let b = WOrm({ url: path.resolve(fd, 'a', 'Db.json'), db: 'worm', cl: 't' })
            a.on('error', () => {})
            assert.match(await rej(a.select()), /ELOOP/)

            fs.unlinkSync(`${fd}/a`)
            fs.unlinkSync(`${fd}/b`)
            fs.mkdirSync(`${fd}/a`)
            await Promise.all([a.insert({ id: '1' }), b.insert({ id: '2' }), a.insert({ id: '3' }), b.insert({ id: '4' })])
            assert.deepEqual(ids(await a.select()), ['1', '2', '3', '4'])
        })

        it('不同檔案各自序列化與快取', async function() {
            let fd = mkDir()
            let a = WOrm({ url: `${fd}/a.json`, db: 'worm', cl: 't', useCache: true })
            let b = WOrm({ url: `${fd}/b.json`, db: 'worm', cl: 't' })
            assert.deepEqual(await a.select(), [])
            fs.writeFileSync(`${fd}/a.json`, '{"worm:t":[{"id":"now"}]}')
            await b.insert({ id: 'k' })
            assert.deepEqual(await a.select(), [])
        })
    })

    describe('快取', function() {
        let OPS = {
            'insert': (wo) => wo.insert({ id: 'n1' }),
            'insertBulk': (wo) => wo.insertBulk([{ id: 'n1' }]),
            'save(更新)': (wo) => wo.save({ id: 'k0', v: 2 }),
            'save(插入)': (wo) => wo.save({ id: 'n1' }),
            'del': (wo) => wo.del({ id: 'k0' }),
            'delAll': (wo) => wo.delAll({ id: 'k1' }),
        }
        for (let [name, op] of Object.entries(OPS)) {
            it(`${name}: 由未用快取、用快取與自己之實例寫入, 其後之select、selectByPk皆得現行內容`, async function() {
                for (let who of ['other', 'otherCached', 'self']) {
                    let url = `${mkDir()}/db.json`
                    let a = WOrm({ url, db: 'worm', cl: 't', useCache: true })
                    let b = who === 'self' ? a : WOrm({ url, db: 'worm', cl: 't', useCache: who === 'otherCached' })
                    let c = WOrm({ url, db: 'worm', cl: 't' })
                    await a.insert([{ id: 'k0', v: 1 }, { id: 'k1', v: 1 }])
                    await a.select()
                    await b.select()
                    await op(b)
                    let now = await c.select()
                    assert.deepEqual(await a.select(), now, who)
                    assert.deepEqual(await b.select(), now, who)
                    for (let id of ['k0', 'k1', 'n1']) {
                        assert.deepEqual(await a.selectByPk(id), await c.selectByPk(id), who)
                    }
                }
            })
        }

        it('對照: 沒有寫入者使用快取; 對同一檔案之其他資料表寫入者, 快取仍有效', async function() {
            let url = `${mkDir()}/db.json`
            let a = WOrm({ url, db: 'worm', cl: 't', useCache: true })
            let b = WOrm({ url, db: 'worm', cl: 't2' })
            await a.insert({ id: 'k0' })
            assert.deepEqual(await a.select(), [{ id: 'k0' }])
            await b.insert({ id: 'x' })
            let s = fs.readFileSync(url, 'utf8')
            fs.writeFileSync(url, s.replace('k0', 'k9'))
            assert.deepEqual(await a.select(), [{ id: 'k0' }])

            //自己寫入之後重讀
            await a.insert({ id: 'k1' })
            assert.deepEqual(ids(await a.select()), ['k1', 'k9'])
        })

        it('排隊中之讀取與他實例之寫入: 讀取後之快取不含寫入前之內容', async function() {
            let url = `${mkDir()}/db.json`
            let a = WOrm({ url, db: 'worm', cl: 't', useCache: true })
            let b = WOrm({ url, db: 'worm', cl: 't' })
            let rs = await Promise.all([a.select(), b.insert({ id: 'k0' }), a.select(), b.del({ id: 'k0' }), a.select()])
            assert.deepEqual([rs[0], rs[2], rs[4]], [[], [{ id: 'k0' }], []])
            assert.deepEqual(await a.select(), [])
        })
    })

    describe('資料庫檔案之內容', function() {
        let OPS = {
            select: (wo) => wo.select(),
            selectByPk: (wo) => wo.selectByPk('a'),
            insert: (wo) => wo.insert({ id: 'a' }),
            insertBulk: (wo) => wo.insertBulk({ id: 'a' }),
            save: (wo) => wo.save({ id: 'a' }),
            del: (wo) => wo.del({ id: 'a' }),
            delAll: (wo) => wo.delAll(),
        }
        let BADS = [
            ...['null', '0', '5', 'true', 'false', '""', '"secret"', '[]', '[{"id":"secret"}]'].map((s) => [s, 'invalid database file: root must be an object']),
            ...['null', '0', 'true', '""', '"secret"', '{}', '{"length":1}', '{"0":{"id":"secret"}}'].map((s) => [`{"worm:t":${s},"worm:t2":[]}`, 'invalid database file: table must be an array']),
        ]
        for (let [text, msg] of BADS) {
            it(`${text}: 各操作皆整批拒絕, error事件恰一次, 檔案不變; 修復後可用`, async function() {
                for (let useCache of [false, true]) {
                    let url = `${mkDir()}/db.json`

                    //先有正常之內容, 令記憶體內留有舊資料
                    let wo = WOrm({ url, db: 'worm', cl: 't', useCache })
                    await wo.insert({ id: 'old' })
                    fs.writeFileSync(url, text)
                    let evs = []
                    wo.on('error', (...args) => evs.push(args))
                    wo.on('change', (...args) => evs.push(args))
                    for (let [fn, op] of Object.entries(OPS)) {
                        evs.length = 0
                        assert.equal(await rej(op(wo)), msg, fn)
                        assert.deepEqual(evs.map((v) => [v[0], v[2]]), [[fn, msg]])
                        assert.equal(fs.readFileSync(url, 'utf8'), text, fn)
                    }
                    fs.writeFileSync(url, '{"worm:t":[{"id":"b"}]}')
                    await wo.insert({ id: 'c' })
                    assert.deepEqual(ids(await wo.select()), ['b', 'c'])
                }
            })
        }

        it('根為物件而沒有本資料表者照常; 他資料表之值不是陣列者不影響本資料表, 且原樣保留', async function() {
            let url = `${mkDir()}/db.json`
            fs.writeFileSync(url, '{"worm:t2":5}')
            let wo = WOrm({ url, db: 'worm', cl: 't' })
            assert.deepEqual(await wo.select(), [])
            await wo.insert({ id: 'a' })
            assert.deepEqual(JSON.parse(fs.readFileSync(url, 'utf8')), { 'worm:t2': 5, 'worm:t': [{ id: 'a' }] })
        })

        it('對照: 寫出之檔案為縮排2個空白之JSON, 與先前之版本相同', async function() {
            let url = `${mkDir()}/db.json`
            await WOrm({ url, db: 'worm', cl: 't' }).insert({ id: 'a', v: [1] })
            assert.equal(fs.readFileSync(url, 'utf8'), [
                '{',
                '  "worm:t": [',
                '    {',
                '      "id": "a",',
                '      "v": [',
                '        1',
                '      ]',
                '    }',
                '  ]',
                '}',
            ].join('\n'))
        })

        it('對照: 內容不是JSON者(空檔、截斷)為JSON剖析之錯誤, 各操作皆拒絕而檔案不變', async function() {
            for (let text of ['', '{"worm:t":[', 'x']) {
                let url = `${mkDir()}/db.json`
                fs.writeFileSync(url, text)
                let wo = WOrm({ url, db: 'worm', cl: 't' })
                for (let [fn, op] of Object.entries(OPS)) {
                    let err = await op(wo).then(() => null, (e) => e)
                    assert.ok(err instanceof SyntaxError, `${fn} ${JSON.stringify(text)}`)
                    assert.equal(fs.readFileSync(url, 'utf8'), text)
                }
            }
        })
    })

})
