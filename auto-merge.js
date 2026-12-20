(() => {
  const params = new URLSearchParams(location.search);
  if (params.get('autoMerge') !== '1') return;
  const source = 'backup-json/weblink-crm-live-before-supabase-2026-12-06.json';
  const key = 'weblink-crm-v1';
  const repair = value => {
    if (typeof value !== 'string') return value;
    try { return decodeURIComponent(escape(value)); } catch { return value; }
  };
  const repairDeep = value => {
    if (Array.isArray(value)) return value.map(repairDeep);
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, repairDeep(v)]));
    return repair(value);
  };
  const empty = value => value === undefined || value === null || String(value).trim() === '' || value === 'Não classificado' || value === 'Nao classificado';

  async function merge() {
    const response = await fetch(source, { cache: 'no-store' });
    if (!response.ok) throw new Error('arquivo de enriquecimento não encontrado');
    const imported = repairDeep(await response.json());
    if (!Array.isArray(imported.projects)) throw new Error('arquivo de enriquecimento inválido');
    const current = JSON.parse(localStorage.getItem(key) || '{}');
    if (!Array.isArray(current.projects)) current.projects = [];
    const byName = new Map(current.projects.map(item => [repair(String(item.name || '').trim()).toLowerCase(), item]));
    let updated = 0;
    let added = 0;
    for (const incoming of imported.projects) {
      const name = repair(String(incoming.name || '').trim());
      if (!name) continue;
      const target = byName.get(name.toLowerCase());
      if (!target) {
        current.projects.unshift({ ...incoming, id: crypto.randomUUID(), updated: new Date().toISOString() });
        added++;
        continue;
      }
      let changed = false;
      for (const [field, value] of Object.entries(incoming)) {
        if (['id', 'created', 'updated'].includes(field) || value === undefined || value === null || String(value).trim() === '') continue;
        if (empty(target[field])) { target[field] = value; changed = true; }
      }
      if (changed) { target.updated = new Date().toISOString(); updated++; }
    }
    localStorage.setItem(key, JSON.stringify(current));
    window.WeblinkSupabase?.save(current);
    document.title = `CRM sincronizado (${updated} atualizados, ${added} adicionados)`;
    const clean = `${location.origin}${location.pathname}`;
    history.replaceState({}, '', clean);
  }

  setTimeout(() => merge().catch(error => console.warn('Mesclagem local não executada:', error.message)), 4000);
})();
