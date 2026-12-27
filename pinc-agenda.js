(() => {
  'use strict';
  const groups = [['efetivos', '1'], ['efetivos', '2'], ['aprendizes', 'matutino'], ['aprendizes', 'vespertino'], ['estagiarios', 'matutino'], ['estagiarios', 'vespertino'], ['estagiarios', 'unico']];
  function transform(value, encode) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const agenda = structuredClone(value);
    for (const [audience, period] of [...groups,...Object.keys(agenda.efetivos||{}).filter(k=>/^[A-Z]+[12]$/.test(k)).map(k=>['efetivos',k])]) {
      const rows = agenda[audience]?.[period];
      if (!Array.isArray(rows)) continue;
      // Numeric fields also keep already-open clients readable during the update.
      agenda[audience][period] = rows.map(row => encode
        ? (Array.isArray(row) ? Object.assign({ _pincStage: Array.from(row, cell => cell === undefined ? null : cell) }, Object.fromEntries(Array.from(row, (cell, index) => [String(index), cell === undefined ? null : cell]))) : row)
        : (Array.isArray(row?._pincStage) ? row._pincStage.map((cell, index) => Object.hasOwn(row, String(index)) ? row[String(index)] : cell) : row));
    }
    return agenda;
  }
  function version(record) {
    const value = Number(record?.agenda?._syncAt || record?.updatedAtMillis || 0);
    return Number.isFinite(value) ? value : 0;
  }
  function latest(rows, location, core = null) {
    const candidates = (rows || []).filter(row => row.location === location && row.agenda &&
      ((row.type === 'agendaFeed' && row.status === 'published') || row.type === 'agendaSnapshot'));
    const locKey = String(location || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    if (core?.agenda && (!core.agenda._anpRoomsV1 || core.agenda.efetivos) && (core.location === location || (!core.location && locKey === 'anapolis'))) candidates.push(core);
    const best=candidates.sort((a, b) => version(b) - version(a))[0] || null;
    const rooms=[core?.agenda?._anpRoomsV1,best?.agenda?.rooms,...(rows||[]).filter(x=>x.type==='pincAnpRoomsV2').map(x=>x.directory)].filter(x=>x?.revision).sort((a,b)=>b.revision-a.revision)[0];
    return best&&rooms&&locKey==='anapolis'?{...best,agenda:{...best.agenda,rooms}}:best;
  }
  function roomIds(r){
    if(!r?.enabled)return [];
    return (Array.isArray(r.active)?r.active:['A','B']).filter(k=>/^[A-Z]+$/.test(k)&&typeof r[k]==='string'&&r[k]);
  }
  window.PINC_AGENDA = { roomIds, encode: value => transform(value, true), decode: value => transform(value, false), version, latest };
})();
