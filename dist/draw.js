"use strict";
// 추첨 화면: 원판 그리기, 회전, 결과 창, 소리
const SVGNS = 'http://www.w3.org/2000/svg';
const WHEEL_R = 96;
const TONES = [
    { fill: '#1f4d5a', text: '#ffffff' },
    { fill: '#e2d6bd', text: '#1c1b19' },
    { fill: '#b3311d', text: '#ffffff' },
];
const MISS_TONE = { fill: '#c4c0b8', text: '#1c1b19' };
let audio = null;
function svgEl(tag, attrs = {}) {
    const e = document.createElementNS(SVGNS, tag);
    for (const [k, v] of Object.entries(attrs))
        e.setAttribute(k, String(v));
    return e;
}
function polar(deg, r) {
    const a = deg * Math.PI / 180;
    return [r * Math.sin(a), -r * Math.cos(a)];
}
// 칸 길이에 맞춰 자른다. 한글은 1em, 그 외는 0.6em으로 어림한다.
function fitText(s, maxEm) {
    let w = 0, out = '';
    for (const ch of s) {
        w += /[ㄱ-힣一-鿿]/.test(ch) ? 1 : 0.6;
        if (w > maxEm)
            return out.replace(/\s+$/, '') + '…';
        out += ch;
    }
    return out;
}
function renderWheel() {
    const n = S.slots.length, seg = 360 / n;
    const fs = Math.max(3.2, Math.min(9, (2 * Math.PI * 62 / n) * 0.5));
    const maxEm = (90 - 24) / fs;
    let k = 0;
    const nodes = S.slots.map((slot, i) => {
        let tone = MISS_TONE;
        if (!slot.miss) {
            let t = k++ % 3;
            // 마지막 칸이 첫 칸과 같은 색으로 맞붙지 않게
            if (i === n - 1 && !S.slots[0].miss && t === 0 && k > 1)
                t = 1;
            tone = TONES[t];
        }
        const [x1, y1] = polar(i * seg, WHEEL_R), [x2, y2] = polar((i + 1) * seg, WHEEL_R);
        const title = svgEl('title');
        title.textContent = slot.name;
        const path = svgEl('path', {
            d: `M0 0L${x1} ${y1}A${WHEEL_R} ${WHEEL_R} 0 ${seg > 180 ? 1 : 0} 1 ${x2} ${y2}Z`,
            fill: tone.fill, stroke: '#f3efe6', 'stroke-width': n > 40 ? '.3' : '.6',
        });
        const text = svgEl('text', {
            transform: `rotate(${(i + 0.5) * seg - 90})`, x: 90, y: 0,
            'text-anchor': 'end', 'dominant-baseline': 'central', 'font-size': fs.toFixed(2), fill: tone.text,
        });
        text.textContent = fitText(slot.name, maxEm);
        const g = svgEl('g');
        g.append(title, path, text);
        return g;
    });
    // svg 자체가 아니라 안쪽 그룹을 돌린다. svg를 돌리면 회전한 사각형 때문에 가로 스크롤이 생긴다.
    const spinner = svgEl('g', { id: 'spinner' });
    spinner.append(...nodes);
    const svg = $('#wheel');
    svg.replaceChildren(spinner, svgEl('circle', { r: WHEEL_R, fill: 'none', stroke: '#1c1b19', 'stroke-width': 1.5 }), svgEl('circle', { r: 7, fill: '#f3efe6', stroke: '#1c1b19', 'stroke-width': 1.5 }));
    svg.setAttribute('aria-label', `경품 원판 ${n}칸`);
    setRot(rot);
}
function setRot(deg) {
    $('#spinner').setAttribute('transform', `rotate(${deg})`);
}
function currentName() {
    return S.people.find(p => p.id === S.current)?.name ?? '';
}
function renderDraw() {
    $('#turn-name').textContent = currentName();
    $('#st-prizes').textContent = String(prizeTotal(S.prizes));
    $('#st-people').textContent = String(S.people.length);
    fillList($('#prize-left'), S.prizes.map(p => {
        const li = el('li');
        li.append(el('span', p.name), el('span', p.count));
        return li;
    }));
    fillList($('#log'), S.history.slice().reverse().map(h => {
        const li = el('li', null, h.miss ? 'miss' : '');
        li.append(el('span', h.no, 'n'), `${h.name} — ${h.result}`);
        return li;
    }), '아직 없음');
    renderWheel();
}
function spin() {
    if (spinning || S.phase !== 'draw' || document.querySelector('dialog[open]'))
        return;
    const n = S.slots.length;
    // 결과는 회전 시작 순간에 정하고, 애니메이션은 그 칸에 멈추도록 계산한다.
    const idx = randInt(n);
    const from = rot;
    const to = targetRotation(from, idx, n, 5 + randInt(3), 0.15 + 0.7 * randInt(1000) / 1000);
    const dur = 3000 + randInt(2001);
    spinning = true;
    setLocked(true);
    const t0 = performance.now();
    const frame = (t) => {
        const p = Math.min(1, (t - t0) / dur);
        rot = from + (to - from) * (1 - Math.pow(1 - p, 4));
        setRot(rot);
        if (p < 1)
            requestAnimationFrame(frame);
        else
            finish(to, n);
    };
    requestAnimationFrame(frame);
}
function finish(to, n) {
    rot = to;
    // 결과는 실제로 멈춘 각도에서 읽는다(시작 때 뽑은 idx와 같도록 targetRotation이 보장).
    const slot = S.slots[slotAt(rot, n)];
    const who = currentName();
    S = applyResult(S, slot);
    save();
    rot = ((rot % 360) + 360) % 360;
    spinning = false;
    beep(slot.miss);
    const res = $('#res-text');
    res.classList.toggle('miss', slot.miss);
    $('#res-text .who').textContent = who;
    $('#res-text .prize').textContent = slot.miss ? '꽝' : slot.name;
    $('#res-note').hidden = !(slot.miss && S.current != null);
    $('#result-dlg').showModal();
}
function beep(miss) {
    if (!S.settings.sound)
        return;
    try {
        audio ?? (audio = new AudioContext());
        const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime;
        o.type = 'triangle';
        o.frequency.value = miss ? 262 : 784;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + (miss ? 0.25 : 0.6));
        o.connect(g).connect(audio.destination);
        o.start(t);
        o.stop(t + 0.65);
    }
    catch { /* 소리를 못 내도 진행에는 문제없다 */ }
}
function bindDraw() {
    $('#spin').onclick = spin;
    $('#result-dlg').addEventListener('close', () => {
        S = advance(S);
        save();
        render();
        if (S.phase === 'draw')
            $('#spin').focus();
    });
    document.addEventListener('keydown', e => {
        if (e.key !== ' ' || e.repeat || S.phase !== 'draw')
            return;
        if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName))
            return;
        e.preventDefault();
        spin();
    });
}
