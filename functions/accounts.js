'use strict'
  const normalize = value => String(value || '').trim().toLowerCase();
  const PROFILES = Object.freeze({
    master: { level: 5, name: 'Master' },
    hub: { level: 4, name: 'Hub' },
    flow: { level: 3, name: 'Flow' }
  });
  function normalizeProfile(u) {
    const raw = String(u?.profile || '').trim().toLowerCase();
    if (PROFILES[raw]) return raw;
    const level = Number(u?.level || 0);
    if (level >= 5) return 'master';
    if (level === 3) return 'flow';
    return level===4?'hub':null;
  }
  function enrich(u) {
    if (!u || typeof u !== 'object') return u;
    const profile = normalizeProfile(u), meta = PROFILES[profile];
    if(!meta)return {...u,active:false};return { ...u, profile, level: meta.level, profileName: meta.name };
  }
  const legacy = () => false;
  const keyOf = u => String(u.id || normalize(u.username || u.email));

  function decode(snapshot) {
    const rows = snapshot.docs.map(doc => ({ ...doc.data(), _documentId: doc.id }));
    const millis = row => row.updatedAt?.toMillis?.() || Number(row.updatedAtMillis || 0);
    // Older full snapshots form a baseline, not a later override of v2 events.
    const generation = row => row.schemaVersion === 2 && row.operation ? 1 : 0;
    rows.sort((a, b) => generation(a) - generation(b) ||
      millis(a) - millis(b) || String(a._documentId).localeCompare(String(b._documentId)));
    const records = new Map();
    const photoUpdates = new Map();
    const photoOverrides = new Map();
    const photoPattern = /^data:image\/(?:png|jpeg|webp);base64,[a-z0-9+/=]+$/i;
    const normalizePhoto = value => typeof value === 'string' &&
      value.length < 60000 && photoPattern.test(value) ? value : '';
    const trackPhotos = (accounts, target = photoUpdates) => {
      for (const account of accounts) {
        if (!account || !account.id || !Object.prototype.hasOwnProperty.call(account, 'photo')) continue;
        target.set(String(account.id), normalizePhoto(account.photo));
      }
    };
    let migrated = false;
    for (const row of rows) {
      if (!Array.isArray(row.accesses)) continue;
      if (!row.operation && !migrated) {
        records.clear();
        for (const account of row.accesses) if (account && !legacy(account)) records.set(keyOf(account), account);
      } else if (row.operation?.kind === 'seed') {
        if (!records.size) {
          for (const account of row.accesses) if (account && !legacy(account)) records.set(keyOf(account), account);
        }
      } else if (row.operation?.kind === 'upsert') {
        for (const account of row.accesses) if (account && !legacy(account)) records.set(keyOf(account), account);
        trackPhotos(row.accesses);
      } else if (row.operation?.kind === 'photo') {
        trackPhotos(row.accesses, photoOverrides);
      } else if (row.operation?.kind === 'delete') {
        records.delete(String(row.operation.id));
        photoUpdates.delete(String(row.operation.id));
        photoOverrides.delete(String(row.operation.id));
      }
      if (row.schemaVersion === 2) migrated = true;
    }
    for (const [id, photo] of photoUpdates) {
      if (records.has(id)) records.set(id, { ...records.get(id), photo });
    }
    // An explicitly uploaded photo must not be reset by an unrelated user edit.
    for (const [id, photo] of photoOverrides) {
      if (records.has(id)) records.set(id, { ...records.get(id), photo });
    }
    return { exists: rows.length > 0, records: [...records.values()].map(enrich) };
  }

async function account(db,id){
 const snapshot=await db.collection('pincLocks').where('type','==','managementAccessSnapshot').get()
 const record=decode(snapshot).records.find(u=>u.id===id)
 if(!record||record.active===false||![4,5].includes(record.level)||!record.passwordHash)return null
 return record
}
module.exports={account}
