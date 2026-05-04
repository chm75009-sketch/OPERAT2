/* =====================================================
 * DECRETIO V1 - Application JS
 * Architecture : modèle pivot + adaptateurs CSV
 * Date : 30/04/2026
 * =====================================================
 */

// ===== ÉTAT GLOBAL =====
const state = {
  structure: null,       // structure connectée
  efaList: [],           // liste des EFA de la structure
  currentEFA: null,      // EFA en cours d'édition
  categories: null,      // référentiel ADEME (chargé une seule fois)
  loading: true
};

// ===== AUTHENTIFICATION =====
const session = JSON.parse(sessionStorage.getItem('decretio_session') || 'null');
if (!session) { window.location.href = 'index.html'; }
document.getElementById('userEmail').textContent = session.email;

function logout() {
  sessionStorage.removeItem('decretio_session');
  window.location.href = 'index.html';
}

// ===== TOAST =====
function toast(msg, type) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.className = 'toast show ' + (type || '');
  setTimeout(() => t.classList.remove('show'), 3500);
}

// ===== MODAL =====
function openModal(id) { document.getElementById(id).classList.add('show'); }
function closeModal(id) { document.getElementById(id).classList.remove('show'); }

// ===== HELPERS SUPABASE (REST direct) =====
async function sbGet(path) {
  const res = await fetch(SUPABASE_URL + '/rest/v1/' + path, {
    headers: {
      'apikey': SUPABASE_ANON_KEY,
      'Authorization': 'Bearer ' + SUPABASE_ANON_KEY
    }
  });
  if (!res.ok) throw new Error('Erreur API : ' + res.status);
  return res.json();
}

