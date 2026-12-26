const API = '/api';
let token = null;
let currentTech = null;
let currentView = 'overview';
let reports = [];
let selectedIds = new Set();
let currentPage = 1;
let pageLimit = 50;
let filters = { status: '', priority: '', search: '' };
let detailReportId = null;

// Labels
const statusLabels = { received: 'Reçue', processing: 'En cours', assigned: 'Assignée', resolved: 'Résolue' };
const statusColors = { received: 'badge-received', processing: 'badge-processing', assigned: 'badge-assigned', resolved: 'badge-resolved' };
const priorityLabels = { Haute: 'Haute', Moyenne: 'Moyenne', Normale: 'Normale' };
const priorityColors = { Haute: 'badge-priority-high', Moyenne: 'badge-priority-medium', Normale: 'badge-priority-low' };
const statusOrder = ['received', 'processing', 'assigned', 'resolved'];

// Keys
const THEME_KEY = 'pannelink_theme';
const TOKEN_KEY = 'pannelink_token';
const TECH_KEY = 'pannelink_tech';

// Lazy DOM getters
function $ (id) { return document.getElementById(id); }

// Init
function init() {
  const savedTheme = localStorage.getItem(THEME_KEY);
  if (savedTheme) document.documentElement.setAttribute('data-theme', savedTheme);

  const saved = localStorage.getItem(TOKEN_KEY);
  const savedTech = localStorage.getItem(TECH_KEY);
  if (saved && savedTech) {
    token = saved;
    try { currentTech = JSON.parse(savedTech); } catch (e) { currentTech = null; }
    if (currentTech) showDashboard();
  }
  setupLogin();
  setupNav();
  setupSearchFilters();
  setupBulk();
  setupGlobal();
  setupTheme();
  setupLogout();
}

// ---------- Auth ----------
function setupLogin() {
  const input = $('techId');
  const btn = $('btnLogin');
  if (!input || !btn) return;
  btn.addEventListener('click', async () => {
    const id = input.value.trim();
    if (!id) { showToast('Veuillez entrer un ID technicien', 'error'); return; }
    btn.disabled = true;
    btn.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="21" y1="12" x2="3" y2="12"></line><line x1="21" y1="6" x2="3" y2="6"></line><line x1="21" y1="18" x2="3" y2="18"></line></svg> Chargement...';
    try {
      const res = await fetch(`${API}/auth/login`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id })
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Identifiant technicien invalide');
      }
      const data = await res.json();
      token = data.token;
      currentTech = data.tech;
      localStorage.setItem(TOKEN_KEY, token);
      localStorage.setItem(TECH_KEY, JSON.stringify(currentTech));
      showDashboard();
    } catch (e) {
      showToast(e.message, 'error');
      btn.disabled = false;
      btn.innerHTML = '<svg class="btn-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="8.5" cy="7" r="4"></circle><line x1="18" y1="8" x2="23" y2="8"></line></svg> Se connecter';
    }
  });
  input.addEventListener('keypress', (e) => { if (e.key === 'Enter') btn.click(); });
}

function showDashboard() {
  try {
    $('loginScreen').classList.remove('active');
    $('dashboardLayout').classList.remove('hidden');
    const name = currentTech.name;
    const role = currentTech.role;
    const avatar = currentTech.avatar;
    const els = ['userName','userRole','userAvatar','userNameTop','userRoleTop','userAvatarTop'];
    els.forEach(id => { const el = $(id); if (el) el.textContent = (id === 'userAvatar' || id === 'userAvatarTop') ? avatar : (id === 'userRole' || id === 'userRoleTop') ? role : name; });
    router('overview');
  } catch (e) {
    console.error('showDashboard error:', e);
    showToast('Erreur affichage tableau de bord: ' + e.message, 'error');
  }
}

function logout() {
  token = null; currentTech = null;
  localStorage.removeItem(TOKEN_KEY); localStorage.removeItem(TECH_KEY);
  $('dashboardLayout').classList.add('hidden');
  $('loginScreen').classList.add('active');
  if ($('techId')) $('techId').value = '';
}

// ---------- Navigation ----------
function setupNav() {
  document.querySelectorAll('.nav-item').forEach(item => {
    item.addEventListener('click', () => router(item.dataset.view));
  });
}

