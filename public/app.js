// ===========================================================================
// Passeio em Dobro — Prospecção | Front-end
// ===========================================================================

const CATEGORY_LABELS = {
  barco: 'Passeio de Barco',
  gastronomico: 'Gastronômico',
  cultural: 'Cultural',
  ecologico: 'Ecológico / Ecoturismo'
};

const STATUS_OPTIONS = [
  ['novo', '🔵 Novo'],
  ['contatado', '🟡 Contatado'],
  ['interessado', '🟢 Interessado'],
  ['fechado', '✅ Fechado'],
  ['descartado', '⚪ Descartado']
];

const state = {
  category: 'barco',
  tab: 'search',
  results: [],
  leads: [],
  hasKey: false
};

const $ = id => document.getElementById(id);

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
async function api(url, options = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...options
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Erro ${res.status}`);
  return data;
}

function toast(message, type = '') {
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = message;
  $('toasts').appendChild(el);
  setTimeout(() => el.remove(), 4200);
}

function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

function shortUrl(url) {
  try { return new URL(url).hostname.replace(/^www\./, ''); }
  catch { return url; }
}

// ---------------------------------------------------------------------------
// Navegação (categorias e abas)
// ---------------------------------------------------------------------------
document.querySelectorAll('.nav-item').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.nav-item').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    state.category = btn.dataset.category;
    state.results = [];
    $('categoryTitle').textContent = CATEGORY_LABELS[state.category];
    renderResults();
    loadLeads();
  });
});

document.querySelectorAll('.tab').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    state.tab = btn.dataset.tab;
    $('panel-search').classList.toggle('hidden', state.tab !== 'search');
    $('panel-leads').classList.toggle('hidden', state.tab !== 'leads');
    if (state.tab === 'leads') loadLeads();
  });
});

// ---------------------------------------------------------------------------
// Busca
// ---------------------------------------------------------------------------
$('searchForm').addEventListener('submit', async e => {
  e.preventDefault();
  if (!state.hasKey) {
    openSettings();
    toast('Configure sua chave da Google Places API primeiro.', 'error');
    return;
  }
  const city = $('cityInput').value.trim();
  if (!city) return;

  $('loading').classList.remove('hidden');
  $('searchEmpty').classList.add('hidden');
  $('resultsToolbar').classList.add('hidden');
  $('resultsTableWrap').classList.add('hidden');
  $('btnSearch').disabled = true;
  $('searchHint').textContent = '';

  try {
    const data = await api('/api/search', {
      method: 'POST',
      body: JSON.stringify({
        category: state.category,
        city,
        extraTerm: $('termInput').value.trim()
      })
    });
    state.results = data.results;
    if (data.warnings?.length) {
      toast(`Algumas buscas falharam (${data.warnings.length}). Resultados parciais.`, 'error');
    }
    $('searchHint').textContent = `Termos usados: ${data.queriesUsed.join(' · ')}`;
    renderResults();
    if (data.results.length === 0) {
      toast('Nenhum resultado encontrado para essa cidade.', '');
    }
  } catch (err) {
    toast(err.message, 'error');
    $('searchEmpty').classList.remove('hidden');
  } finally {
    $('loading').classList.add('hidden');
    $('btnSearch').disabled = false;
  }
});

function renderResults() {
  const has = state.results.length > 0;
  $('resultsToolbar').classList.toggle('hidden', !has);
  $('resultsTableWrap').classList.toggle('hidden', !has);
  $('searchEmpty').classList.toggle('hidden', has);
  if (!has) { $('resultsBody').innerHTML = ''; updateSelectionButtons(); return; }

  const newOnes = state.results.filter(r => !r.alreadySaved).length;
  $('resultsInfo').innerHTML =
    `<strong>${state.results.length}</strong> empresas encontradas · <strong>${newOnes}</strong> novas`;

  $('resultsBody').innerHTML = state.results.map((r, i) => `
    <tr>
      <td class="col-check">
        ${r.alreadySaved
          ? '<span class="badge-saved">✓ salvo</span>'
          : `<input type="checkbox" class="row-check" data-index="${i}">`}
      </td>
      <td>
        <div class="biz-name">${escapeHtml(r.name)}</div>
        ${r.type ? `<div class="biz-type">${escapeHtml(r.type)}</div>` : ''}
      </td>
      <td>
        ${r.rating != null
          ? `<span class="rating"><span class="star">★</span> ${r.rating.toFixed(1)} <span class="count">(${r.reviews})</span></span>`
          : '<span class="cell-muted">—</span>'}
      </td>
      <td>${r.phone ? escapeHtml(r.phone) : '<span class="cell-muted">—</span>'}</td>
      <td>${r.website
        ? `<a class="link" href="${escapeHtml(r.website)}" target="_blank" rel="noopener">${escapeHtml(shortUrl(r.website))}</a>`
        : '<span class="cell-muted">—</span>'}</td>
      <td class="cell-muted">${escapeHtml(r.address)}</td>
      <td>${r.mapsUrl ? `<a class="link" href="${escapeHtml(r.mapsUrl)}" target="_blank" rel="noopener">abrir ↗</a>` : ''}</td>
    </tr>
  `).join('');

  document.querySelectorAll('.row-check').forEach(cb =>
    cb.addEventListener('change', updateSelectionButtons));
  $('checkAll').checked = false;
  updateSelectionButtons();
}

$('checkAll').addEventListener('change', () => {
  document.querySelectorAll('.row-check').forEach(cb => { cb.checked = $('checkAll').checked; });
  updateSelectionButtons();
});

function updateSelectionButtons() {
  const selected = document.querySelectorAll('.row-check:checked').length;
  $('btnSaveSelected').disabled = selected === 0;
  $('btnSaveSelected').textContent = selected > 0
    ? `Salvar selecionados (${selected})`
    : 'Salvar selecionados';
}

async function savePlaces(places) {
  if (places.length === 0) { toast('Nada novo para salvar.', ''); return; }
  try {
    const data = await api('/api/leads', { method: 'POST', body: JSON.stringify({ places }) });
    toast(`${data.added} lead(s) salvos em ${CATEGORY_LABELS[state.category]}! 🎉`, 'success');
    const savedIds = new Set(places.map(p => p.placeId));
    state.results.forEach(r => { if (savedIds.has(r.placeId)) r.alreadySaved = true; });
    renderResults();
    refreshCounts();
  } catch (err) {
    toast(err.message, 'error');
  }
}

$('btnSaveAll').addEventListener('click', () =>
  savePlaces(state.results.filter(r => !r.alreadySaved)));

$('btnSaveSelected').addEventListener('click', () => {
  const indices = [...document.querySelectorAll('.row-check:checked')].map(cb => Number(cb.dataset.index));
  savePlaces(indices.map(i => state.results[i]).filter(r => r && !r.alreadySaved));
});

// ---------------------------------------------------------------------------
// Leads
// ---------------------------------------------------------------------------
async function loadLeads() {
  try {
    const data = await api(`/api/leads?category=${state.category}`);
    state.leads = data.leads.sort((a, b) => (b.addedAt || '').localeCompare(a.addedAt || ''));
    renderLeads();
    refreshCounts();
  } catch (err) {
    toast(err.message, 'error');
  }
}

function renderLeads() {
  const filter = $('statusFilter').value;
  const leads = filter ? state.leads.filter(l => l.status === filter) : state.leads;

  $('leadsTabCount').textContent = state.leads.length;
  $('leadsInfo').innerHTML = `<strong>${leads.length}</strong> lead(s) em <strong>${CATEGORY_LABELS[state.category]}</strong>`;

  const empty = leads.length === 0;
  $('leadsTableWrap').classList.toggle('hidden', empty);
  $('leadsEmpty').classList.toggle('hidden', !empty);
  if (empty) { $('leadsBody').innerHTML = ''; return; }

  $('leadsBody').innerHTML = leads.map(l => `
    <tr data-id="${l.id}">
      <td>
        <div class="biz-name">${escapeHtml(l.name)}</div>
        ${l.mapsUrl ? `<a class="link" style="font-size:.75rem" href="${escapeHtml(l.mapsUrl)}" target="_blank" rel="noopener">ver no Maps ↗</a>` : ''}
      </td>
      <td class="cell-muted">${escapeHtml(l.city)}</td>
      <td>${l.phone ? escapeHtml(l.phone) : '<span class="cell-muted">—</span>'}</td>
      <td>${l.website
        ? `<a class="link" href="${escapeHtml(l.website)}" target="_blank" rel="noopener">${escapeHtml(shortUrl(l.website))}</a>`
        : '<span class="cell-muted">—</span>'}</td>
      <td>${l.rating != null
        ? `<span class="rating"><span class="star">★</span> ${Number(l.rating).toFixed(1)} <span class="count">(${l.reviews})</span></span>`
        : '<span class="cell-muted">—</span>'}</td>
      <td>
        <select class="status-select status-${l.status}" data-action="status">
          ${STATUS_OPTIONS.map(([v, label]) =>
            `<option value="${v}" ${v === l.status ? 'selected' : ''}>${label}</option>`).join('')}
        </select>
      </td>
      <td><input class="notes-input" data-action="notes" placeholder="Anotações..." value="${escapeHtml(l.notes)}"></td>
      <td><button class="btn-icon" data-action="delete" title="Excluir lead">🗑️</button></td>
    </tr>
  `).join('');
}

$('leadsBody').addEventListener('change', async e => {
  const row = e.target.closest('tr');
  if (!row) return;
  const id = row.dataset.id;
  const action = e.target.dataset.action;
  try {
    if (action === 'status') {
      await api(`/api/leads/${id}`, { method: 'PATCH', body: JSON.stringify({ status: e.target.value }) });
      e.target.className = `status-select status-${e.target.value}`;
      const lead = state.leads.find(l => l.id === id);
      if (lead) lead.status = e.target.value;
    } else if (action === 'notes') {
      await api(`/api/leads/${id}`, { method: 'PATCH', body: JSON.stringify({ notes: e.target.value }) });
      const lead = state.leads.find(l => l.id === id);
      if (lead) lead.notes = e.target.value;
    }
  } catch (err) {
    toast(err.message, 'error');
  }
});

$('leadsBody').addEventListener('click', async e => {
  const btn = e.target.closest('[data-action="delete"]');
  if (!btn) return;
  const row = btn.closest('tr');
  const id = row.dataset.id;
  const lead = state.leads.find(l => l.id === id);
  if (!confirm(`Excluir o lead "${lead?.name}"?`)) return;
  try {
    await api(`/api/leads/${id}`, { method: 'DELETE' });
    state.leads = state.leads.filter(l => l.id !== id);
    renderLeads();
    refreshCounts();
    toast('Lead excluído.', '');
  } catch (err) {
    toast(err.message, 'error');
  }
});

$('statusFilter').addEventListener('change', renderLeads);

$('btnExportCategory').addEventListener('click', () => {
  window.location.href = `/api/export?category=${state.category}`;
});
$('btnExportAll').addEventListener('click', () => {
  window.location.href = '/api/export';
});

async function refreshCounts() {
  try {
    const data = await api('/api/leads/counts');
    for (const [cat, count] of Object.entries(data.counts)) {
      const el = document.querySelector(`[data-count="${cat}"]`);
      if (el) el.textContent = count;
      if (cat === state.category) $('leadsTabCount').textContent = count;
    }
  } catch { /* silencioso */ }
}

// ---------------------------------------------------------------------------
// Configurações (chave da API)
// ---------------------------------------------------------------------------
function openSettings() {
  $('settingsModal').classList.remove('hidden');
  $('apiKeyStatus').textContent = state.hasKey
    ? '✓ Já existe uma chave configurada. Salvar substitui a atual.'
    : 'Nenhuma chave configurada ainda.';
  $('apiKeyStatus').className = `modal-status ${state.hasKey ? 'ok' : 'warn'}`;
}

$('btnSettings').addEventListener('click', openSettings);
$('btnCloseSettings').addEventListener('click', () => $('settingsModal').classList.add('hidden'));
$('settingsModal').addEventListener('click', e => {
  if (e.target === $('settingsModal')) $('settingsModal').classList.add('hidden');
});

$('btnSaveKey').addEventListener('click', async () => {
  const apiKey = $('apiKeyInput').value.trim();
  if (!apiKey) { toast('Cole a chave da API no campo.', 'error'); return; }
  try {
    await api('/api/config', { method: 'POST', body: JSON.stringify({ apiKey }) });
    state.hasKey = true;
    $('apiKeyInput').value = '';
    $('settingsModal').classList.add('hidden');
    toast('Chave salva! Pode buscar à vontade. ⛵', 'success');
  } catch (err) {
    toast(err.message, 'error');
  }
});

// ---------------------------------------------------------------------------
// Init
// ---------------------------------------------------------------------------
(async function init() {
  try {
    const cfg = await api('/api/config');
    state.hasKey = cfg.hasKey;
    if (!cfg.hasKey) openSettings();
  } catch { /* servidor offline */ }
  loadLeads();
})();
