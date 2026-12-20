(() => {
  'use strict';

  const CRM_KEY = 'weblink-crm-v1';
  const PUBLIC_KEY_STORAGE = 'weblink-crm-supabase-publishable-key';
  const SUPABASE_URL = 'https://wwgswxwihlupqjbzeyht.supabase.co';
  const WORKSPACE_ID = '9fcfb191-a321-4263-b7cb-77c96001d8c3';
  const tables = {
    projects: 'crm_leads',
    activity: 'crm_activities',
    customFields: 'crm_custom_fields',
    savedViews: 'crm_views'
  };
  const baseline = {
    projects: new Map(),
    activity: new Map(),
    customFields: new Map(),
    savedViews: new Map()
  };

  let client = null;
  let user = null;
  let syncReady = false;
  let syncQueue = Promise.resolve();
  let lastPreferences = null;
  let callbacks = null;
  let syncState = { state: 'configuration_required', label: 'Configuração pendente', detail: 'Informe a chave publicável' };

  const $ = selector => document.querySelector(selector);
  const messageOf = error => String(error?.message || error || 'Erro desconhecido');
  const json = value => JSON.stringify(value);

  function status() {
    return { ...syncState, email: user?.email || '' };
  }

  function setStatus(state, detail = '') {
    const labels = {
      configuration_required: 'Configuração pendente',
      signed_out: 'Aguardando autenticação',
      loading: 'Conectando ao Supabase',
      connected: 'Supabase sincronizado',
      syncing: 'Sincronizando',
      error: 'Erro de sincronização'
    };
    syncState = { state, label: labels[state] || 'Estado desconhecido', detail };
    const badge = $('#storage-badge');
    if (badge) {
      const dot = badge.querySelector('span:first-child');
      const title = badge.querySelector('b');
      const subtitle = badge.querySelector('em');
      if (title) title.textContent = syncState.label;
      if (subtitle) subtitle.textContent = detail || (user?.email ? user.email : 'Entre para acessar os dados');
      if (dot) dot.dataset.state = state;
    }
    const retry = $('#sync-retry');
    if (retry) retry.hidden = !(syncReady && state === 'error');
    document.dispatchEvent(new CustomEvent('weblink-sync-status'));
  }

  function showGate(stage, message = '') {
    document.documentElement.classList.remove('auth-loading');
    $('#boot-splash')?.classList.add('hidden');
    document.querySelectorAll('.sidebar,.main,#lead-dialog,#confirm-dialog').forEach(element => { element.inert = true; });
    const gate = $('#auth-gate');
    const configForm = $('#supabase-config-form');
    const loginForm = $('#supabase-login-form');
    const description = $('#auth-description');
    const statusText = $('#auth-status');
    const configError = $('#supabase-config-error');
    const loginError = $('#supabase-login-error');
    gate.hidden = false;
    configForm.hidden = stage !== 'config';
    loginForm.hidden = stage !== 'login';
    configError.hidden = true;
    loginError.hidden = true;
    if (description) description.textContent = stage === 'config'
      ? 'Configure a chave publicável do projeto Supabase. Ela será guardada apenas neste navegador.'
      : 'Entre com a conta proprietária já vinculada ao workspace.';
    if (statusText) statusText.textContent = message || (stage === 'config'
      ? 'A chave publicável é necessária para conectar o cliente com RLS.'
      : 'Apenas usuários autenticados e vinculados ao workspace podem acessar os dados.');
    if (message) {
      const error = stage === 'config' ? configError : loginError;
      error.textContent = message;
      error.hidden = false;
    }
    const focusTarget = stage === 'config' ? $('#supabase-publishable-key') : $('#supabase-email');
    requestAnimationFrame(() => focusTarget?.focus());
  }

  function showApp() {
    document.documentElement.classList.remove('auth-loading');
    $('#boot-splash')?.classList.add('hidden');
    $('#auth-gate').hidden = true;
    $('#auth-signout').hidden = false;
    document.querySelectorAll('.sidebar,.main,#lead-dialog,#confirm-dialog').forEach(element => { element.inert = false; });
  }

  function isServiceRoleKey(key) {
    if (key.startsWith('sb_secret_')) return true;
    const token = key.split('.');
    if (token.length !== 3) return false;
    try {
      const payload = token[1].replace(/-/g, '+').replace(/_/g, '/');
      return JSON.parse(atob(payload)).role === 'service_role';
    } catch {
      return false;
    }
  }

  function createClient(key) {
    if (!window.supabase?.createClient) throw new Error('A biblioteca Supabase não carregou. Verifique a conexão e recarregue a página.');
    return window.supabase.createClient(SUPABASE_URL, key, {
      auth: { autoRefreshToken: true, persistSession: true, detectSessionInUrl: true }
    });
  }

  function unwrap(result) {
    if (result.error) throw result.error;
    return result.data || [];
  }

  function setBaseline(name, rows) {
    baseline[name].clear();
    rows.forEach(row => baseline[name].set(String(row.id), json(row.payload)));
  }

  function normalize(snapshot) {
    if (!Array.isArray(snapshot.savedViews)) snapshot.savedViews = [];
    snapshot.savedViews.forEach(view => {
      if (!view.id) view.id = crypto.randomUUID?.() || `view-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    });
    return snapshot;
  }

  async function loadWorkspace(currentUser) {
    const [leadResult, activityResult, fieldsResult, viewsResult, preferencesResult] = await Promise.all([
      client.from(tables.projects).select('id,payload').eq('workspace_id', WORKSPACE_ID),
      client.from(tables.activity).select('id,lead_id,payload').eq('workspace_id', WORKSPACE_ID),
      client.from(tables.customFields).select('id,payload').eq('workspace_id', WORKSPACE_ID),
      client.from(tables.savedViews).select('id,payload').eq('workspace_id', WORKSPACE_ID),
      client.from('crm_preferences').select('payload').eq('workspace_id', WORKSPACE_ID).eq('user_id', currentUser.id).maybeSingle()
    ]);

    const leads = unwrap(leadResult);
    const activities = unwrap(activityResult);
    const fields = unwrap(fieldsResult);
    const views = unwrap(viewsResult);
    if (preferencesResult.error) throw preferencesResult.error;

    setBaseline('projects', leads);
    setBaseline('activity', activities);
    setBaseline('customFields', fields);
    setBaseline('savedViews', views);

    let local = {};
    try {
      local = JSON.parse(localStorage.getItem(CRM_KEY) || '{}');
    } catch (error) {
      callbacks.toast(`O cache local está inválido; será reconstruído a partir do Supabase: ${messageOf(error)}`);
    }
    const localCounts = {
      projects: Array.isArray(local.projects) ? local.projects.length : 0,
      activity: Array.isArray(local.activity) ? local.activity.length : 0,
      customFields: Array.isArray(local.customFields) ? local.customFields.length : 0,
      savedViews: Array.isArray(local.savedViews) ? local.savedViews.length : 0
    };
    const remoteCounts = {
      projects: leads.length,
      activity: activities.length,
      customFields: fields.length,
      savedViews: views.length
    };
    const remoteIds = {
      projects: new Set(leads.map(row => String(row.id))),
      activity: new Set(activities.map(row => String(row.id))),
      customFields: new Set(fields.map(row => String(row.id))),
      savedViews: new Set(views.map(row => String(row.id)))
    };
    const localItems = {
      projects: local.projects || [],
      activity: local.activity || [],
      customFields: local.customFields || [],
      savedViews: local.savedViews || []
    };
    const staleCacheCollections = [];
    for (const name of Object.keys(localCounts)) {
      if (remoteCounts[name] < localCounts[name]) {
        throw new Error(`O Supabase retornou ${remoteCounts[name]} ${name}, mas o cache local tem ${localCounts[name]}. O cache foi preservado; revise os dados antes de continuar.`);
      }
      const missing = localItems[name].filter(item => item?.id != null && !remoteIds[name].has(String(item.id)));
      if (missing.length) {
        if (remoteCounts[name] === localCounts[name] && missing.length === localItems[name].length) {
          staleCacheCollections.push(name);
          continue;
        }
        throw new Error(`Há ${missing.length} ${name} no cache local que não existem no Supabase. O cache foi preservado; revise os dados antes de continuar.`);
      }
    }
    if (staleCacheCollections.length) {
      callbacks.toast(`Cache local desatualizado (${staleCacheCollections.join(', ')}); dados reconstruÃ­dos a partir do Supabase.`);
    }
    const preferences = preferencesResult.data?.payload || {};
    lastPreferences = preferencesResult.data ? json(preferences) : null;
    const next = {
      ...local,
      ...preferences,
      projects: leads.map(row => ({ ...row.payload, id: row.id })),
      activity: activities.map(row => ({ ...row.payload, id: row.id })),
      customFields: fields.map(row => ({ ...row.payload, id: row.id })),
      savedViews: views.map(row => ({ ...row.payload, id: row.id }))
    };
    if (!Array.isArray(next.tasks)) next.tasks = [];
    if (!Array.isArray(next.messages)) next.messages = [];
    return normalize(next);
  }

  function getPreferences(snapshot) {
    const { projects, activity, customFields, savedViews, _crmBackup, ...preferences } = snapshot;
    return preferences;
  }

  async function syncCollection(name, items, makeRow) {
    const current = new Map();
    for (const item of items || []) {
      if (item?.id == null || String(item.id) === '') throw new Error(`Registro sem identificador em ${name}.`);
      current.set(String(item.id), item);
    }
    const changed = [...current.entries()]
      .filter(([id, item]) => baseline[name].get(id) !== json(item))
      .map(([, item]) => item);
    const deleted = [...baseline[name].keys()].filter(id => !current.has(id));
    if (changed.length) {
      const { error } = await client.from(tables[name]).upsert(changed.map(makeRow), { onConflict: 'id' });
      if (error) throw error;
    }
    if (deleted.length) {
      const { error } = await client.from(tables[name]).delete().eq('workspace_id', WORKSPACE_ID).in('id', deleted);
      if (error) throw error;
    }
    baseline[name].clear();
    current.forEach((item, id) => baseline[name].set(id, json(item)));
  }

  async function syncSnapshot(snapshot) {
    if (!syncReady || !client || !user) return false;
    setStatus('syncing', 'Gravando alterações no Supabase…');
    try {
      await syncCollection('projects', snapshot.projects, item => ({
        id: String(item.id),
        workspace_id: WORKSPACE_ID,
        payload: item,
        created_at: item.created || new Date().toISOString(),
        updated_at: item.updated || item.created || new Date().toISOString()
      }));
      await syncCollection('activity', snapshot.activity, item => ({
        id: String(item.id),
        workspace_id: WORKSPACE_ID,
        lead_id: item.lead_id || item.leadId || item.projectId || null,
        payload: item,
        created_at: item.created || item.timestamp || new Date().toISOString()
      }));
      await syncCollection('customFields', snapshot.customFields, item => ({
        id: String(item.id),
        workspace_id: WORKSPACE_ID,
        payload: item,
        created_at: item.created || new Date().toISOString(),
        updated_at: item.updated || new Date().toISOString()
      }));
      await syncCollection('savedViews', snapshot.savedViews, item => ({
        id: String(item.id),
        workspace_id: WORKSPACE_ID,
        payload: item,
        created_at: item.created || new Date().toISOString(),
        updated_at: item.updated || new Date().toISOString()
      }));

      const preferences = getPreferences(snapshot);
      if (lastPreferences !== json(preferences)) {
        const { error } = await client.from('crm_preferences').upsert({
          workspace_id: WORKSPACE_ID,
          user_id: user.id,
          payload: preferences,
          updated_at: new Date().toISOString()
        }, { onConflict: 'workspace_id,user_id' });
        if (error) throw error;
        lastPreferences = json(preferences);
      }
      setStatus('connected', user.email || 'Dados sincronizados');
      return true;
    } catch (error) {
      if (!syncReady) return false;
      const detail = messageOf(error);
      setStatus('error', detail);
      callbacks?.toast(`Falha ao sincronizar com o Supabase: ${detail}`);
      return false;
    }
  }

  function enqueue(snapshot) {
    let copy;
    try {
      copy = normalize(JSON.parse(json(snapshot)));
    } catch (error) {
      setStatus('error', `Não foi possível preparar a sincronização: ${messageOf(error)}`);
      callbacks?.toast(`Falha ao preparar sincronização: ${messageOf(error)}`);
      return;
    }
    syncQueue = syncQueue.then(() => syncSnapshot(copy));
  }

  async function activate(session) {
    if (!session?.user) throw new Error('A sessão autenticada não contém usuário.');
    setStatus('loading', 'Validando acesso ao workspace…');
    const next = await loadWorkspace(session.user);
    user = session.user;
    syncReady = true;
    callbacks.setData(next);
    try {
      localStorage.setItem(CRM_KEY, json(next));
    } catch (error) {
      callbacks.toast(`Dados carregados, mas o cache local não pôde ser atualizado: ${messageOf(error)}`);
    }
    showApp();
    setStatus('connected', user.email || 'Dados carregados');
    await syncSnapshot(next);
  }

  function deactivate() {
    syncReady = false;
    user = null;
    $('#auth-signout').hidden = true;
    showGate(localStorage.getItem(PUBLIC_KEY_STORAGE) ? 'login' : 'config');
    setStatus('signed_out', 'Entre para acessar os dados do workspace');
  }

  function start(options) {
    callbacks = options;
    $('#supabase-config-form').addEventListener('submit', event => {
      event.preventDefault();
      const key = $('#supabase-publishable-key').value.trim();
      if (!key) return showGate('config', 'Informe a chave publicável do Supabase.');
      if (isServiceRoleKey(key)) return showGate('config', 'Essa é uma chave de serviço. Ela não pode ser usada no navegador; informe somente a chave publicável.');
      try {
        client = createClient(key);
        localStorage.setItem(PUBLIC_KEY_STORAGE, key);
        $('#supabase-publishable-key').value = '';
        showGate('login');
        setStatus('signed_out', 'Chave publicável configurada neste navegador');
      } catch (error) {
        showGate('config', messageOf(error));
      }
    });

    $('#supabase-login-form').addEventListener('submit', async event => {
      event.preventDefault();
      const button = $('#supabase-login-form button[type="submit"]');
      button.disabled = true;
      try {
        const { data, error } = await client.auth.signInWithPassword({
          email: $('#supabase-email').value.trim(),
          password: $('#supabase-password').value
        });
        if (error) throw error;
        $('#supabase-password').value = '';
        await activate(data.session);
      } catch (error) {
        showGate('login', messageOf(error));
      } finally {
        button.disabled = false;
      }
    });

    $('#supabase-change-key').addEventListener('click', async () => {
      try {
        if (client) {
          const { error } = await client.auth.signOut();
          if (error) throw error;
        }
        localStorage.removeItem(PUBLIC_KEY_STORAGE);
        client = null;
        syncReady = false;
        showGate('config');
        setStatus('configuration_required', 'Informe a chave publicável');
      } catch (error) {
        showGate('login', `Não foi possível trocar a chave: ${messageOf(error)}`);
      }
    });

    $('#auth-signout').addEventListener('click', async () => {
      try {
        const { error } = await client.auth.signOut();
        if (error) throw error;
        deactivate();
      } catch (error) {
        callbacks.toast(`Não foi possível encerrar a sessão: ${messageOf(error)}`);
      }
    });

    $('#sync-retry').addEventListener('click', () => enqueue(callbacks.getData()));

    try {
      const key = localStorage.getItem(PUBLIC_KEY_STORAGE);
      if (!key) {
        showGate('config');
        setStatus('configuration_required', 'Informe a chave publicável');
        return;
      }
      client = createClient(key);
      client.auth.onAuthStateChange(event => {
        if (event === 'SIGNED_OUT' && user) deactivate();
      });
      setStatus('loading', 'Verificando a sessão…');
      client.auth.getSession().then(async ({ data, error }) => {
        if (error) throw error;
        if (data.session) await activate(data.session);
        else {
          showGate('login');
          setStatus('signed_out', 'Entre para acessar os dados do workspace');
        }
      }).catch(error => {
        showGate('login', messageOf(error));
        setStatus('error', messageOf(error));
      });
    } catch (error) {
      showGate(localStorage.getItem(PUBLIC_KEY_STORAGE) ? 'login' : 'config', messageOf(error));
      setStatus('error', messageOf(error));
    }
  }

  window.WeblinkSupabase = {
    start,
    normalize,
    save: snapshot => enqueue(snapshot),
    status
  };
})();