function router(view) {
  try {
    currentView = view;
    document.querySelectorAll('.nav-item').forEach(n => n.classList.toggle('active', n.dataset.view === view));
    ['overview','reports','assignments','technicians'].forEach(v => {
      const el = $(`view${v.charAt(0).toUpperCase() + v.slice(1)}`);
      if (el) el.classList.add('hidden');
    });
    const el = $(`view${view.charAt(0).toUpperCase() + view.slice(1)}`);
    if (el) el.classList.remove('hidden');
    const titles = {
      overview: ['Vue d\'ensemble', 'Gérez vos signalements et interventions'],
      reports: ['Signalements', 'Liste complète des signalements clients'],
      assignments: ['Assignations', 'Gérez l assignation des techniciens'],
      technicians: ['Équipe technique', 'Membres du support technique']
    };
    if ($('pageTitle')) $('pageTitle').textContent = titles[view][0];
    if ($('pageSubtitle')) $('pageSubtitle').textContent = titles[view][1];
    if (view === 'overview') loadOverview();
    if (view === 'reports') loadReports();
    if (view === 'assignments') loadAssignments();
    if (view === 'technicians') loadTechnicians();
  } catch (e) {
    console.error('router error:', e);
    showToast('Erreur navigation: ' + e.message, 'error');
  }
}

// ---------- API helper ----------
async function api(path, opts = {}) {
  const headers = { 'Content-Type': 'application/json', ...opts.headers };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const res = await fetch(`${API}${path}`, { ...opts, headers });
  if (res.status === 401) { logout(); throw new Error('Session expirée'); }
  return res;
}

// Check if running through server
if (window.location.protocol === 'file:') {
  const warning = document.createElement('div');
  warning.style.cssText = 'position:fixed;top:0;left:0;right:0;background:#ef4444;color:#fff;padding:16px;text-align:center;z-index:9999;font-weight:700;';
  warning.textContent = '⚠️ Ouvrez le dashboard via le serveur : http://localhost:5000/dashboard (ne pas ouvrir le fichier directement)';
  document.body.insertBefore(warning, document.body.firstChild);
}

// ---------- Overview ----------
async function loadOverview() {
  try {
    const res = await api('/dashboard/stats');
    const data = await res.json();
    setText('statTotal', data.total || 0);
    setText('statReceived', countBy(data.byStatus, 'received'));
    setText('statProcessing', countBy(data.byStatus, 'processing'));
    setText('statResolved', countBy(data.byStatus, 'resolved'));
    setText('navBadgeOverview', data.total || 0);
    setText('navBadgeReports', data.total || 0);
    renderRecent(data.recent || []);
    renderCharts(data.byStatus, data.byPriority, data.byCategory);
  } catch (e) { console.error(e); showToast('Erreur chargement statistiques', 'error'); }
}

function countBy(arr, key) { const f = arr.find(a => a._id === key); return f ? f.count : 0; }

function setText(id, val) { const el = $(id); if (el) el.textContent = val; }

function renderRecent(list) {
  const tb = $('recentTableBody');
  if (!tb) return;
  tb.innerHTML = '';
  if (!list || list.length === 0) {
    tb.innerHTML = `<tr><td colspan="6" style="text-align:center;padding:32px;color:var(--text-muted)">Aucun signalement récent.</td></tr>`;
    return;
  }
  list.forEach(r => {
    tb.innerHTML += `
      <tr>
        <td><strong class="font-mono">${escapeHtml(r.id)}</strong></td>
        <td>${escapeHtml(r.fullName || '-')}</td>
        <td>${escapeHtml(r.serviceType || '-')}</td>
        <td><span class="badge ${statusColors[r.status]}">${statusLabels[r.status] || r.status}</span></td>
        <td><span class="badge ${priorityColors[r.priority]}">${priorityLabels[r.priority] || r.priority}</span></td>
        <td><button class="btn btn-sm btn-ghost" onclick="app.openDetail('${escapeHtml(r.id)}')">Voir</button></td>
      </tr>`;
  });
}

