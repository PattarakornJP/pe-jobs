const assert = require('assert');
const fs = require('fs');
const path = require('path');
const M = require('./stock-model');
const data = JSON.parse(fs.readFileSync(path.join(__dirname, 'data/nonstock.json'), 'utf8'));

// หมวดตามชีต
assert.deepStrictEqual(data.categories.map(c => c.name), ['งานติดตั้งระบบน้ำร้อน-น้ำเย็น', 'ฉนวน', 'งานไฟฟ้า', 'อุปกรณ์เบ็ดเตล็ดและอื่นๆ', 'ท่อดักท์']);
assert.strictEqual(data.items.length, 343);  // ไฟล์ 23 พ.ย. รวมรายการซ้ำสามทาง PPR DN32
assert.ok(!data.items.some(i => i.id === 'hw-169'));
data.categories.forEach(c => assert.strictEqual(data.items.filter(i => i.cat === c.id).length, c.count));
const ids = new Set(data.items.map(i => i.id));
assert.strictEqual(ids.size, data.items.length, 'item ids unique');

// ยอดคงเหลือตรงกับไฟล์
const rows = M.balances(data.items, data.seedMoves.map(M.normalizeMove));
rows.forEach(r => {
  assert.strictEqual(r.used, r.item.fileUsed, 'used ' + r.item.id);
  assert.strictEqual(r.remain, r.item.fileRemain, 'remain ' + r.item.id);
});
const byId = Object.fromEntries(rows.map(r => [r.item.id, r]));
assert.strictEqual(byId['ins-008'].remain, 25);         // ฉนวน 1-3/8" รับ 37 เบิก 12
assert.strictEqual(byId['el-037'].remain, 0);           // คอนเน็คเตอร์ 3/4" เบิกหมด
assert.strictEqual(byId['misc-054'].used, 150);         // สกรู No.7 เบิก 10, 20, 21 พ.ย.
assert.strictEqual(byId['el-039'].remain, 7);
assert.strictEqual(byId['hw-174'].remain, 2);           // สามทาง PPR DN32 รับ 5 เบิก 3
assert.strictEqual(byId['hw-223'].remain, 7);           // ท่อ PPR DN32 เต็มเส้น เบิก 5

// เบิก คืน รับเพิ่ม ลบ แก้
let moves = data.seedMoves.map(M.normalizeMove);
moves = M.applyOps(moves, [{ op: 'upsert', row: { id: 'w1', itemId: 'hw-006', type: 'out', date: '21/11/2569', qty: '1' } }]);
assert.strictEqual(moves.find(m => m.id === 'w1').date, '2026-11-21');
let b = Object.fromEntries(M.balances(data.items, moves).map(r => [r.item.id, r]));
assert.strictEqual(b['hw-006'].remain, 0);
assert.strictEqual(b['hw-006'].status, 'zero');
moves = M.applyOps(moves, [{ op: 'upsert', row: { id: 'w2', itemId: 'hw-006', type: 'ret', date: '2026-11-22', qty: 1 } }, { op: 'upsert', row: { id: 'w3', itemId: 'hw-006', type: 'in', date: '2026-11-22', qty: 4 } }]);
b = Object.fromEntries(M.balances(data.items, moves).map(r => [r.item.id, r]));
assert.strictEqual(b['hw-006'].total, 5);
assert.strictEqual(b['hw-006'].remain, 5);
moves = M.applyOps(moves, [{ op: 'delete', id: 'w1' }, { op: 'upsert', row: { id: 'w3', itemId: 'hw-006', type: 'in', date: '2026-11-22', qty: 2 } }]);
b = Object.fromEntries(M.balances(data.items, moves).map(r => [r.item.id, r]));
assert.strictEqual(b['hw-006'].remain, 4);
// รายการใหม่
moves = M.applyOps(moves, [{ op: 'upsert', row: { id: 'n1', itemId: 'new-1', type: 'item', cat: 'el', name: 'สายไฟ VCT 2x2.5', unit: 'ม้วน', qty: 3, date: '2026-11-21' } }]);
const all = M.balances(data.items, moves);
assert.strictEqual(all.length, 344);
assert.strictEqual(all.find(r => r.item.id === 'new-1').remain, 3);
assert.strictEqual(M.thaiDate('2026-11-21'), '21/11/2569');
assert.strictEqual(M.status(1, 10), 'low');
assert.strictEqual(M.status(-1, 10), 'over');
console.log('stock-model ok');

