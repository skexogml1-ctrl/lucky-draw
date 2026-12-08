"use strict";
// 설정 화면: 참가자·경품 입력, 진행 방식, 시작
function renderSetup() {
    const d = S.draft;
    $(`input[name=pmode][value=${d.mode}]`).checked = true;
    $(`input[name=order][value=${S.settings.order}]`).checked = true;
    $(`input[name=miss][value=${S.settings.miss}]`).checked = true;
    $('#names-in').value = d.names;
    $('#count-in').value = d.count;
    $('#prizes-in').value = d.prizes;
    renderPlist();
    updateSetupStatus();
}
function renderPlist() {
    $('#plist').replaceChildren(...S.draft.list.map((name, i) => {
        const li = el('li');
        li.dataset.i = String(i);
        const inp = el('input');
        inp.type = 'text';
        inp.value = name;
        inp.setAttribute('aria-label', `${i + 1}번째 참가자 이름`);
        const del = el('button', '삭제');
        del.type = 'button';
        li.append(el('span', i + 1, 'no'), inp, del);
        return li;
    }));
}
function updateSetupStatus() {
    const d = S.draft;
    $('#pm-names').hidden = d.mode !== 'names';
    $('#pm-count').hidden = d.mode !== 'count';
    const names = d.list.map(s => s.trim());
    const dups = new Set(findDups(names.filter(Boolean)));
    for (const li of $('#plist').children) {
        li.classList.toggle('dup', dups.has(names[Number(li.dataset.i)]));
    }
    $('#list-count').textContent = d.list.length ? `명단 ${d.list.length}명` : '';
    const total = prizeTotal(parsePrizes(d.prizes));
    $('#prize-sum').textContent = total ? `원판 ${total + 1}칸 (경품 ${total} + 꽝 1)` : '';
    let why = '';
    if (!names.length)
        why = '참가자를 1명 이상 넣고 명단 만들기를 누르세요.';
    else if (names.some(n => !n))
        why = '명단에 빈 이름이 있습니다.';
    else if (dups.size)
        why = `같은 이름이 있습니다: ${[...dups].join(', ')}`;
    else if (names.length > MAX_PEOPLE)
        why = `참가자는 ${MAX_PEOPLE}명까지 넣을 수 있습니다.`;
    else if (!total)
        why = '경품을 1개 이상 넣으세요.';
    else if (total > MAX_PRIZES)
        why = `경품은 ${MAX_PRIZES}개까지 넣을 수 있습니다.`;
    $('#start').disabled = !!why;
    if (!why && names.length < total)
        why = `경품이 ${total - names.length}개 남을 수 있습니다.`;
    $('#start-why').textContent = why;
}
function buildList() {
    const d = S.draft;
    let names;
    if (d.mode === 'count') {
        const n = parseInt(d.count, 10);
        if (!(n >= 1)) {
            $('#start-why').textContent = '인원 수를 1 이상으로 넣으세요.';
            return;
        }
        if (n > MAX_PEOPLE) {
            $('#start-why').textContent = `참가자는 ${MAX_PEOPLE}명까지 넣을 수 있습니다.`;
            return;
        }
        names = countNames(n);
    }
    else {
        names = parseNames(d.names);
    }
    const dups = findDups(names);
    if (!dups.length)
        return setList(names);
    const dlg = $('#dup-dlg');
    $('#dup-text').textContent = `같은 이름이 있습니다: ${dups.join(', ')}`;
    dlg.returnValue = 'cancel';
    dlg.onclose = () => {
        if (dlg.returnValue === 'suffix' || dlg.returnValue === 'remove')
            setList(resolveDups(names, dlg.returnValue));
    };
    dlg.showModal();
}
function setList(names) {
    S.draft.list = names;
    save();
    renderPlist();
    updateSetupStatus();
}
function bindSetup() {
    for (const r of $$('input[name=pmode]'))
        r.onchange = () => { S.draft.mode = r.value; save(); updateSetupStatus(); };
    for (const r of $$('input[name=order]'))
        r.onchange = () => { S.settings.order = r.value; save(); };
    for (const r of $$('input[name=miss]'))
        r.onchange = () => { S.settings.miss = r.value; save(); };
    $('#names-in').oninput = e => { S.draft.names = e.target.value; save(); };
    $('#count-in').oninput = e => { S.draft.count = e.target.value; save(); };
    $('#prizes-in').oninput = e => { S.draft.prizes = e.target.value; save(); updateSetupStatus(); };
    $('#build').onclick = buildList;
    $('#plist').oninput = e => {
        const t = e.target;
        S.draft.list[Number(t.closest('li').dataset.i)] = t.value;
        save();
        updateSetupStatus();
    };
    $('#plist').onclick = e => {
        const t = e.target;
        if (t.tagName !== 'BUTTON')
            return;
        S.draft.list.splice(Number(t.closest('li').dataset.i), 1);
        setList(S.draft.list);
    };
    $('#start').onclick = () => {
        updateSetupStatus();
        if ($('#start').disabled)
            return;
        S = startState(S, S.draft.list.map(s => s.trim()));
        rot = 0;
        save();
        render();
        $('#spin').focus();
    };
}