// ---------- Canvas Donut Charts ----------
function drawDonut(canvasId, values, colors, labels) {
  const cvs = $(canvasId);
  if (!cvs) return;
  const ctx = cvs.getContext('2d');
  const size = 300;
  cvs.width = size; cvs.height = size;
  const center = size / 2;
  const radius = size / 2 - 20;
  const total = values.reduce((a, b) => a + b, 0) || 1;
  let start = -Math.PI / 2;
  ctx.clearRect(0, 0, size, size);
  values.forEach((v, i) => {
    const slice = (v / total) * 2 * Math.PI;
    ctx.beginPath();
    ctx.arc(center, center, radius, start, start + slice);
    ctx.lineTo(center, center);
    ctx.closePath();
    ctx.fillStyle = colors[i] || '#94a3b8';
    ctx.fill();
    start += slice;
  });
  // center hole
  ctx.beginPath();
  ctx.arc(center, center, radius * 0.62, 0, 2 * Math.PI);
  ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--surface').trim();
  ctx.fill();
  // center text
  ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--text').trim();
  ctx.font = 'bold 20px -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(total, center, center);
  ctx.font = '12px -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, sans-serif';
  ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--text-muted').trim();
  ctx.fillText('Total', center, center + 24);
}

function renderCharts(byStatus, byPriority, byCategory) {
  const statusMap = { received: 0, processing: 0, assigned: 0, resolved: 0 };
  (byStatus || []).forEach(a => { if (statusMap.hasOwnProperty(a._id)) statusMap[a._id] = a.count; });
  const priorityMap = { Haute: 0, Moyenne: 0, Normale: 0 };
  (byPriority || []).forEach(a => { if (priorityMap.hasOwnProperty(a._id)) priorityMap[a._id] = a.count; });
  drawDonut('statusChart',
    [statusMap.received, statusMap.processing, statusMap.assigned, statusMap.resolved],
    ['#f59e0b', '#3b82f6', '#f59e0b', '#10b981'],
    statusOrder.map(s => statusLabels[s]));
  drawDonut('priorityChart',
    [priorityMap.Haute, priorityMap.Moyenne, priorityMap.Normale],
    ['#ef4444', '#f59e0b', '#10b981'],
    ['Haute', 'Moyenne', 'Normale']);
}

// ---------- Reports ----------
async function loadReports(page = 1) {
  currentPage = page;
  try {
    const qs = new URLSearchParams({ status: filters.status, priority: filters.priority, search: filters.search, sort: 'createdAt', order: 'desc', page, limit: pageLimit });
    const res = await api(`/reports?${qs}`);
    const data = await res.json();
    reports = data.reports;
    renderReports(data.reports, data.total, data.page, data.limit);
    setText('navBadgeReports', data.total);
  } catch (e) { console.error(e); showToast('Erreur chargement signalements', 'error'); }
}

function renderReports(list, total, page, limit) {
  const tb = $('reportsTableBody');
  if (!tb) return;
  tb.innerHTML = '';
  selectedIds.clear();
  const cbAll = $('selectAll');
  if (cbAll) cbAll.checked = false;
  updateBulkUI();
  if (!list || list.length === 0) {
    tb.innerHTML = `<tr><td colspan="13" style="text-align:center;padding:32px;color:var(--text-muted)">Aucun signalement trouvé.</td></tr>`;
    renderPagination(total, page, limit);
    return;
  }
  list.forEach(r => {
    const sel = selectedIds.has(r.id);
    tb.innerHTML += `
      <tr class="${sel ? 'selected' : ''}">
        <td><input type="checkbox" class="row-checkbox" value="${escapeHtml(r.id)}" ${sel ? 'checked' : ''}></td>
        <td><strong class="font-mono">${escapeHtml(r.id)}</strong></td>
        <td>${escapeHtml(r.fullName || '-')}</td>
        <td>${escapeHtml(r.mobile || '-')}</td>
        <td>${escapeHtml(r.landline || '-')}</td>
        <td>${escapeHtml(r.serviceType || '-')}</td>
        <td>${escapeHtml(r.problem || '-')}</td>
        <td>${escapeHtml(r.address || '-')}</td>
        <td><span class="badge ${statusColors[r.status]}">${statusLabels[r.status] || r.status}</span></td>
        <td><span class="badge ${priorityColors[r.priority]}">${priorityLabels[r.priority] || r.priority}</span></td>
        <td>${escapeHtml(r.assignedTo || '-')}</td>
        <td>${formatDate(r.createdAt)}</td>
        <td><button class="btn btn-sm btn-ghost" onclick="app.openDetail('${escapeHtml(r.id)}')">Détail</button></td>
      </tr>`;
  });
  setupRowCheckboxes();
  renderPagination(total, page, limit);
}

