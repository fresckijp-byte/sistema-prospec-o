const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const app = express();
const PORT = process.env.PORT || 3000;

const DATA_DIR = path.join(__dirname, 'data');
const LEADS_FILE = path.join(DATA_DIR, 'leads.json');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ---------------------------------------------------------------------------
// Categorias e termos de busca
// ---------------------------------------------------------------------------
const CATEGORIES = {
  barco: {
    label: 'Passeio de Barco',
    queries: [
      'passeio de barco em {city}',
      'passeio de lancha em {city}',
      'passeio de escuna em {city}',
      'boat tour {city}',
      'passeio de catamarã em {city}'
    ]
  },
  gastronomico: {
    label: 'Gastronômico',
    queries: [
      'tour gastronômico em {city}',
      'passeio gastronômico em {city}',
      'food tour {city}'
    ]
  },
  cultural: {
    label: 'Cultural',
    queries: [
      'passeio cultural em {city}',
      'city tour em {city}',
      'tour histórico em {city}'
    ]
  },
  ecologico: {
    label: 'Ecológico / Ecoturismo',
    queries: [
      'ecoturismo em {city}',
      'passeio ecológico em {city}',
      'trilha guiada em {city}'
    ]
  }
};

// ---------------------------------------------------------------------------
// Persistência simples em JSON
// ---------------------------------------------------------------------------
function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJson(file, data) {
  ensureDataDir();
  fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf8');
}

function getLeads() {
  return readJson(LEADS_FILE, { leads: [] }).leads;
}

function saveLeads(leads) {
  writeJson(LEADS_FILE, { leads });
}

function getApiKey() {
  if (process.env.GOOGLE_MAPS_API_KEY) return process.env.GOOGLE_MAPS_API_KEY;
  return readJson(CONFIG_FILE, {}).apiKey || null;
}

// ---------------------------------------------------------------------------
// Google Places API (New) — Text Search
// ---------------------------------------------------------------------------
const FIELD_MASK = [
  'places.id',
  'places.displayName',
  'places.formattedAddress',
  'places.nationalPhoneNumber',
  'places.internationalPhoneNumber',
  'places.websiteUri',
  'places.rating',
  'places.userRatingCount',
  'places.googleMapsUri',
  'places.businessStatus',
  'places.primaryTypeDisplayName',
  'nextPageToken'
].join(',');

const MAX_PAGES_PER_QUERY = 2; // 2 páginas x 20 resultados por termo de busca

async function textSearch(apiKey, textQuery, pageToken) {
  const body = {
    textQuery,
    languageCode: 'pt-BR',
    regionCode: 'BR'
  };
  if (pageToken) body.pageToken = pageToken;

  const res = await fetch('https://places.googleapis.com/v1/places:searchText', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': apiKey,
      'X-Goog-FieldMask': FIELD_MASK
    },
    body: JSON.stringify(body)
  });

  if (!res.ok) {
    const errText = await res.text();
    const err = new Error(`Google Places API respondeu ${res.status}: ${errText}`);
    err.status = res.status;
    throw err;
  }
  return res.json();
}

function normalizePlace(place, category, city) {
  return {
    placeId: place.id,
    category,
    city,
    name: place.displayName?.text || '(sem nome)',
    address: place.formattedAddress || '',
    phone: place.nationalPhoneNumber || place.internationalPhoneNumber || '',
    website: place.websiteUri || '',
    rating: place.rating ?? null,
    reviews: place.userRatingCount ?? 0,
    mapsUrl: place.googleMapsUri || '',
    type: place.primaryTypeDisplayName?.text || '',
    businessStatus: place.businessStatus || ''
  };
}

// ---------------------------------------------------------------------------
// Rotas
// ---------------------------------------------------------------------------
app.get('/api/config', (req, res) => {
  res.json({ hasKey: Boolean(getApiKey()), categories: CATEGORIES });
});

app.post('/api/config', (req, res) => {
  const apiKey = (req.body.apiKey || '').trim();
  if (!apiKey) return res.status(400).json({ error: 'Informe a chave da API.' });
  const config = readJson(CONFIG_FILE, {});
  config.apiKey = apiKey;
  writeJson(CONFIG_FILE, config);
  res.json({ ok: true });
});

