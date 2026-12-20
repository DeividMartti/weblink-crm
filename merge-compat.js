(() => {
  const repair = value => {
    if (typeof value !== 'string') return value;
    try { return decodeURIComponent(escape(value)); } catch { return value; }
  };
  const deep = value => Array.isArray(value) ? value.map(deep) : value && typeof value === 'object'
    ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, deep(item)])) : repair(value);
  const norm = value => repair(String(value || '').trim()).toLowerCase();
  const digits = value => String(value || '').replace(/\D/g, '');
  const keys = project => [norm(project.name), norm(project.contact), digits(project.phone), norm(project.instagram)].filter(Boolean);
  const empty = value => value === undefined || value === null || String(value).trim() === '' || /^(?:NÃ£o|Não|Nao) classificado$/i.test(String(value).trim());
  window.mergeData = function(event) {
    const file = event.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const imported = deep(JSON.parse(reader.result));
        if (!Array.isArray(imported.projects)) throw new Error('invalid');
        if (!confirm('Mesclar os campos preenchidos deste arquivo nos leads correspondentes? Os demais leads serao preservados.')) return;
        let added = 0, filled = 0;
        for (const incoming of imported.projects) {
          const incomingKeys = keys(incoming);
          const target = data.projects.find(project => incomingKeys.some(key => keys(project).includes(key)));
          if (!target) {
            data.projects.unshift({ ...incoming, id: uid(), created: incoming.created || now(), updated: now() });
            added++;
            continue;
          }
          let changed = false;
          for (const [field, value] of Object.entries(incoming)) {
            if (['id', 'created', 'updated'].includes(field) || value === undefined || value === null || String(value).trim() === '') continue;
            if (empty(target[field])) { target[field] = value; changed = true; }
          }
          if (changed) { target.updated = now(); filled++; }
        }
        if (save()) { render(); toast(`Mesclagem concluida: ${filled} atualizados, ${added} adicionados`); }
      } catch { toast('Arquivo de mesclagem invalido'); }
    };
    reader.readAsText(file);
  };
})();