function setupRowCheckboxes() {
  document.querySelectorAll('.row-checkbox').forEach(cb => {
    cb.addEventListener('change', () => {
      const id = cb.value;
      if (cb.checked) selectedIds.add(id); else selectedIds.delete(id);
      updateBulkUI();
      renderReports(reports, reports.length, currentPage, pageLimit);
    });
  });
}

function updateBulkUI() {
  const ba = $('bulkActions');
  const bc = $('bulkCount');
  if (ba) ba.classList.toggle('hidden', selectedIds.size === 0);
  if (bc) bc.textContent = `${selectedIds.size} sélectionné${selectedIds.size > 1 ? 's' : ''}`;
}

function renderPagination(total, page, limit) {
  const el = $('pagination');
  if (!el) return;
  const pages = Math.ceil(total / limit);
  el.innerHTML = '';
  for (let i = 1; i <= pages; i++) {
    const btn = document.createElement('button');
    btn.textContent = i;
    btn.className = i === page ? 'active' : '';
    btn.addEventListener('click', () => loadReports(i));
    el.appendChild(btn);
  }
}

// Search / Filters
function setupSearchFilters() {
  const search = $('reportSearch');
  const sf = $('statusFilter');
  const pf = $('priorityFilter');
  if (search) search.addEventListener('input', (e) => { filters.search = e.target.value.toLowerCase(); loadReports(1); });
  if (sf) sf.addEventListener('change', (e) => { filters.status = e.target.value; loadReports(1); });
  if (pf) pf.addEventListener('change', (e) => { filters.priority = e.target.value; loadReports(1); });
  if ($('btnRefreshPage')) $('btnRefreshPage').addEventListener('click', () => loadReports(currentPage));
  if ($('btnExportPage')) $('btnExportPage').addEventListener('click', () => { window.location = `${API}/reports/export`; });
}

// Bulk
function setupBulk() {
  const all = $('selectAll');
  if (all) all.addEventListener('change', (e) => {
    const checked = e.target.checked;
    reports.forEach(r => { if (checked) selectedIds.add(r.id); else selectedIds.delete(r.id); });
    renderReports(reports, reports.length, currentPage, pageLimit);
    updateBulkUI();
  });
  if ($('btnBulkApply')) $('btnBulkApply').addEventListener('click', async () => {
    const bs = $('bulkStatus');
    if (!bs || !bs.value) { showToast('Sélectionnez un statut', 'error'); return; }
    try {
      await api('/reports/bulk', { method: 'POST', body: JSON.stringify({ ids: Array.from(selectedIds), status: bs.value }) });
      showToast(`Statut mis à jour pour ${selectedIds.size} signalement(s)`, 'success');
      bs.value = '';
      selectedIds.clear();
      updateBulkUI();
      loadReports(currentPage);
      if (currentView === 'overview') loadOverview();
    } catch (e) { showToast('Erreur mise à jour en lot', 'error'); }
  });
  if ($('btnBulkCancel')) $('btnBulkCancel').addEventListener('click', () => { selectedIds.clear(); renderReports(reports, reports.length, currentPage, pageLimit); updateBulkUI(); });
  if ($('btnBulkDelete')) $('btnBulkDelete').addEventListener('click', async () => {
    if (!confirm(`Supprimer ${selectedIds.size} signalement(s) sélectionné(s) ?`)) return;
    for (const id of selectedIds) {
      try { await api(`/reports/${id}`, { method: 'DELETE' }); } catch (e) {}
    }
    selectedIds.clear();
    updateBulkUI();
    loadReports(currentPage);
    if (currentView === 'overview') loadOverview();
    showToast('Signalement(s) supprimé(s)', 'success');
  });
}

// Assignments
async function loadAssignments() {
  try {
    const res = await api('/reports?status=received&limit=100');
    const unassigned = (await res.json()).reports.filter(r => !r.assignedTo);
    const res2 = await api('/reports?status=processing&limit=100');
    const processing = (await res2.json()).reports.filter(r => r.assignedTo);
    renderUnassigned(unassigned);
    renderAssigned(processing);
  } catch (e) { console.error(e); }
}

