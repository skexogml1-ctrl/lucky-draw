"use strict";
// 종료 화면: 결과표, 복사, CSV
function renderEnd() {
    $('#result-body').replaceChildren(...S.history.map(h => {
        const tr = el('tr', null, h.miss ? 'miss' : '');
        tr.append(el('td', h.no), el('td', h.name), el('td', h.result));
        return tr;
    }));
    fillList($('#end-prizes'), S.prizes.map(p => el('li', `${p.name} ${p.count}개`)));
    fillList($('#end-people'), S.people.map(p => el('li', p.name)));
    $('#copy-msg').textContent = '';
}
function tableRows() {
    return [['순번', '이름', '결과'], ...S.history.map(h => [h.no, h.name, h.result])];
}
async function copyTable() {
    const text = tableRows().map(r => r.join('\t')).join('\n');
    let ok = false;
    try {
        await navigator.clipboard.writeText(text);
        ok = true;
    }
    catch {
        // file://처럼 클립보드 API가 막힌 환경용
        const ta = el('textarea');
        ta.value = text;
        document.body.append(ta);
        ta.select();
        try {
            ok = document.execCommand('copy');
        }
        catch {
            ok = false;
        }
        ta.remove();
    }
    $('#copy-msg').textContent = ok ? '복사했습니다.' : '복사하지 못했습니다.';
}
function downloadCsv() {
    const csv = '﻿' + tableRows().map(r => r.map(csvCell).join(',')).join('\r\n');
    const a = el('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = '럭키드로우-결과.csv';
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function bindEnd() {
    $('#copy').onclick = () => { void copyTable(); };
    $('#csv').onclick = downloadCsv;
}
