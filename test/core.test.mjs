// 컴파일된 dist/state.js(일반 스크립트)를 vm에서 실행해 검사한다.
// 실행: npm test (tsc로 컴파일한 뒤 테스트)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const src = readFileSync(new URL('../dist/state.js', import.meta.url), 'utf8');
const ctx = vm.createContext({ crypto: globalThis.crypto });
vm.runInContext(src + '\n;globalThis.__core = { randInt, shuffle, parseNames, countNames, findDups, resolveDups, parsePrizes, prizeTotal, buildSlots, slotAt, targetRotation, newState, startState, applyResult, advance, csvCell };', ctx);
const C = ctx.__core;
// vm 안에서 만든 객체는 프로토타입이 달라 그대로 비교하면 실패한다.
const eq = (a, b) => assert.deepEqual(JSON.parse(JSON.stringify(a)), b);

function setup(names, prizes, settings = {}) {
  const s = C.newState();
  s.draft.prizes = prizes;
  Object.assign(s.settings, settings);
  return C.startState(s, names);
}

test('멈춘 칸과 결과가 1,000회 모두 일치한다', () => {
  let rot = 0;
  for (let i = 0; i < 1000; i++) {
    const n = 2 + C.randInt(100);
    const idx = C.randInt(n);
    const frac = 0.15 + 0.7 * C.randInt(1000) / 1000;
    const to = C.targetRotation(rot, idx, n, 5 + C.randInt(3), frac);
    assert.ok(to >= rot + 5 * 360, '최소 5바퀴');
    assert.equal(C.slotAt(to, n), idx);
    rot = ((to % 360) + 360) % 360;
  }
});

test('이름 5명, 경품 3개 → 4칸', () => {
  const s = setup(['가', '나', '다', '라', '마'], 'A\nB\nC');
  assert.equal(s.slots.length, 4);
  assert.equal(s.slots.filter(x => x.miss).length, 1);
  assert.equal(s.phase, 'draw');
});

test('커피 쿠폰 x3 → 3칸, 하나 나갈 때마다 1칸 줄어듦', () => {
  eq(C.parsePrizes('커피 쿠폰 x3\nXbox 360\n\n  상품권  \n커피 쿠폰 X2'),
    [{ name: '커피 쿠폰', count: 5 }, { name: 'Xbox 360', count: 1 }, { name: '상품권', count: 1 }]);
  let s = setup(['a', 'b', 'c', 'd'], '커피 쿠폰 x3');
  assert.equal(s.slots.length, 4);
  for (let left = 2; left >= 0; left--) {
    s = C.advance(C.applyResult(s, { name: '커피 쿠폰', miss: false }));
    assert.equal(s.slots.filter(x => !x.miss).length, left);
  }
  assert.equal(s.phase, 'end');
});

test('숫자 7 → 1번~7번', () => {
  eq(C.countNames(7), ['1번', '2번', '3번', '4번', '5번', '6번', '7번']);
});

test('이름 파싱과 중복 처리', () => {
  eq(C.parseNames(' 김철수, 이영희\n\n박민수 \n,'), ['김철수', '이영희', '박민수']);
  eq(C.findDups(['a', 'b', 'a']), ['a']);
  eq(C.resolveDups(['a', 'a', 'a(2)', 'a'], 'suffix'), ['a', 'a(3)', 'a(2)', 'a(4)']);
  eq(C.resolveDups(['a', 'b', 'a'], 'remove'), ['a', 'b']);
});

test('당첨자는 다시 나오지 않고, 꽝은 항상 1칸', () => {
  for (const order of ['seq', 'random']) {
    for (const miss of ['out', 'again']) {
      let s = setup(Array.from({ length: 30 }, (_, i) => `p${i}`), 'A x5\nB x5\nC', { order, miss });
      const winners = new Set();
      let guard = 0;
      while (s.phase === 'draw' && guard++ < 10000) {
        assert.ok(!winners.has(s.current), '당첨자에게 차례가 다시 옴');
        assert.equal(s.slots.filter(x => x.miss).length, 1);
        assert.equal(s.slots.length, C.prizeTotal(s.prizes) + 1);
        const slot = s.slots[C.randInt(s.slots.length)];
        const who = s.current;
        s = C.applyResult(s, slot);
        if (!slot.miss) winners.add(who);
        s = C.advance(s);
      }
      assert.equal(s.phase, 'end');
      assert.equal(s.history.filter(h => !h.miss).length, winners.size);
    }
  }
});

test('꽝: 기회 소진이면 빠지고, 다시 돌리기면 같은 사람이 남는다', () => {
  let s = setup(['a', 'b'], 'A', { miss: 'out' });
  s = C.advance(C.applyResult(s, { name: '꽝', miss: true }));
  eq(s.people.map(p => p.name), ['b']);
  assert.equal(C.prizeTotal(s.prizes), 1);
  assert.equal(s.history[0].result, '꽝');

  s = setup(['a', 'b'], 'A', { miss: 'again' });
  s = C.advance(C.applyResult(s, { name: '꽝', miss: true }));
  assert.equal(s.people.length, 2);
  assert.equal(s.current, 0);
});

test('참가자가 모두 빠지면 종료', () => {
  let s = setup(['a'], 'A x3');
  s = C.advance(C.applyResult(s, { name: 'A', miss: false }));
  assert.equal(s.phase, 'end');
  eq(s.prizes, [{ name: 'A', count: 2 }]);
});

test('되돌리기는 직전 회차를 정확히 복구한다', () => {
  const s0 = setup(['a', 'b', 'c'], 'A x2\nB');
  const s1 = C.advance(C.applyResult(s0, { name: 'A', miss: false }));
  const back = s1.prev;
  assert.equal(JSON.stringify(back), JSON.stringify(s0));
  assert.equal(back.prev, null);
});

test('CSV 셀 이스케이프', () => {
  assert.equal(C.csvCell('a,b'), '"a,b"');
  assert.equal(C.csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(C.csvCell('=1+1'), "'=1+1");
  assert.equal(C.csvCell(3), '3');
});
