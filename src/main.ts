// 앱 상태, 저장, 화면 전환, 시작점. index.html에서 가장 마지막에 불러온다.

const STORAGE_KEY = 'luckydraw.v1';

let S: AppState;
let spinning = false;
let rot = 0;
let storageOK = true;

function $<T extends Element = HTMLElement>(sel: string): T {
  const e = document.querySelector<T>(sel);
  if (!e) throw new Error(`요소가 없습니다: ${sel}`);
  return e;
}

function $$<T extends Element = HTMLElement>(sel: string): NodeListOf<T> {
  return document.querySelectorAll<T>(sel);
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string | number | null, cls?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (text != null) e.textContent = String(text);
  if (cls) e.className = cls;
  return e;
}

function fillList(ul: HTMLElement, items: HTMLElement[], empty = '없음'): void {
  ul.replaceChildren(...(items.length ? items : [el('li', empty, 'small')]));
}

function loadState(): AppState {
  try {
    localStorage.setItem(STORAGE_KEY + '.t', '1');
    localStorage.removeItem(STORAGE_KEY + '.t');
  } catch { storageOK = false; return newState(); }
  try {
    const s: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
    if (isAppState(s)) return s;
  } catch { /* 깨진 저장값은 버리고 새로 시작 */ }
  return newState();
}

function save(): void {
  if (!storageOK) return;
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(S)); }
  catch { storageOK = false; $('#storage-warn').hidden = false; }
}

function render(): void {
  $('#storage-warn').hidden = storageOK;
  for (const id of ['setup', 'draw', 'end'] as const) $('#' + id).hidden = S.phase !== id;
  for (const c of $$<HTMLInputElement>('.sound')) c.checked = S.settings.sound;
  if (S.phase === 'setup') renderSetup();
  if (S.phase === 'draw') renderDraw();
  if (S.phase === 'end') renderEnd();
  setLocked(spinning);
}

function setLocked(on: boolean): void {
  $<HTMLButtonElement>('#spin').disabled = on;
  for (const b of $$<HTMLButtonElement>('.undo')) b.disabled = on || !S.prev;
  for (const b of $$<HTMLButtonElement>('.reset')) b.disabled = on;
}

function bindCommon(): void {
  for (const b of $$('.undo')) b.onclick = () => {
    if (spinning || !S.prev) return;
    S = S.prev;
    save(); render();
  };
  for (const b of $$('.reset')) b.onclick = () => {
    if (spinning || !confirm('모든 기록을 지우고 처음부터 할까요?')) return;
    S = newState();
    rot = 0;
    save(); render();
  };
  for (const c of $$<HTMLInputElement>('.sound')) c.onchange = () => { S.settings.sound = c.checked; save(); render(); };
}

S = loadState();
// 결과 창이 떠 있는 동안 새로고침된 경우 다음 차례로 넘긴다. 회전 중 새로고침은 저장 전이라 회전 전 상태 그대로다.
if (S.phase === 'draw') S = advance(S);
bindSetup();
bindDraw();
bindEnd();
bindCommon();
render();