app.post('/api/search', async (req, res) => {
  const { category, city, extraTerm } = req.body || {};
  const cat = CATEGORIES[category];
  if (!cat) return res.status(400).json({ error: 'Categoria inválida.' });
  if (!city || !city.trim()) return res.status(400).json({ error: 'Informe a cidade.' });

  const apiKey = getApiKey();
  if (!apiKey) {
    return res.status(400).json({ error: 'Configure sua chave da Google Places API primeiro (ícone de engrenagem).' });
  }

  const cityName = city.trim();
  const queries = extraTerm && extraTerm.trim()
    ? [`${extraTerm.trim()} em ${cityName}`]
    : cat.queries.map(q => q.replace('{city}', cityName));

  const found = new Map();
  const errors = [];

  for (const query of queries) {
    let pageToken = null;
    for (let page = 0; page < MAX_PAGES_PER_QUERY; page++) {
      try {
        const data = await textSearch(apiKey, query, pageToken);
        for (const place of data.places || []) {
          if (!found.has(place.id)) {
            found.set(place.id, normalizePlace(place, category, cityName));
          }
        }
        pageToken = data.nextPageToken;
        if (!pageToken) break;
        await new Promise(r => setTimeout(r, 350));
      } catch (err) {
        errors.push(`"${query}": ${err.message}`);
        break;
      }
    }
  }

  if (found.size === 0 && errors.length > 0) {
    return res.status(502).json({ error: 'Falha ao consultar o Google Maps.', details: errors });
  }

  // Mantém a ordem de relevância do Google (os mais alinhados com o termo vêm primeiro)
  const savedIds = new Set(getLeads().map(l => l.placeId));
  const results = [...found.values()]
    .map(p => ({ ...p, alreadySaved: savedIds.has(p.placeId) }));

  res.json({ results, total: results.length, queriesUsed: queries, warnings: errors });
});

app.get('/api/leads', (req, res) => {
  let leads = getLeads();
  if (req.query.category) leads = leads.filter(l => l.category === req.query.category);
  res.json({ leads });
});

app.get('/api/leads/counts', (req, res) => {
  const counts = {};
  for (const key of Object.keys(CATEGORIES)) counts[key] = 0;
  for (const lead of getLeads()) {
    if (counts[lead.category] !== undefined) counts[lead.category]++;
  }
  res.json({ counts });
});

app.post('/api/leads', (req, res) => {
  const { places } = req.body || {};
  if (!Array.isArray(places) || places.length === 0) {
    return res.status(400).json({ error: 'Nenhum lead para salvar.' });
  }
  const leads = getLeads();
  const existing = new Set(leads.map(l => l.placeId));
  let added = 0;
  for (const p of places) {
    if (!p.placeId || existing.has(p.placeId)) continue;
    leads.push({
      id: crypto.randomUUID(),
      placeId: p.placeId,
      category: p.category,
      city: p.city || '',
      name: p.name || '',
      address: p.address || '',
      phone: p.phone || '',
      website: p.website || '',
      rating: p.rating ?? null,
      reviews: p.reviews ?? 0,
      mapsUrl: p.mapsUrl || '',
      type: p.type || '',
      status: 'novo',
      notes: '',
      addedAt: new Date().toISOString()
    });
    existing.add(p.placeId);
    added++;
  }
  saveLeads(leads);
  res.json({ ok: true, added });
});

app.patch('/api/leads/:id', (req, res) => {
  const leads = getLeads();
  const lead = leads.find(l => l.id === req.params.id);
  if (!lead) return res.status(404).json({ error: 'Lead não encontrado.' });
  if (typeof req.body.status === 'string') lead.status = req.body.status;
  if (typeof req.body.notes === 'string') lead.notes = req.body.notes;
  saveLeads(leads);
  res.json({ ok: true, lead });
});

app.delete('/api/leads/:id', (req, res) => {
  const leads = getLeads();
  const idx = leads.findIndex(l => l.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Lead não encontrado.' });
  leads.splice(idx, 1);
  saveLeads(leads);
  res.json({ ok: true });
});

app.get('/api/export', (req, res) => {
  const category = req.query.category;
  let leads = getLeads();
  if (category && CATEGORIES[category]) {
    leads = leads.filter(l => l.category === category);
  }
  const header = ['Nome', 'Categoria', 'Cidade', 'Endereço', 'Telefone', 'Site', 'Avaliação', 'Nº Avaliações', 'Status', 'Notas', 'Link Google Maps'];
  const escape = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = leads.map(l => [
    l.name,
    CATEGORIES[l.category]?.label || l.category,
    l.city,
    l.address,
    l.phone,
    l.website,
    l.rating ?? '',
    l.reviews ?? '',
    l.status,
    l.notes,
    l.mapsUrl
  ].map(escape).join(';'));

  // BOM para o Excel abrir o CSV com acentuação correta
  const csv = '\uFEFF' + [header.map(escape).join(';'), ...rows].join('\r\n');
  const fileName = category ? `leads-${category}.csv` : 'leads-todos.csv';
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
  res.send(csv);
});

app.listen(PORT, () => {
  console.log(`Passeio em Dobro — Prospecção rodando em http://localhost:${PORT}`);
});
