# ⛵ Passeio em Dobro — Prospecção

Ferramenta interna para prospectar clientes para o SaaS **Passeio em Dobro**, extraindo empresas de passeios do Google Maps por categoria:

- 🚤 **Passeio de Barco** (categoria principal)
- 🍽️ Gastronômico
- 🏛️ Cultural
- 🌿 Ecológico / Ecoturismo

## Como rodar

```bash
npm install
npm start
```

Acesse **http://localhost:3000**.

## Chave da Google Places API (obrigatória)

A busca usa a **Places API (New)** do Google — é a forma oficial e estável de extrair os dados do Maps (nome, telefone, site, avaliação, endereço).

1. Acesse o [Google Cloud Console](https://console.cloud.google.com/google/maps-apis).
2. Crie um projeto (ou use um existente).
3. Ative a **Places API (New)** em "APIs e serviços".
4. Em **Credenciais**, crie uma **chave de API**.
5. Cole a chave na tela de configuração do sistema (ícone ⚙️ na barra lateral).

> 💡 O Google dá **US$ 200/mês de crédito gratuito** no Maps Platform (requer cartão cadastrado). Cada busca completa de categoria usa de 3 a 10 requisições de Text Search.

Alternativamente, defina a variável de ambiente `GOOGLE_MAPS_API_KEY` antes de iniciar.

## Funcionalidades

- Busca por cidade com **vários termos automáticos por categoria** (ex.: "passeio de barco", "passeio de lancha", "passeio de escuna"...), com deduplicação.
- Termo personalizado opcional.
- Salvar resultados como **leads separados por categoria**.
- Gestão de leads: status (novo → contatado → interessado → fechado / descartado), anotações e exclusão.
- **Exportação CSV** (por categoria ou geral), compatível com Excel.
- Dados salvos localmente em `data/leads.json` (sem banco, sem login).