// ---- แอดมิน: แก้/เพิ่ม/ลบรายการ และหมวด ----
let st = M.applyAll({ moves: data.seedMoves, items: [], cats: [] }, [
  { kind: 'cat', op: 'upsert', row: { id: 'c-pipe', name: 'ท่อเหล็ก' } },
  { kind: 'cat', op: 'upsert', row: { id: 'ins', name: 'ฉนวนยาง' } },
  { kind: 'item', op: 'upsert', row: { id: 'u-1', cat: 'c-pipe', name: 'ท่อเหล็กดำ 1"', unit: 'เส้น', qtyIn: 10, img: 'sheet:i1' } },
  { kind: 'item', op: 'upsert', row: Object.assign({}, data.items.find(i => i.id === 'hw-006'), { name: 'Thermowell แก้ชื่อ', qtyIn: 3 }) },
  { kind: 'item', op: 'upsert', row: Object.assign({}, data.items.find(i => i.id === 'hw-007'), { deleted: 1 }) },
  { op: 'upsert', row: { id: 'w9', itemId: 'u-1', type: 'out', date: '2026-11-21', qty: 4 } },
  { kind: 'img', op: 'upsert', row: { id: 'i1', data: 'data:image/jpeg;base64,AAAA' } }
]);
let mm = M.mergeMaster(data, st.items, st.cats);
assert.strictEqual(mm.categories.length, 6);
assert.strictEqual(mm.categories.find(c => c.id === 'ins').name, 'ฉนวนยาง');
assert.strictEqual(mm.items.length, 343);                 // +1 ใหม่ −1 ลบ
assert.ok(!mm.items.find(i => i.id === 'hw-007'));
let bb = Object.fromEntries(M.balances(mm.items, st.moves).map(r => [r.item.id, r]));
assert.strictEqual(bb['u-1'].remain, 6);
assert.strictEqual(bb['hw-006'].item.name, 'Thermowell แก้ชื่อ');
assert.strictEqual(bb['hw-006'].remain, 3);
assert.strictEqual(bb['u-1'].item.img, 'sheet:i1');
assert.strictEqual(bb['u-1'].item.price, null);
assert.strictEqual(bb['hw-006'].item.price, null);
// ลบหมวด: รายการที่ค้างย้ายไปหมวดแรก
st = M.applyAll(st, [{ kind: 'cat', op: 'upsert', row: { id: 'c-pipe', name: 'ท่อเหล็ก', deleted: 1 } }]);
mm = M.mergeMaster(data, st.items, st.cats);
assert.strictEqual(mm.categories.length, 5);
assert.strictEqual(mm.items.find(i => i.id === 'u-1').cat, 'hw');
console.log('stock-model admin ok');

// ---- ราคาต่อหน่วย: ไม่บังคับ ไม่ไปยุ่งยอดเบิกจากไฟล์หรือที่กรอกบนเว็บ ----
assert.strictEqual(M.priceOf(''), null);
assert.strictEqual(M.priceOf(null), null);
assert.strictEqual(M.priceOf('abc'), null);
assert.strictEqual(M.priceOf(-5), null);
assert.strictEqual(M.priceOf('1,250.50'), 1250.5);
assert.strictEqual(M.priceOf(0), 0);
assert.strictEqual(M.lineValue(1250.5, 2), 2501);
assert.strictEqual(M.lineValue(null, 4), null);
assert.strictEqual(M.lineValue(10, -1), null);
assert.strictEqual(M.normalizeItem({ id: 'hw-006', name: 'x' }).price, null);
assert.strictEqual(M.normalizeItem({ id: 'u-9', name: 'วาล์ว', price: '80' }).price, 80);

