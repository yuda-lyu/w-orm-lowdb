import assert from 'assert/strict'
import fs from 'fs'
import path from 'path'
import toAbsPath from '../src/toAbsPath.mjs'
import { runCode, rootOf } from './tools/storeOptCases.mjs'


//rulebook R-STOREOPT-01規則9: 資料庫檔案之位置於建構當下以當時之工作目錄定案, 其後切換工作目錄者, 該實例之各操作仍及於原處而不及於他處之同名檔案
//切換工作目錄只於子行程內為之
describe('unit-abspath', function() {
    let root = rootOf('abspath')
    let src = new URL('../src/WOrmLowdb.mjs', import.meta.url).href
    let nDir = 0

    before(function() {
        fs.rmSync(root, { recursive: true, force: true })
        fs.mkdirSync(root, { recursive: true })
    })
    after(function() {
        fs.rmSync(root, { recursive: true, force: true })
    })

    //mkDirs, 每案二個空夾, a為建構時之工作目錄, b為其後切換所至者
    let mkDirs = () => {
        nDir++
        return ['a', 'b'].map((v) => {
            let d = path.join(root, `c${nDir}`, v)
            fs.mkdirSync(d, { recursive: true })
            return d
        })
    }

    //rowsAt, seedAt, 讀取與寫入預設位置(./db.json)之資料表
    let rowsAt = (d) => JSON.parse(fs.readFileSync(path.join(d, 'db.json'), 'utf8'))['worm:test']
    let seedAt = (d, rows) => fs.writeFileSync(path.join(d, 'db.json'), JSON.stringify({ 'worm:test': rows }))

    //snap, 夾內各檔之內容
    let snap = (d) => fs.readdirSync(d).sort().map((f) => [f, fs.readFileSync(path.join(d, f), 'utf8')])

    for (let [nm, opt] of Object.entries({ '相對路徑': '{ url: \'./db.json\' }', '未給(預設)': '{}' })) {
        for (let seeded of [false, true]) {
            it(`${nm}: 建構後立即切換至${seeded ? '有同名檔案' : '空'}之夾, 檔案建在原處而他處不變`, function() {
                let [a, b] = mkDirs()
                if (seeded) {
                    seedAt(b, [{ id: 'other', v: 0 }])
                }
                let s0 = snap(b)
                assert.equal(s0.length, seeded ? 1 : 0)
                let r = runCode(src, a, `
                    let wo = WOrm(${opt})
                    process.chdir(${JSON.stringify(b)})
                    r = [await wo.insert({ id: 'k', v: 1 }), await wo.select()]`)
                assert.deepEqual(r, [{ n: 1, nInserted: 1, ok: 1 }, [{ id: 'k', v: 1 }]])
                assert.deepEqual(snap(b), s0)
                assert.deepEqual(rowsAt(a), [{ id: 'k', v: 1 }])
            })
        }
    }

    it('各操作皆及於原處: 切換後讀取、更新、刪除者為原處之資料', function() {
        let [a, b] = mkDirs()
        seedAt(a, [{ id: 'k1', v: 1 }, { id: 'k2', v: 2 }, { id: 'k3', v: 3 }])
        seedAt(b, [{ id: 'k1', v: 'other' }, { id: 'k2', v: 'other' }])
        let s0 = snap(b)
        let r = runCode(src, a, `
            let wo = WOrm({ url: './db.json' })
            process.chdir(${JSON.stringify(b)})
            r = [
                await wo.selectByPk('k1'),
                await wo.save({ id: 'k1', v: 9 }),
                await wo.del({ id: 'k2' }),
                await wo.delAll({ id: 'k3' }),
                await wo.insertBulk({ id: 'k4' }),
            ]`)
        assert.deepEqual(r, [
            { id: 'k1', v: 1 },
            [{ n: 1, nInserted: 0, nModified: 1, ok: 1 }],
            [{ n: 1, nDeleted: 1, ok: 1 }],
            { n: 1, nDeleted: 1, ok: 1 },
            { n: 1, nInserted: 1, ok: 1 },
        ])
        assert.deepEqual(snap(b), s0)
        assert.deepEqual(rowsAt(a), [{ id: 'k1', v: 9 }, { id: 'k4' }])
    })

    it('操作之間才切換者亦同: 前後兩次操作及於同一檔案', function() {
        let [a, b] = mkDirs()
        let r = runCode(src, a, `
            let wo = WOrm({ url: 'db.json' })
            r = [await wo.insert({ id: 'k1' })]
            process.chdir(${JSON.stringify(b)})
            r.push(await wo.insert({ id: 'k2' }), await wo.select())`)
        assert.deepEqual(r.at(-1), [{ id: 'k1' }, { id: 'k2' }])
        assert.deepEqual(snap(b), [])
        assert.deepEqual(rowsAt(a), [{ id: 'k1' }, { id: 'k2' }])
    })

    it('對照: 切換之後才建構者以切換後之工作目錄為準; 給絕對路徑者不受影響', function() {
        let [a, b] = mkDirs()
        let r = runCode(src, a, `
            let abs = WOrm({ url: ${JSON.stringify(path.join(a, 'db.json'))} })
            process.chdir(${JSON.stringify(b)})
            let rel = WOrm({ url: './db.json' })
            r = [await abs.insert({ id: 'inA' }), await rel.insert({ id: 'inB' })]`)
        assert.equal(r.length, 2)
        assert.deepEqual([rowsAt(a), rowsAt(b)], [[{ id: 'inA' }], [{ id: 'inB' }]])
    })

    it('寫檔失敗之錯誤: 路徑為建構當時所定之絕對路徑, 他處不變', function() {
        let [a, b] = mkDirs()
        fs.mkdirSync(path.join(b, 'no'))
        let r = runCode(src, a, `
            let wo = WOrm({ url: './no/db.json' })
            process.chdir(${JSON.stringify(b)})
            r = await wo.insert({ id: 'k' }).then(() => null, (err) => [err.code, err.path])`)
        assert.deepEqual(r, ['ENOENT', path.join(a, 'no', '.db.json.tmp')])
        assert.deepEqual([fs.readdirSync(a), fs.readdirSync(path.join(b, 'no'))], [[], []])
    })

    describe('toAbsPath', function() {

        it('Windows: 已為完整路徑者原樣, 其餘同path.resolve(消去.與..並補上磁碟代號)', function() {
            let w = path.win32
            for (let f of ['k/worm/test', './a/../b', '/a/b', '\\a', 'C:a', 'C:']) {
                assert.equal(toAbsPath(f, w), w.resolve(f), f)
                assert.equal(w.isAbsolute(toAbsPath(f, w)), true, f)
            }
            for (let f of ['C:\\a/b', 'c:/a/x/../b', 'C:\\', '\\\\srv\\share/a', '//srv/share/a', '\\\\?\\C:\\a']) {
                assert.equal(toAbsPath(f, w), f)
            }
        })

        it('其他平台: 相對路徑接於工作目錄之後, 絕對路徑原樣, 皆不消去..', function() {
            let p = path.posix
            let cwd = p.resolve()
            for (let [f, want] of [
                ['k/worm/test', `${cwd}/k/worm/test`],
                ['link/../db', `${cwd}/link/../db`],
                ['/a/link/../db', '/a/link/../db'],
                ['/a/b', '/a/b'],
            ]) {
                assert.equal(toAbsPath(f, p), want)
            }
        })

        it('取不到工作目錄者交回原字串而不拋錯; 絕對路徑不受影響', function() {
            for (let base of [path.win32, path.posix]) {
                let p = {
                    ...base,
                    resolve: () => {
                        throw new Error('no cwd')
                    },
                }
                for (let f of ['k', './a/../b', 'C:/a/../b', '//srv/share/a']) {
                    assert.equal(toAbsPath(f, p), f)
                }
            }
        })

        it('未指定平台者為本機之平台', function() {
            for (let f of ['k', './k', path.resolve('k')]) {
                assert.equal(path.isAbsolute(toAbsPath(f)), true, f)
                assert.equal(path.normalize(toAbsPath(f)), path.resolve('k'), f)
            }
        })
    })

})