function renderUnassigned(list) {
  const el = $('unassignedList');
  if (!el) return;
  el.innerHTML = '';
  if (!list.length) { el.innerHTML = '<div class="empty-state"><svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 12h-4l-3 9L9 3l-3 9H2"></path></svg><h3>Tout est assigné</h3><p style="font-size:13px;color:var(--text-muted)">Aucun signalement en attente d assignation.</p></div>'; return; }
  list.forEach(r => {
    el.innerHTML += `
      <div style="display:flex;justify-content:space-between;align-items:center;padding:16px;border:1px solid var(--border);border-radius:var(--radius-sm);background:var(--surface)">
        <div>
          <div class="font-mono" style="font-weight:700">${escapeHtml(r.id)}</div>
          <div style="font-size:13px;color:var(--text-secondary)">${escapeHtml(r.fullName)} • ${escapeHtml(r.mobile)}</div>
          <div style="font-size:12px;color:var(--text-muted);margin-top:4px">${escapeHtml(r.problem)}</div>
        </div>
        <button class="btn btn-sm btn-primary" onclick="app.assignQuick('${escapeHtml(r.id)}')">Assigner</button>
      </div>`;
  });
}

function renderAssigned(list) {
  const el = $('assignedList');
  if (!el) return;
  el.innerHTML = '';
  if (!list.length) { el.innerHTML = '<div class="empty-state"><svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path></svg><h3>Aucune assignation active</h3><p style="font-size:13px;color:var(--text-muted)">Tous les signalements en cours sont assignés.</p></div>'; return; }
  list.forEach(r => {
    el.innerHTML += `
      <div style="display:flex;justify-content:space-between;align-items:center;padding:16px;border:1px solid var(--border);border-radius:var(--radius-sm);background:var(--surface)">
        <div>
          <div class="font-mono" style="font-weight:700">${escapeHtml(r.id)}</div>
          <div style="font-size:13px;color:var(--text-secondary)">${escapeHtml(r.fullName)} • ${escapeHtml(r.assignedTo || '-')}</div>
          <div style="font-size:12px;color:var(--text-muted);margin-top:4px">${escapeHtml(r.problem)}</div>
        </div>
        <button class="btn btn-sm btn-ghost" onclick="app.openDetail('${escapeHtml(r.id)}')">Détail</button>
      </div>`;
  });
}

async function assignQuick(id) {
  try {
    await api(`/reports/${id}/assign`, { method: 'PATCH', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ technicianId: currentTech.id }) });
    showToast(`Assigné à ${currentTech.name}`, 'success');
    loadReports(currentPage);
    loadAssignments();
    if (currentView === 'overview') loadOverview();
  } catch (e) { showToast('Erreur assignation', 'error'); }
}

// Technicians
async function loadTechnicians() {
  try {
    const res = await api('/technicians');
    const techs = await res.json();
    renderTechnicians(techs);
  } catch (e) { console.error(e); }
}
function renderTechnicians(list) {
  const el = $('techniciansGrid');
  if (!el) return;
  el.innerHTML = '';
  list.forEach(t => {
    const isMe = t.id === currentTech.id;
    el.innerHTML += `
      <div class="tech-card">
        <div style="display:flex;align-items:center;gap:16px">
          <div class="avatar">${t.avatar}</div>
          <div>
            <h4 style="font-size:16px;font-weight:800;color:var(--navy)">${escapeHtml(t.name)}</h4>
            <div style="font-size:13px;color:var(--text-secondary)">${escapeHtml(t.role)}</div>
            <div style="font-size:12px;color:var(--text-muted);margin-top:4px">${escapeHtml(t.email)}</div>
          </div>
        </div>
        <div style="margin-left:auto;text-align:right">
          <div style="font-size:12px;font-weight:700;color:var(--text-muted);text-transform:uppercase">ID: ${t.id}</div>
          <div style="font-size:11px;color:${isMe ? 'var(--royal)' : 'var(--text-muted)'}">${isMe ? 'Vous' : ''}</div>
        </div>
      </div>`;
  });
}

