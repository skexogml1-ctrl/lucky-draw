// 순수 로직: DOM을 쓰지 않는다. test/core.test.mjs가 dist/state.js만 불러와 검사한다.

type Phase = 'setup' | 'draw' | 'end';
type InputMode = 'names' | 'count';
type TurnOrder = 'seq' | 'random';
type MissRule = 'out' | 'again';

interface Prize { name: string; count: number; }
interface Slot { name: string; miss: boolean; }
interface Person { id: number; name: string; }
interface HistoryItem { no: number; name: string; result: string; miss: boolean; }

interface Draft {
  mode: InputMode;
  names: string;
  count: string;
  prizes: string;
  list: string[];
}

interface Settings {
  order: TurnOrder;
  miss: MissRule;
  sound: boolean;
}

interface AppState {
  v: 1;
  phase: Phase;
  draft: Draft;
  settings: Settings;
  people: Person[];
  prizes: Prize[];
  slots: Slot[];
  current: number | null;
  history: HistoryItem[];
  prev: AppState | null;
}

const MAX_PRIZES = 100;
const MAX_PEOPLE = 1000;

// crypto 기반 0..n-1 균등 정수 (나머지 편향 제거)
function randInt(n: number): number {
  const lim = 0x100000000 - (0x100000000 % n);
  const b = new Uint32Array(1);
  do { crypto.getRandomValues(b); } while (b[0] >= lim);
  return b[0] % n;
}

function shuffle<T>(arr: readonly T[]): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = randInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function parseNames(text: string): string[] {
  return text.split(/[\n,]/).map(s => s.trim()).filter(Boolean);
}

function countNames(n: number): string[] {
  return Array.from({ length: n }, (_, i) => `${i + 1}번`);
}

function findDups(names: readonly string[]): string[] {
  const seen = new Set<string>(), dups = new Set<string>();
  for (const x of names) { if (seen.has(x)) dups.add(x); seen.add(x); }
  return [...dups];
}

function resolveDups(names: readonly string[], how: 'suffix' | 'remove'): string[] {
  if (how === 'remove') return [...new Set(names)];
  const used = new Set(names), seen = new Set<string>();
  return names.map(x => {
    if (!seen.has(x)) { seen.add(x); return x; }
    let k = 2;
    while (used.has(`${x}(${k})`)) k++;
    const y = `${x}(${k})`;
    used.add(y);
    return y;
  });
}

// "커피 쿠폰 x3" → {name:"커피 쿠폰", count:3}. x 앞에 공백이 있어야 수량으로 본다("Xbox 360" 보호).
function parsePrizes(text: string): Prize[] {
  const m = new Map<string, number>();
  for (const line of text.split('\n')) {
    const s = line.trim();
    if (!s) continue;
    const r = s.match(/^(.+?)\s+[xX×]\s*(\d+)$/);
    const name = r ? r[1].trim() : s;
    const count = r ? parseInt(r[2], 10) : 1;
    if (count < 1) continue;
    m.set(name, (m.get(name) ?? 0) + count);
  }
  return [...m].map(([name, count]) => ({ name, count }));
}

function prizeTotal(prizes: readonly Prize[]): number {
  return prizes.reduce((a, p) => a + p.count, 0);
}

function buildSlots(prizes: readonly Prize[]): Slot[] {
  const slots: Slot[] = [{ name: '꽝', miss: true }];
  for (const p of prizes) for (let i = 0; i < p.count; i++) slots.push({ name: p.name, miss: false });
  return shuffle(slots);
}

// 원판을 시계 방향으로 rot도 돌렸을 때 위쪽 포인터가 가리키는 칸
function slotAt(rot: number, n: number): number {
  const seg = 360 / n;
  const a = ((-rot % 360) + 360) % 360;
  return Math.min(n - 1, Math.floor(a / seg));
}

// idx 칸의 frac(0~1) 지점이 포인터에 오도록, from에서 최소 turns바퀴 더 돈 각도
function targetRotation(from: number, idx: number, n: number, turns: number, frac: number): number {
  const seg = 360 / n;
  const base = from - (((from % 360) + 360) % 360);
  let r = base + 360 - (idx + frac) * seg;
  while (r < from + turns * 360) r += 360;
  return r;
}

function clone<T>(x: T): T {
  return JSON.parse(JSON.stringify(x));
}

function newState(): AppState {
  return {
    v: 1, phase: 'setup',
    draft: { mode: 'names', names: '', count: '', prizes: '', list: [] },
    settings: { order: 'seq', miss: 'out', sound: true },
    people: [], prizes: [], slots: [], current: null, history: [], prev: null,
  };
}

function isAppState(x: unknown): x is AppState {
  const s = x as AppState | null;
  return !!s && s.v === 1 && ['setup', 'draw', 'end'].includes(s.phase);
}

function startState(s: AppState, names: readonly string[]): AppState {
  const n = clone(s);
  n.people = names.map((name, id) => ({ id, name }));
  n.prizes = parsePrizes(s.draft.prizes);
  n.slots = buildSlots(n.prizes);
  n.history = []; n.prev = null; n.current = null; n.phase = 'draw';
  return advance(n);
}

// 회차 결과 반영. prev에 직전 상태를 넣어 되돌리기 1회를 지원한다.
function applyResult(s: AppState, slot: Slot): AppState {
  const prev = clone(s); prev.prev = null;
  const n = clone(s); n.prev = prev;
  const who = n.people.find(p => p.id === n.current);
  if (!who) throw new Error('이번 차례 참가자가 없습니다.');
  n.history.push({ no: n.history.length + 1, name: who.name, result: slot.miss ? '꽝' : slot.name, miss: slot.miss });
  let stays = false;
  if (slot.miss) stays = n.settings.miss === 'again';
  else {
    const prize = n.prizes.find(p => p.name === slot.name);
    if (!prize) throw new Error(`없는 경품입니다: ${slot.name}`);
    prize.count--;
    n.prizes = n.prizes.filter(p => p.count > 0);
  }
  if (!stays) { n.people = n.people.filter(p => p.id !== who.id); n.current = null; }
  n.slots = buildSlots(n.prizes);
  return n;
}

// 다음 차례를 정하거나 종료로 넘긴다.
function advance(s: AppState): AppState {
  const n = clone(s);
  if (prizeTotal(n.prizes) === 0 || n.people.length === 0) { n.phase = 'end'; n.current = null; return n; }
  if (n.current == null) {
    n.current = n.settings.order === 'random' ? n.people[randInt(n.people.length)].id : n.people[0].id;
  }
  return n;
}

function csvCell(v: string | number): string {
  let s = String(v);
  if (/^[=+\-@]/.test(s)) s = "'" + s; // 스프레드시트 수식 실행 방지
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