const webOut = M.normalizeMove({ id: 'web-keep', itemId: 'hw-006', type: 'out', date: '2026-11-24', qty: 1, src: 'web' });
let pricedMoves = M.applyOps(data.seedMoves.map(M.normalizeMove), [{ op: 'upsert', row: webOut }]);
const remainBefore = M.balances(data.items, pricedMoves).find(r => r.item.id === 'hw-006');
let priced = M.applyAll({ moves: pricedMoves, items: [], cats: [] }, [
  { kind: 'item', op: 'upsert', row: Object.assign({}, data.items.find(i => i.id === 'hw-006'), { price: '1,250' }) }
]);
let pricedMaster = M.mergeMaster(data, priced.items, priced.cats);
const remainAfter = M.balances(pricedMaster.items, priced.moves).find(r => r.item.id === 'hw-006');
assert.strictEqual(remainAfter.item.price, 1250);
assert.strictEqual(remainAfter.item.qtyIn, remainBefore.item.qtyIn);
assert.strictEqual(remainAfter.remain, remainBefore.remain);
assert.ok(priced.moves.some(m => m.id === 'web-keep' && m.src === 'web' && m.type === 'out' && m.qty === 1));
assert.strictEqual(pricedMaster.items.filter(i => i.price != null).length, 1);
assert.strictEqual(M.lineValue(remainAfter.item.price, remainAfter.remain), M.lineValue(1250, remainBefore.remain));

// สคริปต์เก่ายังไม่ส่งคีย์ price: แสดงราคาที่จำไว้ และไม่สั่งให้ส่งซ้ำ
const legacy = M.applyServerItems(
  [{ id: 'hw-006', name: 'Thermowell', qtyIn: 1, deleted: 0 }],
  { 'hw-006': 99 },
  {}
);
assert.strictEqual(legacy.column, false);
assert.strictEqual(legacy.items[0].price, 99);
assert.strictEqual(legacy.items[0].name, 'Thermowell');
assert.strictEqual(legacy.items[0].qtyIn, 1);
assert.deepStrictEqual(legacy.unsynced, []);
assert.strictEqual(legacy.localPrices['hw-006'], 99);

// สคริปต์ใหม่ส่ง price ว่าง: ราคาที่เคยใส่บนเครื่องให้ส่งขึ้นชีต ส่วนรายการที่ชีตมีราคาแล้วใช้ค่าบนชีต
const live = M.applyServerItems(
  [{ id: 'hw-006', name: 'Thermowell', qtyIn: 1, price: '' }, { id: 'hw-008', name: 'Cap', qtyIn: 8, price: 40 }],
  { 'hw-006': 99, 'hw-008': 15 },
  { itemFields: ['id', 'price'] }
);
assert.strictEqual(live.column, true);
assert.strictEqual(live.items[0].price, 99);
assert.strictEqual(live.unsynced.length, 1);
assert.strictEqual(live.unsynced[0].kind, 'item');
assert.strictEqual(live.unsynced[0].row.id, 'hw-006');
assert.strictEqual(live.unsynced[0].row.price, 99);
assert.strictEqual(live.unsynced[0].row.qtyIn, 1);
assert.strictEqual(live.items[1].price, 40);
assert.strictEqual(live.localPrices['hw-008'], undefined);
assert.strictEqual(M.balances(data.items, pricedMoves).find(r => r.item.id === 'hw-006').remain, remainBefore.remain);

const gs = fs.readFileSync(path.join(__dirname, 'apps-script/Nonstock.gs'), 'utf8');
const moveHeaders = gs.match(/var NONSTOCK_HEADERS = \[([^\]]+)\]/);
const itemHeaders = gs.match(/var NONSTOCK_ITEM_HEADERS = \[([^\]]+)\]/);
assert.ok(moveHeaders && itemHeaders);
assert.ok(moveHeaders[1].indexOf('price') < 0, 'issue rows stay without a price column');
assert.ok(itemHeaders[1].indexOf("'price'") >= 0);
assert.ok(gs.indexOf('price: nonstockPrice_(r.price)') >= 0);
assert.ok(gs.indexOf('itemFields: NONSTOCK_ITEM_HEADERS') >= 0);
assert.ok(gs.indexOf('writeNonstockRows_(rows)') >= 0);
assert.ok(gs.indexOf("kind === 'item'") >= 0);
console.log('stock-model price ok');