async function sbPost(path, data) {
  const res = await fetch(SUPABASE_URL + '/rest/v1/' + path, {
    method: 'POST',
    headers: {
      'apikey': SUPABASE_ANON_KEY,
      'Authorization': 'Bearer ' + SUPABASE_ANON_KEY,
      'Content-Type': 'application/json',
      'Prefer': 'return=representation'
    },
    body: JSON.stringify(data)
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error('Erreur API : ' + err);
  }
  return res.json();
}

async function sbPatch(path, data) {
  const res = await fetch(SUPABASE_URL + '/rest/v1/' + path, {
    method: 'PATCH',
    headers: {
      'apikey': SUPABASE_ANON_KEY,
      'Authorization': 'Bearer ' + SUPABASE_ANON_KEY,
      'Content-Type': 'application/json',
      'Prefer': 'return=representation'
    },
    body: JSON.stringify(data)
  });
  if (!res.ok) throw new Error('Erreur API : ' + res.status);
  return res.json();
}

async function sbDelete(path) {
  const res = await fetch(SUPABASE_URL + '/rest/v1/' + path, {
    method: 'DELETE',
    headers: {
      'apikey': SUPABASE_ANON_KEY,
      'Authorization': 'Bearer ' + SUPABASE_ANON_KEY
    }
  });
  if (!res.ok) throw new Error('Erreur API : ' + res.status);
  return true;
}

// ===== CHARGEMENT INITIAL =====
async function init() {
  try {
    // Charger structure
    const structures = await sbGet('structures?limit=1');
    if (!structures.length) {
      toast('Aucune structure trouvée. Vérifiez le seed Supabase.', 'error');
      return;
    }
    state.structure = structures[0];
    document.getElementById('structureName').textContent = state.structure.raison_sociale;
    document.getElementById('structureSiren').textContent = state.structure.identifiant_type + ' · ' + state.structure.identifiant_valeur;

    // Charger référentiel catégories ADEME
    const catRes = await fetch('categories_ademe.json');
    state.categories = await catRes.json();

    // Charger EFA
    await loadEFAList();

    state.loading = false;
  } catch (err) {
    console.error(err);
    toast('Erreur de chargement : ' + err.message, 'error');
  }
}

async function loadEFAList() {
  state.efaList = await sbGet(`v_efa_synthese?structure_id=eq.${state.structure.id}&order=numero_site`);
  renderDashboard();
}

// ===== DASHBOARD =====
function renderDashboard() {
  // KPIs
  const totalSurface = state.efaList.reduce((s, e) => s + (parseFloat(e.surface_totale) || 0), 0);
  const totalEFA = state.efaList.length;
  const efaAvecRef = state.efaList.filter(e => e.annee_reference).length;
  const efaAvecConso = state.efaList.filter(e => e.nb_annees_conso > 0).length;

  document.getElementById('kpiGrid').innerHTML = `
    <div class="kpi">
      <div class="kpi-label">EFA assujetties</div>
      <div class="kpi-value">${totalEFA}</div>
      <div class="kpi-sub">Entités fonctionnelles</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">Surface totale</div>
      <div class="kpi-value">${formatNum(totalSurface)}<span class="kpi-unit">m²</span></div>
      <div class="kpi-sub">Surface de plancher (SDP)</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">Année de réf. déclarée</div>
      <div class="kpi-value">${efaAvecRef}<span class="kpi-unit">/${totalEFA}</span></div>
      <div class="kpi-sub">EFA avec année de référence</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">Conso. saisies</div>
      <div class="kpi-value">${efaAvecConso}<span class="kpi-unit">/${totalEFA}</span></div>
      <div class="kpi-sub">EFA avec consommation</div>
    </div>
  `;

  // Table EFA
  if (!state.efaList.length) {
    document.getElementById('efaTableBody').innerHTML = `
      <tr><td colspan="7"><div class="empty-state">
        <div class="empty-state-title">Aucune entité fonctionnelle</div>
        <p>Cliquez sur "Nouvelle EFA" pour commencer.</p>
      </div></td></tr>`;
    return;
  }

  const search = (document.getElementById('searchInput').value || '').toLowerCase();
  const rows = state.efaList
    .filter(e => !search || (e.nom + ' ' + e.numero_site + ' ' + (e.adresse || '')).toLowerCase().includes(search))
    .map(e => `
      <tr onclick="openEFADetail('${e.id}')">
        <td><span class="efa-numero">${e.numero_site}</span></td>
        <td>
          <div class="efa-nom">${escapeHTML(e.nom)}</div>
          <div class="efa-meta">${escapeHTML(e.adresse || '')} · ${escapeHTML(e.code_postal || '')} ${escapeHTML(e.ville || '')}</div>
        </td>
        <td>${formatNum(e.surface_totale)} m²</td>
        <td><span class="badge badge-${e.cas_assujettissement.replace('_','-')}">${casLabel(e.cas_assujettissement)}</span></td>
        <td>${e.nb_sous_categories}</td>
        <td>${e.annee_reference || '<span style="color: var(--ink-soft)">—</span>'}</td>
        <td>${e.nb_annees_conso > 0 ? '✓ ' + e.nb_annees_conso + ' année(s)' : '<span style="color: var(--ink-soft)">—</span>'}</td>
      </tr>
    `).join('');
  document.getElementById('efaTableBody').innerHTML = rows;
}

function filterEFA() { renderDashboard(); }

function casLabel(c) {
  return ({
    'cas_1a': 'Cas 1a',
    'cas_1b': 'Cas 1b',
    'cas_2': 'Cas 2',
    'cas_3': 'Cas 3'
  })[c] || c;
}

function casLabelLong(c) {
  return ({
    'cas_1a': 'Cas 1a — Bâtiment 100% tertiaire mono-occupation',
    'cas_1b': 'Cas 1b — Bâtiment 100% tertiaire multi-occupation',
    'cas_2': 'Cas 2 — Partie(s) de bâtiment hébergeant des activités tertiaires',
    'cas_3': 'Cas 3 — Ensemble de bâtiments sur unité foncière / site'
  })[c] || c;
}

function qualiteLabel(q) {
  return ({
    'proprietaire_occupant': 'Propriétaire occupant',
    'proprietaire_bailleur': 'Propriétaire bailleur',
    'preneur_a_bail': 'Preneur à bail ou occupant'
  })[q] || q;
}

function energieLabel(e) {
  return ({
    'electricite': 'Électricité',
    'gaz_naturel': 'Gaz naturel',
    'fioul': 'Fioul',
    'propane': 'Propane',
    'butane': 'Butane',
    'reseau_chaleur': 'Réseau de chaleur',
    'reseau_froid': 'Réseau de froid',
    'bois_buches': 'Bois - bûches',
    'bois_granules': 'Bois - granulés',
    'bois_plaquettes': 'Bois - plaquettes',
    'charbon': 'Charbon',
    'gazole_non_routier': 'Gazole non routier'
  })[e] || e;
}

function compteurLabel(c) {
  return ({
    'individuelle': 'Individuelle',
    'repartie': 'Répartie',
    'communs': 'Communs'
  })[c] || c;
}

function formatNum(n) {
  if (n === null || n === undefined || n === '') return '—';
  return new Intl.NumberFormat('fr-FR').format(Math.round(parseFloat(n)));
}

function escapeHTML(s) {
  if (!s) return '';
  return String(s).replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
}

// ===== NAVIGATION =====
function setActiveNav(id) {
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  document.getElementById(id).classList.add('active');
}

function showDashboard() {
  setActiveNav('navDashboard');
  document.getElementById('viewDashboard').style.display = 'block';
  document.getElementById('viewEFADetail').style.display = 'none';
  document.getElementById('viewExport').style.display = 'none';
  loadEFAList();
}

function showExport() {
  setActiveNav('navExport');
  document.getElementById('viewDashboard').style.display = 'none';
  document.getElementById('viewEFADetail').style.display = 'none';
  document.getElementById('viewExport').style.display = 'block';
  // Charger automatiquement la liste des EFA pour la sélection (uniquement si structure chargée)
  if (state.structure && state.structure.id) {
    renderEfaSelection();
  }
}

function showHelp() {
  alert('Méthode ADEME : Decretio est aligné sur le guide officiel OPERAT v1.1 (sept. 2025) et la segmentation 09/2025. Les exports CSV respectent les descriptifs ADEME (EFA v6.0.1 — 44 colonnes, Conso v9.0.1 — 60 colonnes, encodage Windows-1252).');
}

// ===== FICHE EFA (DÉTAIL) =====
async function openEFADetail(efaId) {
  setActiveNav('navDashboard');
  
  // Charger toutes les données de l'EFA
  const [efa, sousCats, iubs, anneeRef, consos] = await Promise.all([
    sbGet(`efa?id=eq.${efaId}`).then(r => r[0]),
    sbGet(`efa_sous_categories?efa_id=eq.${efaId}&order=ordre`),
    sbGet(`efa_iub?efa_id=eq.${efaId}&order=ordre`),
    sbGet(`efa_annee_reference?efa_id=eq.${efaId}`).then(r => r[0]),
    sbGet(`efa_consommations?efa_id=eq.${efaId}&order=annee.desc,type_energie`)
  ]);

  state.currentEFA = { efa, sousCats, iubs, anneeRef, consos };
  renderEFADetail();
}

function renderEFADetail() {
  const { efa, sousCats, iubs, anneeRef, consos } = state.currentEFA;

  document.getElementById('viewDashboard').style.display = 'none';
  document.getElementById('viewExport').style.display = 'none';
  const detailEl = document.getElementById('viewEFADetail');
  detailEl.style.display = 'block';

  // Conso groupées par année
  const consoByYear = {};
  consos.forEach(c => {
    if (!consoByYear[c.annee]) consoByYear[c.annee] = [];
    consoByYear[c.annee].push(c);
  });

  const annees = Object.keys(consoByYear).map(Number).sort((a, b) => b - a);

  detailEl.innerHTML = `
    <div class="page-header">
      <div class="breadcrumb">
        <a onclick="showDashboard()">← Patrimoine</a>
      </div>
      <h1 class="page-title">${escapeHTML(efa.nom)}</h1>
      <p class="page-subtitle">${escapeHTML(efa.adresse || '')} · ${escapeHTML(efa.code_postal || '')} ${escapeHTML(efa.ville || '')}</p>
    </div>

    <!-- ===== SECTION 1 : Identification ===== -->
    <div class="detail-section">
      <div class="detail-section-header">
        <div class="detail-section-title">1 · Identification</div>
        <button class="btn btn-secondary btn-sm" onclick="saveEFA()">Enregistrer</button>
      </div>
      <div class="detail-section-body">
        <div class="form-grid cols-3">
          <div class="form-field">
            <label>N° interne</label>
            <input type="text" id="efaNumero" value="${escapeHTML(efa.numero_site)}">
          </div>
          <div class="form-field" style="grid-column: span 2;">
            <label>Nom de l'EFA</label>
            <input type="text" id="efaNom" value="${escapeHTML(efa.nom)}">
          </div>
        </div>
        <div class="form-grid cols-3" style="margin-top: 16px;">
          <div class="form-field">
            <label>SIRET</label>
            <input type="text" id="efaSiret" value="${escapeHTML(efa.siret || '')}" maxlength="14">
            <div class="form-field-help">14 chiffres (obligatoire sauf cas "Autre")</div>
          </div>
          <div class="form-field" style="grid-column: span 2;">
            <label>Adresse</label>
            <input type="text" id="efaAdresse" value="${escapeHTML(efa.adresse || '')}">
          </div>
        </div>
        <div class="form-grid cols-3" style="margin-top: 16px;">
          <div class="form-field">
            <label>Code postal</label>
            <input type="text" id="efaCP" value="${escapeHTML(efa.code_postal || '')}">
          </div>
          <div class="form-field" style="grid-column: span 2;">
            <label>Ville</label>
            <input type="text" id="efaVille" value="${escapeHTML(efa.ville || '')}">
          </div>
        </div>
      </div>
    </div>

    <!-- ===== SECTION 2 : Cas et qualité d'assujettissement ===== -->
    <div class="detail-section">
      <div class="detail-section-header">
        <div class="detail-section-title">2 · Assujettissement</div>
      </div>
      <div class="detail-section-body">
        <div class="form-grid cols-2">
          <div class="form-field">
            <label>Cas d'assujettissement (ADEME)</label>
            <select id="efaCas">
              <option value="cas_1a"${efa.cas_assujettissement === 'cas_1a' ? ' selected' : ''}>Cas 1a — Bâtiment 100% tertiaire mono-occupation</option>
              <option value="cas_1b"${efa.cas_assujettissement === 'cas_1b' ? ' selected' : ''}>Cas 1b — Bâtiment 100% tertiaire multi-occupation</option>
              <option value="cas_2"${efa.cas_assujettissement === 'cas_2' ? ' selected' : ''}>Cas 2 — Partie(s) de bâtiment</option>
              <option value="cas_3"${efa.cas_assujettissement === 'cas_3' ? ' selected' : ''}>Cas 3 — Ensemble de bâtiments / unité foncière</option>
            </select>
          </div>
          <div class="form-field">
            <label>Qualité d'assujettissement</label>
            <select id="efaQualite">
              <option value="proprietaire_occupant"${efa.qualite_assujettissement === 'proprietaire_occupant' ? ' selected' : ''}>Propriétaire occupant</option>
              <option value="proprietaire_bailleur"${efa.qualite_assujettissement === 'proprietaire_bailleur' ? ' selected' : ''}>Propriétaire bailleur</option>
              <option value="preneur_a_bail"${efa.qualite_assujettissement === 'preneur_a_bail' ? ' selected' : ''}>Preneur à bail ou occupant</option>
            </select>
          </div>
        </div>
        <div class="form-grid cols-3" style="margin-top: 16px;">
          <div class="form-field">
            <label>Cadre de reporting — début</label>
            <input type="date" id="efaReportingDebut" value="${efa.cadre_reporting_debut || '2024-01-01'}">
          </div>
          <div class="form-field">
            <label>Cadre de reporting — fin</label>
            <input type="date" id="efaReportingFin" value="${efa.cadre_reporting_fin || '2024-12-31'}">
          </div>
          <div class="form-field">
            <label>Type de surface</label>
            <select id="efaTypeSurface">
              <option value="SDP"${efa.type_surface === 'SDP' ? ' selected' : ''}>SDP — Surface de plancher</option>
              <option value="SHON"${efa.type_surface === 'SHON' ? ' selected' : ''}>SHON</option>
              <option value="SUB"${efa.type_surface === 'SUB' ? ' selected' : ''}>SUB</option>
              <option value="GLA"${efa.type_surface === 'GLA' ? ' selected' : ''}>GLA</option>
            </select>
          </div>
        </div>
      </div>
    </div>

    <!-- ===== SECTION 3 : Sous-catégories d'activité ===== -->
    <div class="detail-section">
      <div class="detail-section-header">
        <div class="detail-section-title">3 · Sous-catégories d'activité (${sousCats.length})</div>
        <button class="btn btn-secondary btn-sm" onclick="showAddSousCat()">+ Ajouter</button>
      </div>
      <div class="detail-section-body">
        <p style="font-size:13px; color:var(--ink-soft); margin-bottom: 12px;">
          Une EFA peut héberger plusieurs activités (méthode ADEME native pour les bâtiments mixtes).
          La <strong>somme des surfaces</strong> = ${formatNum(sousCats.reduce((s, sc) => s + (parseFloat(sc.surface) || 0), 0))} m².
        </p>
        <table class="subtable">
          <thead>
            <tr>
              <th class="col-num">#</th>
              <th>Catégorie / Sous-catégorie</th>
              <th>Surface (m²)</th>
              <th>Chauffée</th>
              <th>Refroidie</th>
              <th>Principale</th>
              <th class="col-actions"></th>
            </tr>
          </thead>
          <tbody>
            ${sousCats.length === 0 ? `<tr><td colspan="7" style="text-align:center; padding: 24px; color: var(--ink-soft);">Aucune sous-catégorie déclarée</td></tr>` : sousCats.map((sc, i) => `
              <tr>
                <td class="col-num">${i + 1}</td>
                <td>
                  <div style="font-weight: 500;">${escapeHTML(sc.libelle_sous_categorie)}</div>
                  <div style="font-size: 12px; color: var(--ink-soft); font-family: 'IBM Plex Mono', monospace;">${escapeHTML(sc.code_sous_categorie)}</div>
                </td>
                <td style="font-weight: 500;">${formatNum(sc.surface)}</td>
                <td>${sc.est_chauffee ? '✓' : '—'}</td>
                <td>${sc.est_refroidie ? '✓' : '—'}</td>
                <td>${sc.est_principale ? '<strong style="color: var(--terracotta)">★ Principale</strong>' : '—'}</td>
                <td class="col-actions">
                  <button class="icon-btn" onclick="deleteSousCat('${sc.id}')" title="Supprimer">×</button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>

    <!-- ===== SECTION 4 : IUB ===== -->
    <div class="detail-section">
      <div class="detail-section-header">
        <div class="detail-section-title">4 · Identifiants Uniques Bâtimentaires (${iubs.length})</div>
        <button class="btn btn-secondary btn-sm" onclick="showAddIUB()">+ Ajouter un IUB</button>
      </div>
      <div class="detail-section-body">
        <p style="font-size:13px; color:var(--ink-soft); margin-bottom: 12px;">
          Un IUB par bâtiment composant l'EFA. Les références cadastrales sont récupérables sur Géoportail.
        </p>
        <table class="subtable">
          <thead>
            <tr>
              <th class="col-num">#</th>
              <th>Référence cadastrale</th>
              <th>Dénomination bâtiment</th>
              <th>N° lot</th>
              <th>RNB</th>
              <th class="col-actions"></th>
            </tr>
          </thead>
          <tbody>
            ${iubs.length === 0 ? `<tr><td colspan="6" style="text-align:center; padding: 24px; color: var(--ink-soft);">Aucun IUB déclaré</td></tr>` : iubs.map((iub, i) => `
              <tr>
                <td class="col-num">${i + 1}</td>
                <td style="font-family: 'IBM Plex Mono', monospace; font-size: 12px;">${escapeHTML(iub.ref_cadastrale_complete || '')}</td>
                <td>${escapeHTML(iub.denomination_batiment)}</td>
                <td>${escapeHTML(iub.numero_lot || '')}</td>
                <td style="font-family: 'IBM Plex Mono', monospace; font-size: 12px;">${escapeHTML(iub.identifiant_rnb || '—')}</td>
                <td class="col-actions">
                  <button class="icon-btn" onclick="deleteIUB('${iub.id}')" title="Supprimer">×</button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>

    <!-- ===== SECTION 5 : Année de référence ===== -->
    <div class="detail-section">
      <div class="detail-section-header">
        <div class="detail-section-title">5 · Année de référence</div>
        <button class="btn btn-secondary btn-sm" onclick="saveAnneeRef()">Enregistrer</button>
      </div>
      <div class="detail-section-body">
        <div class="form-grid cols-2">
          <div class="form-field">
            <label>Année de référence (2010-2025)</label>
            <input type="number" id="anneeRefValeur" value="${anneeRef ? anneeRef.annee : 2019}" min="2010" max="2025">
            <div class="form-field-help">L'ADEME recommande 2010-2019 pour les bâtiments existants. Pour les nouveaux : première année de pleine exploitation.</div>
          </div>
          <div class="form-field">
            <label>Mode d'objectif</label>
            <select id="anneeRefMode">
              <option value="auto"${anneeRef && anneeRef.mode_objectif === 'auto' ? ' selected' : ''}>Auto — choisi par OPERAT (recommandé)</option>
              <option value="valeur_relative"${anneeRef && anneeRef.mode_objectif === 'valeur_relative' ? ' selected' : ''}>Valeur relative (-40% en 2030)</option>
              <option value="valeur_absolue"${anneeRef && anneeRef.mode_objectif === 'valeur_absolue' ? ' selected' : ''}>Valeur absolue (Cabs)</option>
            </select>
          </div>
        </div>
      </div>
    </div>

    <!-- ===== SECTION 6 : Consommations ===== -->
    <div class="detail-section">
      <div class="detail-section-header">
        <div class="detail-section-title">6 · Consommations annuelles</div>
        <button class="btn btn-secondary btn-sm" onclick="showAddConso()">+ Ajouter une conso</button>
      </div>
      <div class="detail-section-body">
        <p style="font-size:13px; color:var(--ink-soft); margin-bottom: 12px;">
          Conformément à OPERAT, les consommations sont déclarées en <strong>3 colonnes</strong> :
          <strong>individuelle</strong> (occupant) · <strong>répartie</strong> (propriétaire/syndic) · <strong>communs</strong> (au tantième).
          Valeurs en <strong>kWh PCI</strong>.
        </p>
        ${annees.length === 0 ? `<p style="text-align: center; padding: 24px; color: var(--ink-soft);">Aucune consommation déclarée</p>` :
          annees.map(annee => {
            const consoAnnee = consoByYear[annee];
            const isRef = consoAnnee.some(c => c.est_annee_reference);
            return `
              <div style="margin-bottom: 24px;">
                <h4 style="font-family: 'Fraunces', serif; font-size: 16px; margin-bottom: 8px;">
                  ${annee} ${isRef ? '<span class="badge badge-cas-2" style="margin-left:8px;">Année de référence</span>' : ''}
                </h4>
                <table class="subtable">
                  <thead>
                    <tr>
                      <th>Énergie</th>
                      <th>Type comptage</th>
                      <th>Valeur (kWh PCI)</th>
                      <th>Référence compteur</th>
                      <th class="col-actions"></th>
                    </tr>
                  </thead>
                  <tbody>
                    ${consoAnnee.map(c => `
                      <tr>
                        <td><strong>${energieLabel(c.type_energie)}</strong></td>
                        <td>${compteurLabel(c.type_compteur)}</td>
                        <td style="font-family: 'IBM Plex Mono', monospace;">${formatNum(c.valeur_kwh)}</td>
                        <td style="font-family: 'IBM Plex Mono', monospace; font-size: 12px;">${escapeHTML(c.reference_compteur || '—')}</td>
                        <td class="col-actions">
                          <button class="icon-btn" onclick="deleteConso('${c.id}')" title="Supprimer">×</button>
                        </td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
                <p style="font-size: 12px; color: var(--ink-soft); margin-top: 6px; text-align: right; font-family: 'IBM Plex Mono', monospace;">
                  Total ${annee} : <strong>${formatNum(consoAnnee.reduce((s, c) => s + parseFloat(c.valeur_kwh), 0))} kWh</strong> 
                  · Ratio : <strong>${formatNum(consoAnnee.reduce((s, c) => s + parseFloat(c.valeur_kwh), 0) / (efa.surface_totale || 1))} kWh/m²/an</strong>
                </p>
              </div>
            `;
          }).join('')
        }
      </div>
    </div>

    <!-- ===== ZONE RAPPEL OPERAT ===== -->
    <div class="detail-section" style="background: var(--paper-soft);">
      <div class="detail-section-body">
        <p style="font-size:13px; line-height: 1.7;">
          <strong>📌 Données préparées pour OPERAT.</strong>
          Le calcul d'<strong>ajustement climatique</strong>, le choix de l'<strong>année de référence optimale</strong>,
          la détermination des <strong>objectifs Cabs et Crelat</strong> et la <strong>notation Éco Énergie Tertiaire</strong>
          seront effectués automatiquement par OPERAT après dépôt du fichier CSV.
        </p>
      </div>
    </div>
  `;
}

// ===== SAUVEGARDES =====
async function saveEFA() {
  const efa = state.currentEFA.efa;
  const updates = {
    numero_site: document.getElementById('efaNumero').value,
    nom: document.getElementById('efaNom').value,
    siret: document.getElementById('efaSiret').value || null,
    adresse: document.getElementById('efaAdresse').value,
    code_postal: document.getElementById('efaCP').value,
    ville: document.getElementById('efaVille').value,
    cas_assujettissement: document.getElementById('efaCas').value,
    qualite_assujettissement: document.getElementById('efaQualite').value,
    cadre_reporting_debut: document.getElementById('efaReportingDebut').value,
    cadre_reporting_fin: document.getElementById('efaReportingFin').value,
    type_surface: document.getElementById('efaTypeSurface').value
  };
  try {
    await sbPatch(`efa?id=eq.${efa.id}`, updates);
    toast('Modifications enregistrées', 'success');
    openEFADetail(efa.id);
  } catch (err) {
    toast('Erreur : ' + err.message);
  }
}

async function saveAnneeRef() {
  const efa = state.currentEFA.efa;
  const data = {
    annee: parseInt(document.getElementById('anneeRefValeur').value),
    mode_objectif: document.getElementById('anneeRefMode').value
  };
  try {
    if (state.currentEFA.anneeRef) {
      await sbPatch(`efa_annee_reference?id=eq.${state.currentEFA.anneeRef.id}`, data);
    } else {
      await sbPost('efa_annee_reference', { ...data, efa_id: efa.id });
    }
    toast('Année de référence enregistrée', 'success');
    openEFADetail(efa.id);
  } catch (err) {
    toast('Erreur : ' + err.message);
  }
}

// ===== SOUS-CATEGORIES =====
function showAddSousCat() {
  const select = document.getElementById('newSCCategorie');
  select.innerHTML = '<option value="">— Choisir —</option>' +
    state.categories.map((c, i) => `<option value="${i}">${escapeHTML(c.libelle)}</option>`).join('');
  document.getElementById('newSCSousCategorie').innerHTML = '';
  document.getElementById('newSCSurface').value = '';
  document.getElementById('newSCPrincipale').value = 'false';
  document.getElementById('newSCChauffee').value = 'true';
  document.getElementById('newSCRefroidie').value = 'false';
  openModal('modalSousCat');
}

function loadSousCategoriesForCat() {
  const idx = document.getElementById('newSCCategorie').value;
  const select = document.getElementById('newSCSousCategorie');
  if (idx === '') { select.innerHTML = ''; return; }
  const cat = state.categories[parseInt(idx)];
  select.innerHTML = '<option value="">— Choisir —</option>' +
    cat.sous_categories.map(sc => `<option value="${sc.code}">${escapeHTML(sc.libelle)}</option>`).join('');
}

async function saveSousCategorie() {
  const catIdx = document.getElementById('newSCCategorie').value;
  const code = document.getElementById('newSCSousCategorie').value;
  if (catIdx === '' || !code) { toast('Veuillez sélectionner une catégorie et une sous-catégorie'); return; }
  const cat = state.categories[parseInt(catIdx)];
  const sc = cat.sous_categories.find(s => s.code === code);
  
  const surface = parseFloat(document.getElementById('newSCSurface').value);
  if (!surface || surface <= 0) { toast('Surface invalide'); return; }
  
  const isPrincipale = document.getElementById('newSCPrincipale').value === 'true';
  
  try {
    const data = {
      efa_id: state.currentEFA.efa.id,
      code_sous_categorie: code,
      libelle_sous_categorie: sc.libelle,
      libelle_categorie: cat.libelle,
      surface: surface,
      est_chauffee: document.getElementById('newSCChauffee').value === 'true',
      est_refroidie: document.getElementById('newSCRefroidie').value === 'true',
      est_principale: isPrincipale,
      ordre: state.currentEFA.sousCats.length + 1
    };
    
    // Si on définit comme principale : retirer le flag des autres
    if (isPrincipale) {
      for (const oldSC of state.currentEFA.sousCats.filter(s => s.est_principale)) {
        await sbPatch(`efa_sous_categories?id=eq.${oldSC.id}`, { est_principale: false });
      }
    }
    
    const created = await sbPost('efa_sous_categories', data);
    
    // Update activite_principale_id sur EFA
    if (isPrincipale && created.length) {
      await sbPatch(`efa?id=eq.${state.currentEFA.efa.id}`, { activite_principale_id: created[0].id });
    }
    
    // Recalcul surface totale
    const newSousCats = await sbGet(`efa_sous_categories?efa_id=eq.${state.currentEFA.efa.id}`);
    const totalSurf = newSousCats.reduce((s, sc) => s + parseFloat(sc.surface), 0);
    await sbPatch(`efa?id=eq.${state.currentEFA.efa.id}`, { surface_totale: totalSurf });
    
    closeModal('modalSousCat');
    toast('Sous-catégorie ajoutée', 'success');
    openEFADetail(state.currentEFA.efa.id);
  } catch (err) {
    toast('Erreur : ' + err.message);
  }
}

async function deleteSousCat(id) {
  if (!confirm('Supprimer cette sous-catégorie ?')) return;
  try {
    await sbDelete(`efa_sous_categories?id=eq.${id}`);
    // Recalcul surface
    const newSousCats = await sbGet(`efa_sous_categories?efa_id=eq.${state.currentEFA.efa.id}`);
    const totalSurf = newSousCats.reduce((s, sc) => s + parseFloat(sc.surface), 0);
    await sbPatch(`efa?id=eq.${state.currentEFA.efa.id}`, { surface_totale: totalSurf });
    toast('Supprimée', 'success');
    openEFADetail(state.currentEFA.efa.id);
  } catch (err) {
    toast('Erreur : ' + err.message);
  }
}

// ===== IUB =====
function showAddIUB() {
  document.getElementById('newIUBCadastre').value = '';
  document.getElementById('newIUBDenom').value = '';
  document.getElementById('newIUBLot').value = '';
  document.getElementById('newIUBRNB').value = '';
  openModal('modalIUB');
}

async function saveIUB() {
  const cadastre = document.getElementById('newIUBCadastre').value.trim();
  const denom = document.getElementById('newIUBDenom').value.trim();
  if (!denom) { toast('Dénomination obligatoire'); return; }
  
  try {
    await sbPost('efa_iub', {
      efa_id: state.currentEFA.efa.id,
      ref_cadastrale_complete: cadastre,
      denomination_batiment: denom,
      numero_lot: document.getElementById('newIUBLot').value.trim(),
      identifiant_rnb: document.getElementById('newIUBRNB').value.trim() || null,
      ordre: state.currentEFA.iubs.length + 1
    });
    closeModal('modalIUB');
    toast('IUB ajouté', 'success');
    openEFADetail(state.currentEFA.efa.id);
  } catch (err) {
    toast('Erreur : ' + err.message);
  }
}

async function deleteIUB(id) {
  if (!confirm('Supprimer cet IUB ?')) return;
  await sbDelete(`efa_iub?id=eq.${id}`);
  toast('Supprimé', 'success');
  openEFADetail(state.currentEFA.efa.id);
}

// ===== CONSO =====
function showAddConso() {
  document.getElementById('newConsoAnnee').value = 2024;
  document.getElementById('newConsoIsRef').value = 'false';
  document.getElementById('newConsoEnergie').value = 'electricite';
  document.getElementById('newConsoCompteur').value = 'individuelle';
  document.getElementById('newConsoKwh').value = '';
  document.getElementById('newConsoRefCompteur').value = '';
  openModal('modalConso');
}

async function saveConso() {
  const kwh = parseFloat(document.getElementById('newConsoKwh').value);
  if (!kwh || kwh < 0) { toast('Valeur kWh invalide'); return; }
  
  try {
    await sbPost('efa_consommations', {
      efa_id: state.currentEFA.efa.id,
      annee: parseInt(document.getElementById('newConsoAnnee').value),
      est_annee_reference: document.getElementById('newConsoIsRef').value === 'true',
      type_energie: document.getElementById('newConsoEnergie').value,
      type_compteur: document.getElementById('newConsoCompteur').value,
      valeur_kwh: kwh,
      reference_compteur: document.getElementById('newConsoRefCompteur').value.trim() || null
    });
    closeModal('modalConso');
    toast('Conso ajoutée', 'success');
    openEFADetail(state.currentEFA.efa.id);
  } catch (err) {
    toast('Erreur : ' + err.message);
  }
}

async function deleteConso(id) {
  if (!confirm('Supprimer cette conso ?')) return;
  await sbDelete(`efa_consommations?id=eq.${id}`);
  toast('Supprimée', 'success');
  openEFADetail(state.currentEFA.efa.id);
}

// ===== NOUVELLE EFA =====
async function showNewEFA() {
  const nom = prompt('Nom de la nouvelle EFA :');
  if (!nom) return;
  const numero = 'S' + String(state.efaList.length + 1).padStart(3, '0');
  
  try {
    const created = await sbPost('efa', {
      structure_id: state.structure.id,
      numero_site: numero,
      nom: nom,
      cas_assujettissement: 'cas_1a',
      qualite_assujettissement: 'proprietaire_occupant',
      cadre_reporting_debut: '2024-01-01',
      cadre_reporting_fin: '2024-12-31',
      type_surface: 'SDP'
    });
    toast('EFA créée', 'success');
    if (created && created.length) {
      openEFADetail(created[0].id);
    } else {
      loadEFAList();
    }
  } catch (err) {
    toast('Erreur : ' + err.message);
  }
}

// =====================================================
// ADAPTATEURS D'EXPORT (couche pivot → format)
// =====================================================

// ----- Adaptateur CSV EFA v6.0.1 — CONFORME ADEME -----
// 44 colonnes officielles, codes courts (1A/PROP_OCCUPANT), encodage Windows-1252
// Une ligne PAR IUB (donc multi-lignes pour Cas 3 multi-bâtiments)
// Règle critique : pour multi-IUB, les 25 premiers champs IDENTIQUES sur toutes les lignes d'une même EFA
function adapterCSVEfa_v6_0(structure, efaList, allData) {
  // Format ADEME : {SIREN}_EFA_{JJMMAAAA}.csv
  // Séparateur : ; · Encodage : Windows-1252 (ANSI)
  
  // Les 44 colonnes officielles ADEME (ordre exact)
  const headers = [
    'Reference_operat_EFA',
    'Qualite_assujetti',
    'Cas_assujettissement',
    'Mois_debut_cadre_reporting',
    'Jour_debut_cadre_reporting',
    'Etablissement_sans_SIRET',
    'Type_identifiant_etablissement',
    'Libelle_identifiant_autre_etablissement',
    'Identifiant_etablissement',
    'Type_identifiant_proprietaire_1',
    'Libelle_identifiant_autre_proprietaire_1',
    'Identifiant_proprietaire_1',
    'Debut_propriete_proprietaire_1',
    'Type_identifiant_proprietaire_2',
    'Libelle_identifiant_autre_proprietaire_2',
    'Identifiant_proprietaire_2',
    'Debut_propriete_proprietaire_2',
    'Type_identifiant_occupant',
    'Libelle_identifiant_autre_occupant',
    'Identifiant_occupant',
    'Complement_nom_EFA',
    'Vacance',
    'Denomination_EFA_occupant',
    'Numero_voie_EFA',
    'Code_postal_EFA',
    'Commune_EFA',
    'Complement_adresse_EFA',
    'Type_identifiant_syndicat',
    'Libelle_identifiant_autre_syndicat',
    'Identifiant_syndicat',
    'Type_identifiant_prestataire_mandate',
    'Libelle_identifiant_autre_prestataire_mandate',
    'Identifiant_prestataire_mandate',
    'Prefixe_iub',
    'Section_iub',
    'Numero_parcelle_iub',
    'Denomination_iub',
    'Numero_lot_iub',
    'Ref_OPERAT_EFA_liee_1',
    'Surface_EFA_liee_1',
    'Ref_OPERAT_EFA_liee_2',
    'Surface_EFA_liee_2',
    'Ref_OPERAT_EFA_liee_3',
    'Surface_EFA_liee_3'
  ];
  
  // Mapping des codes longs → codes courts ADEME
  const mapQualite = {
    'Propriétaire occupant': 'PROP_OCCUPANT',
    'Propriétaire non occupant': 'PROP',
    'Propriétaire bailleur': 'PROP',
    'Preneur à bail': 'PRENEUR_BAIL',
    'Locataire': 'PRENEUR_BAIL',
    'Copropriété': 'COPRO'
  };
  
  const mapCas = {
    'Cas 1a': '1A',
    'Cas 1b': '1B',
    'Cas 2': '2',
    'Cas 3': '3'
  };
  
  function shortQualite(q) {
    // Codes courts ADEME (≤ 15 caractères, référentiel officiel)
    if (!q) return 'PROP_OCCUPANT';
    if (q.includes('occupant') && q.toLowerCase().includes('propri')) return 'PROP_OCCUPANT';
    if (q.toLowerCase().includes('bailleur') || q.toLowerCase().includes('non occupant')) return 'PROP';
    if (q.toLowerCase().includes('preneur') || q.toLowerCase().includes('locataire')) return 'PRENEUR_BAIL';
    if (q.toLowerCase().includes('copro')) return 'COPRO';
    return 'PROP_OCCUPANT';
  }
  
  function shortCas(c) {
    if (!c) return '1A';
    const lower = c.toLowerCase();
    if (lower.includes('1a')) return '1A';
    if (lower.includes('1b')) return '1B';
    if (lower.includes('cas 2') || lower.startsWith('2')) return '2';
    if (lower.includes('cas 3') || lower.startsWith('3')) return '3';
    return '1A';
  }
  
  // Format date ADEME : JJ/MM/AAAA (pas ISO 2010-01-01)
  function formatDateADEME(dateStr) {
    if (!dateStr) return '01/01/2010';
    if (dateStr.includes('-')) {
      // Format ISO YYYY-MM-DD → JJ/MM/AAAA
      const [y, m, d] = dateStr.split('-');
      return `${d}/${m}/${y}`;
    }
    if (dateStr.includes('/')) return dateStr;
    return dateStr;
  }
  
  const rows = [headers.join(';')];
  let efaCounter = 1;
  
  for (const efa of efaList) {
    const iubs = allData.iubsByEFA[efa.id] || [];
    
    // Si pas d'IUB renseignée, on en crée une virtuelle pour l'EFA
    const iubsToProcess = iubs.length > 0 ? iubs : [{
      prefixe_iub: '',
      section_iub: '',
      numero_parcelle_iub: '',
      denomination_batiment: efa.nom,
      numero_lot: ''
    }];
    
    // Référence OPERAT EFA : format STRICT ADEME = {SIREN_occupant}_{CP_EFA}_CSV_{NNNNNN}
    // PAS de NIC accolé au SIREN — uniquement le SIREN brut de l'occupant
    const sirenOccupant = structure.identifiant_valeur || '';
    const cp = efa.code_postal || '00000';
    const refEFA = `${sirenOccupant}_${cp}_CSV_${String(efaCounter).padStart(6, '0')}`;
    
    // Cadre de reporting (mois/jour de début)
    const dateDebut = efa.cadre_reporting_debut ? new Date(efa.cadre_reporting_debut) : new Date(2024, 0, 1);
    const moisDebut = dateDebut.getMonth() + 1;
    const jourDebut = dateDebut.getDate();
    
    // Validation SIRET : doit être 14 chiffres exactement
    // Si le SIRET contient une virgule, point, "E" (notation scientifique Excel) → traiter comme absent
    let siretValide = null;
    if (efa.siret) {
      const siretStr = String(efa.siret);
      // Rejeter les SIRET corrompus par Excel (2,193E+13 etc.)
      if (!/[,.eE]/.test(siretStr)) {
        const siretNettoye = siretStr.replace(/[^0-9]/g, '');
        if (siretNettoye.length === 14) {
          siretValide = siretNettoye;
        }
      }
    }
    
    // Etablissement_sans_SIRET = OUI pour collectivités sans SIRET propre OU SIRET corrompu
    const etablissementSansSIRET = siretValide ? 'NON' : 'OUI';
    const typeIdEtablissement = siretValide ? 'SIRET' : 'AUTRE';
    const idEtablissement = siretValide || '';
    const libelleIdAutreEtab = siretValide ? '' : 'Etablissement communal';
    
    // Propriétaire 1 = Structure (commune)
    const typeIdProp1 = 'SIREN';
    const idProp1 = structure.identifiant_valeur || '';
    const libelleIdAutreProp1 = '';
    const debutProp1 = '01/01/2010'; // Format ADEME : JJ/MM/AAAA
    
    // Occupant = Structure (propriétaire occupant)
    const typeIdOccupant = 'SIREN';
    const idOccupant = structure.identifiant_valeur || '';
    const libelleIdAutreOccupant = '';
    
    // Pour chaque IUB de l'EFA, on génère une ligne
    for (const iub of iubsToProcess) {
      const row = [
        refEFA,                                          // 1. Reference_operat_EFA
        shortQualite(efa.qualite_assujettissement),     // 2. Qualite_assujetti
        shortCas(efa.cas_assujettissement),             // 3. Cas_assujettissement
        moisDebut,                                       // 4. Mois_debut_cadre_reporting
        jourDebut,                                       // 5. Jour_debut_cadre_reporting
        etablissementSansSIRET,                          // 6. Etablissement_sans_SIRET
        typeIdEtablissement,                             // 7. Type_identifiant_etablissement
        escapeCSV(libelleIdAutreEtab),                   // 8. Libelle_identifiant_autre_etablissement
        idEtablissement,                                 // 9. Identifiant_etablissement
        typeIdProp1,                                     // 10. Type_identifiant_proprietaire_1
        escapeCSV(libelleIdAutreProp1),                  // 11. Libelle_identifiant_autre_proprietaire_1
        idProp1,                                         // 12. Identifiant_proprietaire_1
        debutProp1,                                      // 13. Debut_propriete_proprietaire_1
        '',                                              // 14. Type_identifiant_proprietaire_2
        '',                                              // 15. Libelle_identifiant_autre_proprietaire_2
        '',                                              // 16. Identifiant_proprietaire_2
        '',                                              // 17. Debut_propriete_proprietaire_2
        typeIdOccupant,                                  // 18. Type_identifiant_occupant
        escapeCSV(libelleIdAutreOccupant),               // 19. Libelle_identifiant_autre_occupant
        idOccupant,                                      // 20. Identifiant_occupant
        escapeCSV(efa.complement_nom || ''),             // 21. Complement_nom_EFA
        'NON',                                           // 22. Vacance (NON par défaut)
        escapeCSV(efa.nom),                              // 23. Denomination_EFA_occupant
        escapeCSV(efa.adresse || ''),                    // 24. Numero_voie_EFA
        efa.code_postal || '',                           // 25. Code_postal_EFA
        escapeCSV(efa.ville || ''),                      // 26. Commune_EFA
        escapeCSV(efa.complement_adresse || ''),         // 27. Complement_adresse_EFA
        '',                                              // 28. Type_identifiant_syndicat
        '',                                              // 29. Libelle_identifiant_autre_syndicat
        '',                                              // 30. Identifiant_syndicat
        '',                                              // 31. Type_identifiant_prestataire_mandate
        '',                                              // 32. Libelle_identifiant_autre_prestataire_mandate
        '',                                              // 33. Identifiant_prestataire_mandate
        iub.prefixe_iub || '000',                        // 34. Prefixe_iub
        iub.section_iub || 'A',                          // 35. Section_iub
        iub.numero_parcelle_iub || '0001',               // 36. Numero_parcelle_iub
        escapeCSV(iub.denomination_batiment || efa.nom), // 37. Denomination_iub
        iub.numero_lot || '1',                           // 38. Numero_lot_iub
        '',                                              // 39. Ref_OPERAT_EFA_liee_1
        '',                                              // 40. Surface_EFA_liee_1
        '',                                              // 41. Ref_OPERAT_EFA_liee_2
        '',                                              // 42. Surface_EFA_liee_2
        '',                                              // 43. Ref_OPERAT_EFA_liee_3
        ''                                               // 44. Surface_EFA_liee_3
      ];
      rows.push(row.join(';'));
    }
    
    efaCounter++;
  }
  
  // Encodage Windows-1252 : on retire le BOM UTF-8 et on convertit
  // Note : la conversion réelle se fait au moment du download via TextEncoder
  return rows.join('\r\n');
}

// ----- Adaptateur CSV Consommations v9.0.1 — CONFORME ADEME -----
// Format ADEME du 8/04/2026, ~60 colonnes
// Structure : 1 ligne par EFA et par année déclarée
// Les consommations sont en colonnes (1 colonne par énergie × type compteur)
function adapterCSVConso_v9_1(structure, efaList, allData, anneeFilter) {
  // 173 colonnes officielles ADEME v9.0.1 (extraites du fichier de description ADEME)
  // 1 ligne PAR sous-catégorie d'activité (pas par EFA)
  const headers = [
    'Ref_operat_efa',
    'Annee_declaree',
    'Date_debut_conso_reference',
    'Categorie_activite_principale',
    'Sous_categorie_activite',
    'Surface_plancher_m2',
    'Date_debut_activite',
    'Date_fin_activite',
    'Chauffage',
    'Refroidissement',
    'Logistique_de_froid',
    'Froid_commercial',
    'Conservation_doc_collections',
    'Vehi_elec_nb_bornes',
    'Vehi_elec_conso_avc_IRVE_kWh',
    'Conso_indi_hors_IRVE_kWh',
    'Conso_indi_gaz_nat_reseaux_kWh',
    'Conso_indi_gaz_nat_liquefie_kg',
    'Conso_indi_gaz_propane_kg',
    'Conso_indi_gaz_propane_m3',
    'Conso_indi_gaz_butane_kg',
    'Conso_indi_gaz_butane_m3',
    'Conso_indi_fioul_domesti_litre',
    'Conso_indi_charbon_agglo_briq_kg',
    'Conso_indi_houille_kg',
    'Conso_indi_bois_plaq_industrie_kg',
    'Conso_indi_bois_plaq_forest_kg',
    'Conso_indi_bois_gran_briq_kg',
    'Conso_indi_bois_buches_stere',
    'Conso_indi_reseau_chaleur_kWh',
    'Conso_indi_reseau_froid_kWh',
    'Conso_indi_gazole_non_routier_litre',
    'Conso_rep_hors_IRVE_kWh',
    'Conso_rep_gaz_nat_reseaux_kWh',
    'Conso_rep_gaz_nat_liquefie_kg',
    'Conso_rep_gaz_propane_kg',
    'Conso_rep_gaz_propane_m3',
    'Conso_rep_gaz_butane_kg',
    'Conso_rep_gaz_butane_m3',
    'Conso_rep_fioul_domesti_litre',
    'Conso_rep_charbon_agglo_briq_kg',
    'Conso_rep_houille_kg',
    'Conso_rep_bois_plaq_industrie_kg',
    'Conso_rep_bois_plaq_forest_kg',
    'Conso_rep_bois_gran_briq_kg',
    'Conso_rep_bois_buches_stere',
    'Conso_rep_reseau_chaleur_kWh',
    'Conso_rep_reseau_froid_kWh',
    'Conso_rep_gazole_non_routier_litre',
    'Conso_com_hors_IRVE_kWh',
    'Conso_com_gaz_nat_reseaux_kWh',
    'Conso_com_gaz_nat_liquefie_kg',
    'Conso_com_gaz_propane_kg',
    'Conso_com_gaz_propane_m3',
    'Conso_com_gaz_butane_kg',
    'Conso_com_gaz_butane_m3',
    'Conso_com_fioul_domesti_litre',
    'Conso_com_charbon_agglo_briq_kg',
    'Conso_com_houille_kg',
    'Conso_com_bois_plaq_industrie_kg',
    'Conso_com_bois_plaq_forest_kg',
    'Conso_com_bois_gran_briq_kg',
    'Conso_com_bois_buches_stere',
    'Conso_com_reseau_chaleur_kWh',
    'Conso_com_reseau_froid_kWh',
    'Conso_com_gazole_non_routier_litre',
    'Station_meteo_efa',
    'Chauffage_conso_elec_kWh',
    'Chauffage_conso_gaz_nat_reseaux_kWh',
    'Chauffage_conso_gaz_nat_liquefie_kg',
    'Chauffage_conso_gaz_propane_kg',
    'Chauffage_conso_gaz_propane_m3',
    'Chauffage_conso_gaz_butane_kg',
    'Chauffage_conso_gaz_butane_m3',
    'Chauffage_conso_fioul_domesti_litre',
    'Chauffage_conso_charbon_agglo_briq_kg',
    'Chauffage_conso_houille_kg',
    'Chauffage_conso_bois_plaq_industrie_kg',
    'Chauffage_conso_bois_plaq_forest_kg',
    'Chauffage_conso_bois_gran_briq_kg',
    'Chauffage_conso_bois_buches_stere',
    'Chauffage_conso_reseau_chaleur_kWh',
    'Chauffage_conso_reseau_froid_kWh',
    'Chauffage_conso_gazole_non_routier_litre',
    'Refroidissement_conso_elec_kWh',
    'Refroidissement_conso_gaz_nat_reseaux_kWh',
    'Refroidissement_conso_gaz_nat_liquefie_kg',
    'Refroidissement_conso_gaz_propane_kg',
    'Refroidissement_conso_gaz_propane_m3',
    'Refroidissement_conso_gaz_butane_kg',
    'Refroidissement_conso_gaz_butane_m3',
    'Refroidissement_conso_fioul_domesti_litre',
    'Refroidissement_conso_charbon_agglo_briq_kg',
    'Refroidissement_conso_houille_kg',
    'Refroidissement_conso_bois_plaq_industrie_kg',
    'Refroidissement_conso_bois_plaq_forest_kg',
    'Refroidissement_conso_bois_gran_briq_kg',
    'Refroidissement_conso_bois_buches_stere',
    'Refroidissement_conso_reseau_chaleur_kWh',
    'Refroidissement_conso_reseau_froid_kWh',
    'Refroidissement_conso_gazole_non_routier_litre',
    'Froid_logist_hauteur_refroidie',
    'Froid_logist_conso_elec_kWh',
    'Froid_logist_conso_gaz_nat_reseaux_kWh',
    'Froid_logist_conso_gaz_nat_liquefie_kg',
    'Froid_logist_conso_gaz_propane_kg',
    'Froid_logist_conso_gaz_propane_m3',
    'Froid_logist_conso_gaz_butane_kg',
    'Froid_logist_conso_gaz_butane_m3',
    'Froid_logist_conso_fioul_domesti_litre',
    'Froid_logist_conso_charbon_agglo_briq_kg',
    'Froid_logist_conso_houille_kg',
    'Froid_logist_conso_bois_plaq_industrie_kg',
    'Froid_logist_conso_bois_plaq_forest_kg',
    'Froid_logist_conso_bois_gran_briq_kg',
    'Froid_logist_conso_bois_buches_stere',
    'Froid_logist_conso_reseau_chaleur_kWh',
    'Froid_logist_conso_reseau_froid_kWh',
    'Froid_logist_conso_gazole_non_routier_litre',
    'Froid_com_conso_elec_kWh',
    'Froid_com_conso_gaz_nat_reseaux_kWh',
    'Froid_com_conso_gaz_nat_liquefie_kg',
    'Froid_com_conso_gaz_propane_kg',
    'Froid_com_conso_gaz_propane_m3',
    'Froid_com_conso_gaz_butane_kg',
    'Froid_com_conso_gaz_butane_m3',
    'Froid_com_conso_fioul_domesti_litre',
    'Froid_com_conso_charbon_agglo_briq_kg',
    'Froid_com_conso_houille_kg',
    'Froid_com_conso_bois_plaq_industrie_kg',
    'Froid_com_conso_bois_plaq_forest_kg',
    'Froid_com_conso_bois_gran_briq_kg',
    'Froid_com_conso_bois_buches_stere',
    'Froid_com_conso_reseau_chaleur_kWh',
    'Froid_com_conso_reseau_froid_kWh',
    'Froid_com_conso_gazole_non_routier_litre',
    'Conservation_doc_conso_elec_kWh',
    'Conservation_doc_conso_gaz_nat_reseaux_kWh',
    'Conservation_doc_conso_gaz_nat_liquefie_kg',
    'Conservation_doc_conso_gaz_propane_kg',
    'Conservation_doc_conso_gaz_propane_m3',
    'Conservation_doc_conso_gaz_butane_kg',
    'Conservation_doc_conso_gaz_butane_m3',
    'Conservation_doc_conso_fioul_domesti_litre',
    'Conservation_doc_conso_charbon_agglo_briq_kg',
    'Conservation_doc_conso_houille_kg',
    'Conservation_doc_conso_bois_plaq_industrie_kg',
    'Conservation_doc_conso_bois_plaq_forest_kg',
    'Conservation_doc_conso_bois_gran_briq_kg',
    'Conservation_doc_conso_bois_buches_stere',
    'Conservation_doc_conso_reseau_chaleur_kWh',
    'Conservation_doc_conso_reseau_froid_kWh',
    'Conservation_doc_conso_gazole_non_routier_litre',
    'Nom_indicateur_1', 'Valeur_indicateur_1',
    'Nom_indicateur_2', 'Valeur_indicateur_2',
    'Nom_indicateur_3', 'Valeur_indicateur_3',
    'Nom_indicateur_4', 'Valeur_indicateur_4',
    'Nom_indicateur_5', 'Valeur_indicateur_5',
    'Nom_indicateur_6', 'Valeur_indicateur_6',
    'Nom_indicateur_7', 'Valeur_indicateur_7',
    'Nom_indicateur_8', 'Valeur_indicateur_8',
    'Nom_indicateur_9', 'Valeur_indicateur_9',
    'Nom_indicateur_10', 'Valeur_indicateur_10'
  ];
  
  const rows = [headers.join(';')];
  let efaCounter = 1;
  
  for (const efa of efaList) {
    const consos = (allData.consosByEFA[efa.id] || [])
      .filter(c => {
        if (anneeFilter === 'reference') return c.est_annee_reference;
        if (anneeFilter && anneeFilter !== 'all') return parseInt(c.annee) === parseInt(anneeFilter);
        return true;
      });
    
    // IMPORTANT : efaCounter doit rester aligné avec adapterCSVEfa_v6_0
    // qui incrémente TOUJOURS, même sans conso. Sinon désync des références _CSV_NNNNNN.
    if (consos.length === 0) { efaCounter++; continue; }
    
    const sousCats = allData.sousCatsByEFA[efa.id] || [];
    const principale = sousCats.find(sc => sc.est_principale) || sousCats[0];
    
    // Référence OPERAT EFA - format ADEME strict
    const sirenOccupant = structure.identifiant_valeur || '';
    const cp = efa.code_postal || '00000';
    const refEFA = `${sirenOccupant}_${cp}_CSV_${String(efaCounter).padStart(6, '0')}`;
    
    // Grouper conso par année
    const consoByAnnee = {};
    for (const c of consos) {
      if (!consoByAnnee[c.annee]) consoByAnnee[c.annee] = [];
      consoByAnnee[c.annee].push(c);
    }
    
    // Une ligne par année × sous-catégorie
    for (const annee in consoByAnnee) {
      const consosAnnee = consoByAnnee[annee];
      const isRef = consosAnnee.some(c => c.est_annee_reference);
      const annneeStr = isRef ? 'REFERENCE' : annee;
      
      // Date début conso référence (format JJ/MM/AAAA)
      const dateDebutRef = isRef ? `01/01/${annee}` : '';
      
      // Calcul des consos par énergie (uniquement Conso_indi pour simplification)
      let elec = 0, gazNatReseaux = 0;
      for (const c of consosAnnee) {
        const val = parseFloat(c.valeur_kwh) || 0;
        const energie = (c.type_energie || '').toLowerCase();
        if (energie.includes('elec')) elec += val;
        else if (energie.includes('gaz')) gazNatReseaux += val;
      }
      
      // Pour chaque sous-catégorie, créer une ligne
      const sousCatsToProcess = sousCats.length > 0 ? sousCats : [{
        code_sous_categorie: 'BUR',
        libelle_categorie: 'Bureaux',
        surface: efa.surface_totale,
        est_chauffee: true,
        est_refroidie: false
      }];
      
      // Ratio pour répartir les conso par sous-catégorie selon leur surface
      const surfaceTotale = sousCatsToProcess.reduce((s, sc) => s + parseFloat(sc.surface || 0), 0) || 1;
      
      let firstSousCat = true;
      for (const sc of sousCatsToProcess) {
        const ratio = parseFloat(sc.surface || 0) / surfaceTotale;
        const elecSC = Math.round(elec * ratio);
        const gazSC = Math.round(gazNatReseaux * ratio);
        
        // Pour multi-sous-cat : Vehi_elec et Conso_indi/rep/com SEULEMENT sur la 1ère ligne
        // car ils doivent être identiques entre toutes les lignes (cf doc ADEME)
        // En pratique on les met sur toutes les lignes mais avec mêmes valeurs totales
        
        const row = new Array(173).fill('');
        
        // Mapping codes courts internes → codes ADEME officiels (CAP/SCAP)
        // Si l'EFA a UNE SEULE sous-cat → on peut utiliser le code "valeur par défaut" (SCAPXX00)
        // Si l'EFA a PLUSIEURS sous-cats → il faut des codes spécifiques (sinon erreur ADEME "activité par défaut + autre activité")
        const isMonoCat = sousCatsToProcess.length <= 1;
        const MAPPING_ADEME = {
          'BUR': { cat: 'CAP04', sub: isMonoCat ? 'SCAP0400' : 'SCAP0401' },     // Bureaux (standards si multi)
          'CUL': { cat: 'CAP0601', sub: isMonoCat ? 'SCAP060100' : 'SCAP060102' }, // Bibliothèque/médiathèque (salle si multi)
          'ENS': { cat: 'CAP0701', sub: isMonoCat ? 'SCAP070100' : 'SCAP070103' }, // Enseignement Primaire (élémentaire si multi)
          'GYM': { cat: 'CAP21', sub: 'SCAP2105' },     // Gymnase (toujours spécifique)
          'PIS': { cat: 'CAP21', sub: 'SCAP2108' },     // Piscine (toujours spécifique)
          'SAN': { cat: 'CAP2002', sub: 'SCAP200204' }, // EHPAD zones de vie
          'PEN': { cat: 'CAP01', sub: 'SCAP0102' },     // Crèche
          'RES': { cat: 'CAP0701', sub: 'SCAP070104' }, // Restauration scolaire = Salle multi-activité/Périscolaire
          'AUT': { cat: 'CAP04', sub: 'SCAP0401' }      // Autre = bureaux par défaut
        };
        
        // Code catégorie principale (depuis sc principale ou défaut BUR)
        const codeCatInterne = principale && principale.code_sous_categorie ? principale.code_sous_categorie : 'BUR';
        const codeCatADEME = (MAPPING_ADEME[codeCatInterne] || MAPPING_ADEME['BUR']).cat;
        
        // Code sous-catégorie ADEME pour CETTE sous-catégorie
        const codeSCInterne = sc.code_sous_categorie || 'BUR';
        // Si la sous-cat actuelle a même code que principale → utiliser le mapping cohérent (catégorie principale)
        // Pour RES dans une ENS : utiliser SCAP070104 (périscolaire) au lieu de SCAP1801 (restau commerciale)
        let codeSCADEME;
        if (codeSCInterne === 'RES' && codeCatInterne === 'ENS') {
          codeSCADEME = 'SCAP070104'; // Restauration scolaire = activité périscolaire
        } else if (codeSCInterne === 'AUT' && codeCatInterne === 'PEN') {
          codeSCADEME = 'SCAP0102';   // Logement annexé à crèche reste mappé crèche
        } else {
          codeSCADEME = (MAPPING_ADEME[codeSCInterne] || MAPPING_ADEME['BUR']).sub;
        }
        
        row[0] = refEFA;                                        // 1. Ref_operat_efa
        row[1] = annneeStr;                                     // 2. Annee_declaree
        row[2] = dateDebutRef;                                  // 3. Date_debut_conso_reference
        row[3] = codeCatADEME;                                  // 4. Categorie_activite_principale (CAP04, CAP0701...)
        row[4] = codeSCADEME;                                   // 5. Sous_categorie_activite (SCAP0401, SCAP070100...)
        row[5] = parseFloat(sc.surface || 0).toFixed(0);        // 6. Surface_plancher_m2
        row[6] = '01/01/2024';                                  // 7. Date_debut_activite (lié à Sous_categorie)
        row[7] = '31/12/2024';                                  // 8. Date_fin_activite (lié à Sous_categorie)
        row[8] = sc.est_chauffee ? 'OUI' : 'NON';               // 9. Chauffage
        row[9] = sc.est_refroidie ? 'OUI' : 'NON';              // 10. Refroidissement
        row[10] = 'NON';                                        // 11. Logistique_de_froid
        row[11] = 'NON';                                        // 12. Froid_commercial
        row[12] = 'NON';                                        // 13. Conservation_doc_collections
        row[13] = '0';                                          // 14. Vehi_elec_nb_bornes
        row[14] = '0';                                          // 15. Vehi_elec_conso_avc_IRVE_kWh
        // Conso_indi (16-32) — TOTAUX EFA, identiques sur toutes les lignes
        // OPERAT exige que les "champs liés à la déclaration de consommations" soient
        // identiques à la 1ère ligne (cf. erreur n°2 du rapport de rejet)
        row[15] = elec.toFixed(0);                              // 16. Conso_indi_hors_IRVE_kWh
        row[16] = gazNatReseaux.toFixed(0);                     // 17. Conso_indi_gaz_nat_reseaux_kWh
        // 17-31 → 0 (autres énergies)
        for (let i = 17; i <= 31; i++) row[i] = '0';
        // Conso_rep (33-49) → 0
        for (let i = 32; i <= 48; i++) row[i] = '0';
        // Conso_com (50-66) → 0
        for (let i = 49; i <= 65; i++) row[i] = '0';
        row[66] = '75114001';                                   // 67. Station_meteo_efa (Paris-Montsouris code ADEME)
        // Chauffage_conso (68-84), Refroidissement (85-101), Froid_logist (102-119), 
        // Froid_com (120-136), Conservation_doc (137-153) → tous 0 par défaut
        for (let i = 67; i <= 152; i++) row[i] = '0';
        // Indicateurs (154-173) → vides
        for (let i = 153; i <= 172; i++) row[i] = '';
        
        rows.push(row.map(v => escapeCSV(v)).join(';'));
        firstSousCat = false;
      }
    }
    
    efaCounter++;
  }
  
  return rows.join('\r\n');
}


function escapeCSV(s) {
  if (s === null || s === undefined) return '';
  s = String(s);
  // Nettoyer caractères interdits par OPERAT (parenthèses, +, etc.)
  // OPERAT n'autorise que : alphanumériques, espace, et [ \ ] / - _ . : ,
  s = s.replace(/[()+@&!?*=<>{}|"';#$%^~`]/g, ' ').replace(/\s+/g, ' ').trim();
  if (s.includes(';') || s.includes('"') || s.includes('\n')) {
    return '"' + s.replace(/"/g, '""') + '"';
  }
  return s;
}

function downloadFile(content, filename, encoding) {
  // UTF-8 avec BOM : compatible Excel ET OPERAT (qui attend UTF-8)
  // Le BOM \ufeff fait qu'Excel détecte correctement les accents
  const blob = new Blob(['\ufeff' + content], { type: 'text/csv;charset=utf-8' });
  
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function formatDateForFilename() {
  const d = new Date();
  return String(d.getDate()).padStart(2, '0') +
         String(d.getMonth() + 1).padStart(2, '0') +
         d.getFullYear();
}

// ===== EXPORTS =====

// Liste des IDs d'EFA actuellement sélectionnées (cochées dans la liste)
// Si vide → aucune sélection chargée → on prend toutes les EFA par défaut
let selectedEfaIds = new Set();
let allEfaCache = []; // Cache des EFA chargées pour le rendu de la liste

async function renderEfaSelection() {
  try {
    if (!state.structure) {
      toast('Sélectionnez d\'abord une structure', 'error');
      return;
    }
    
    const efaList = await sbGet(`efa?structure_id=eq.${state.structure.id}&order=numero_site`);
    allEfaCache = efaList;
    
    // Par défaut, toutes les EFA sont sélectionnées
    if (selectedEfaIds.size === 0) {
      efaList.forEach(e => selectedEfaIds.add(e.id));
    }
    
    const container = document.getElementById('efaSelectionList');
    if (!container) return;
    
    if (efaList.length === 0) {
      container.innerHTML = '<p style="color: var(--ink-soft); padding: 12px;">Aucune EFA dans cette structure. Créez-en une depuis l\'onglet "Patrimoine".</p>';
      updateEfaSelectionStats();
      return;
    }
    
    let html = '';
    for (const efa of efaList) {
      const cas = efa.cas_assujettissement || '?';
      const surf = efa.surface_totale || 0;
      const checked = selectedEfaIds.has(efa.id) ? 'checked' : '';
      html += `
        <label class="efa-select-row" data-search="${(efa.numero_site + ' ' + (efa.nom || '') + ' ' + cas).toLowerCase()}" 
               style="display: flex; align-items: center; gap: 10px; padding: 8px 10px; border-bottom: 1px solid var(--border); cursor: pointer;">
          <input type="checkbox" ${checked} 
                 data-efa-id="${efa.id}" 
                 onchange="toggleEfaSelection('${efa.id}', this.checked)"
                 style="cursor: pointer;">
          <span style="font-family: 'IBM Plex Mono', monospace; font-size: 12px; min-width: 60px; color: var(--ink-soft);">
            ${efa.numero_site || ''}
          </span>
          <span style="flex: 1; font-size: 14px;">
            ${escapeHtml(efa.nom || 'Sans nom')}
          </span>
          <span style="font-size: 12px; color: var(--ink-soft); min-width: 80px; text-align: right;">
            ${surf.toLocaleString('fr-FR')} m²
          </span>
          <span style="font-size: 11px; padding: 2px 8px; background: var(--paper-soft); border-radius: 12px; min-width: 60px; text-align: center;">
            ${cas}
          </span>
        </label>
      `;
    }
    container.innerHTML = html;
    updateEfaSelectionStats();
  } catch (err) {
    toast('Erreur chargement liste EFA : ' + err.message, 'error');
  }
}

function toggleEfaSelection(efaId, isChecked) {
  if (isChecked) selectedEfaIds.add(efaId);
  else selectedEfaIds.delete(efaId);
  updateEfaSelectionStats();
}

function toggleAllEfaSelection(selectAll) {
  selectedEfaIds.clear();
  if (selectAll) {
    allEfaCache.forEach(e => selectedEfaIds.add(e.id));
  }
  // Mettre à jour les checkboxes
  document.querySelectorAll('#efaSelectionList input[type="checkbox"]').forEach(cb => {
    cb.checked = selectAll;
  });
  updateEfaSelectionStats();
}

function filterEfaSelection() {
  const q = (document.getElementById('efaFilterInput').value || '').toLowerCase().trim();
  document.querySelectorAll('#efaSelectionList .efa-select-row').forEach(row => {
    const searchData = row.getAttribute('data-search') || '';
    row.style.display = !q || searchData.includes(q) ? 'flex' : 'none';
  });
}

function updateEfaSelectionStats() {
  const stats = document.getElementById('efaSelectionStats');
  if (!stats) return;
  const total = allEfaCache.length;
  const selected = selectedEfaIds.size;
  let surfaceSel = 0;
  for (const efa of allEfaCache) {
    if (selectedEfaIds.has(efa.id)) surfaceSel += parseFloat(efa.surface_totale || 0);
  }
  stats.innerHTML = `<strong>${selected}</strong> EFA sélectionnées sur ${total} · Surface cumulée : <strong>${surfaceSel.toLocaleString('fr-FR')} m²</strong>`;
}

function escapeHtml(s) {
  if (s === null || s === undefined) return '';
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

async function exportEFA() {
  try {
    if (!state.structure) {
      toast('Aucune structure sélectionnée', 'error');
      return;
    }
    
    toast('Préparation du fichier…');
    
    // Charger toutes les EFA de la structure
    let efaList = await sbGet(`efa?structure_id=eq.${state.structure.id}&order=numero_site`);
    
    // Filtrer selon la sélection si elle existe
    if (selectedEfaIds.size > 0) {
      efaList = efaList.filter(e => selectedEfaIds.has(e.id));
    }
    
    if (efaList.length === 0) {
      toast('Aucune EFA sélectionnée', 'error');
      return;
    }
    
    const efaIds = efaList.map(e => '"' + e.id + '"').join(',');
    const allSousCats = await sbGet(`efa_sous_categories?efa_id=in.(${efaIds})`);
    const allIubs = await sbGet(`efa_iub?efa_id=in.(${efaIds})`);
    const allAnneesRef = await sbGet(`efa_annee_reference?efa_id=in.(${efaIds})`);
    
    const allData = {
      sousCatsByEFA: groupBy(allSousCats, 'efa_id'),
      iubsByEFA: groupBy(allIubs, 'efa_id'),
      anneeRefByEFA: keyBy(allAnneesRef, 'efa_id')
    };
    
    const csv = adapterCSVEfa_v6_0(state.structure, efaList, allData);
    
    // Nom du fichier strict ADEME : {SIREN}_EFA_{JJMMAAAA}.csv (sans suffixe)
    const totalEfa = allEfaCache.length || efaList.length;
    const isPartial = selectedEfaIds.size > 0 && selectedEfaIds.size < totalEfa;
    const filename = `${state.structure.identifiant_valeur}_EFA_${formatDateForFilename()}.csv`;
    
    downloadFile(csv, filename, 'windows-1252'); // Encodage ADEME requis
    const partialMsg = isPartial ? ` (export partiel : ${efaList.length}/${totalEfa})` : '';
    toast(`CSV EFA conforme ADEME téléchargé : ${filename}${partialMsg}`, 'success');
  } catch (err) {
    toast('Erreur export : ' + err.message, 'error');
  }
}

async function exportConso() {
  try {
    if (!state.structure) {
      toast('Aucune structure sélectionnée', 'error');
      return;
    }
    
    const annee = document.getElementById('exportAnnee').value;
    toast('Préparation du fichier…');
    
    // Charger toutes les EFA de la structure
    let efaList = await sbGet(`efa?structure_id=eq.${state.structure.id}&order=numero_site`);
    
    // Filtrer selon la sélection si elle existe
    if (selectedEfaIds.size > 0) {
      efaList = efaList.filter(e => selectedEfaIds.has(e.id));
    }
    
    if (efaList.length === 0) {
      toast('Aucune EFA sélectionnée', 'error');
      return;
    }
    
    const efaIds = efaList.map(e => '"' + e.id + '"').join(',');
    const allConsos = await sbGet(`efa_consommations?efa_id=in.(${efaIds})`);
    const allSousCats = await sbGet(`efa_sous_categories?efa_id=in.(${efaIds})`);
    const allAnneesRef = await sbGet(`efa_annee_reference?efa_id=in.(${efaIds})`);
    
    const allData = {
      consosByEFA: groupBy(allConsos, 'efa_id'),
      sousCatsByEFA: groupBy(allSousCats, 'efa_id'),
      anneeRefByEFA: keyBy(allAnneesRef, 'efa_id')
    };
    
    // Avertissement si EFA sans conso pour l'année demandée (cause de "sites manquants" dans rapport OPERAT)
    const efaSansConso = efaList.filter(efa => {
      const consos = (allData.consosByEFA[efa.id] || []).filter(c => {
        if (annee === 'reference') return c.est_annee_reference;
        if (annee && annee !== 'all') return parseInt(c.annee) === parseInt(annee);
        return true;
      });
      return consos.length === 0;
    });
    if (efaSansConso.length > 0) {
      const noms = efaSansConso.map(e => `${e.numero_site || '?'} ${e.nom || ''}`).join(', ');
      console.warn(`[Decretio] ${efaSansConso.length} EFA sans conso pour ${annee} : ${noms}`);
      toast(`⚠️ ${efaSansConso.length} EFA sans conso ignorée(s) : ${noms.substring(0, 120)}${noms.length > 120 ? '…' : ''}`, 'error');
    }
    
    const csv = adapterCSVConso_v9_1(state.structure, efaList, allData, annee);
    
    // Nom du fichier strict ADEME (sans suffixe)
    const totalEfa = allEfaCache.length || efaList.length;
    const isPartial = selectedEfaIds.size > 0 && selectedEfaIds.size < totalEfa;
    const anneeStr = annee === 'reference' ? 'REFERENCE' : (annee === 'all' ? 'TOUTES' : annee);
    const filename = `${state.structure.identifiant_valeur}_CONSOMMATIONS_${anneeStr}_${formatDateForFilename()}.csv`;
    
    downloadFile(csv, filename, 'windows-1252'); // Encodage ADEME requis
    const partialMsg = isPartial ? ` (export partiel : ${efaList.length}/${totalEfa})` : '';
    toast(`CSV Conso conforme ADEME téléchargé : ${filename}${partialMsg}`, 'success');
  } catch (err) {
    toast('Erreur export : ' + err.message, 'error');
  }
}

function groupBy(arr, key) {
  return arr.reduce((acc, item) => {
    const k = item[key];
    if (!acc[k]) acc[k] = [];
    acc[k].push(item);
    return acc;
  }, {});
}

function keyBy(arr, key) {
  return arr.reduce((acc, item) => {
    acc[item[key]] = item;
    return acc;
  }, {});
}

// ===== INIT =====
init();