// Detail Modal
async function openDetail(id) {
  detailReportId = id;
  try {
    const res = await api(`/reports/${id}`);
    const r = await res.json();
    setText('dId', r.id);
    setText('dFullName', r.fullName);
    setText('dMobile', r.mobile);
    setText('dLandline', r.landline);
    setText('dServiceType', r.serviceType);
    setText('dProblem', r.problem);
    setText('dAddress', r.address);
    setText('dWilaya', r.wilaya);
    setText('dCommune', r.commune);
    setText('dPriority', priorityLabels[r.priority] || r.priority);
    setText('dAssigned', r.assignedTo || 'Non assigné');
    setText('dCreatedAt', formatDate(r.createdAt));
    setText('dDescription', r.description || '—');
    const ds = $('dStatus');
    if (ds) {
      ds.textContent = statusLabels[r.status] || r.status;
      ds.className = `badge ${statusColors[r.status]}`;
    }
    const sc = $('dStatusContainer');
    // status select
    const sel = $('dStatusSelect');
    if (sel) sel.innerHTML = statusOrder.map(s => `<option value="${s}" ${s === r.status ? 'selected' : ''}>${statusLabels[s]}</option>`).join('');
    renderTimeline(r.history || []);
    renderNotes(r.notes || []);
    $('detailModal').style.display = 'block';
  } catch (e) { showToast('Erreur chargement détail', 'error'); }
}

function closeDetailModal() { $('detailModal').style.display = 'none'; detailReportId = null; }

function renderTimeline(history) {
  const tl = $('dTimeline');
  if (!tl) return;
  tl.innerHTML = '';
  statusOrder.forEach((s) => {
    const entry = history.find(h => h.status === s);
    const time = entry ? new Date(entry.time) : null;
    const item = document.createElement('div');
    item.className = 'timeline-item';
    item.innerHTML = `
      <div class="timeline-content">
        <div class="timeline-status">${statusLabels[s]}</div>
        <div class="timeline-time">${time ? time.toLocaleString('fr-FR', {day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}) : '—'}</div>
      </div>`;
    tl.appendChild(item);
  });
}

function renderNotes(notes) {
  const el = $('dNotes');
  if (!el) return;
  el.innerHTML = '';
  if (!notes.length) { el.innerHTML = '<div style="color:var(--text-muted);font-size:13px;padding:10px">Aucune note interne.</div>'; return; }
  notes.forEach(n => {
    el.innerHTML += `
      <div class="note-item">
        <div>
          <div class="note-text">${escapeHtml(n.text)}</div>
          <div class="note-meta">${escapeHtml(n.author)} • ${new Date(n.time).toLocaleString('fr-FR')}</div>
        </div>
      </div>`;
  });
}

async function addNote() {
  const el = $('newNote');
  const text = el.value.trim();
  if (!text) return;
  try {
    await api(`/reports/${detailReportId}/notes`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ note: text }) });
    el.value = '';
    await openDetail(detailReportId);
    showToast('Note ajoutée', 'success');
  } catch (e) { showToast('Erreur ajout note', 'error'); }
}

async function updateDetailStatus() {
  const sel = $('dStatusSelect');
  const status = sel.value;
  try {
    await api(`/reports/${detailReportId}/status`, { method: 'PATCH', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ status }) });
    showToast('Statut mis à jour', 'success');
    await openDetail(detailReportId);
    loadReports(currentPage);
    if (currentView === 'overview') loadOverview();
    if (currentView === 'assignments') loadAssignments();
  } catch (e) { showToast('Erreur mise à jour statut', 'error'); }
}

// Theme
function setupTheme() {
  const btn = $('btnTheme');
  if (btn) btn.addEventListener('click', () => {
    const html = document.documentElement;
    const current = html.getAttribute('data-theme');
    const next = current === 'dark' ? null : 'dark';
    html.setAttribute('data-theme', next);
    localStorage.setItem(THEME_KEY, next || '');
  });
}

// Global
function setupGlobal() {
  window.addEventListener('click', (e) => { if (e.target === $('detailModal')) closeDetailModal(); });
}

function setupLogout() {
  for (const id of ['btnLogout','btnLogoutTop','btnLogoutSidebar']) {
    const el = $(id);
    if (el) el.addEventListener('click', logout);
  }
}

function showToast(msg, type = 'success') {
  let t = $('toast');
  if (!t) {
    t = document.createElement('div');
    t.id = 'toast';
    t.className = 'toast';
    document.body.appendChild(t);
  }
  t.textContent = msg;
  t.className = `toast ${type} show`;
  setTimeout(() => { t.classList.remove('show'); }, 3000);
}

function escapeHtml(t) { if (t == null) return ''; const d = document.createElement('div'); d.textContent = String(t); return d.innerHTML; }
function formatDate(iso) { if (!iso) return '-'; return new Date(iso).toLocaleString('fr-FR', {day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'}); }

window.app = { openDetail, closeDetailModal, addNote, updateDetailStatus, assignQuick, router };

// Run init immediately (handles both deferred and immediate script loading)
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
