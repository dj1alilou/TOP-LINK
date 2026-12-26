const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const path = require('path');
require('dotenv').config();

const Report = require('./models/Report');

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

// In-memory technician auth
const technicians = new Map();
technicians.set('tech1', { id: 'tech1', name: 'Ahmed Technician', role: 'Senior Technician', avatar: 'AT', email: 'ahmed@pannelink.dz' });
technicians.set('tech2', { id: 'tech2', name: 'Sarah Engineer', role: 'Network Engineer', avatar: 'SE', email: 'sarah@pannelink.dz' });
technicians.set('tech3', { id: 'tech3', name: 'Karim Support', role: 'Support Specialist', avatar: 'KS', email: 'karim@pannelink.dz' });

// Serve static frontend files
app.use(express.static(path.join(__dirname)));

// ==================== AUTH ====================
app.post('/api/auth/login', (req, res) => {
  const { id } = req.body;
  if (!id) return res.status(401).json({ error: 'Identifiant technicien invalide' });
  const normalized = String(id).trim().toLowerCase();
  const tech = technicians.get(normalized);
  if (!tech) return res.status(401).json({ error: 'Identifiant technicien invalide' });
  res.json({ token: tech.id, tech });
});

app.get('/api/auth/me', (req, res) => {
  const token = req.headers['authorization'];
  if (!token || !technicians.has(token.replace('Bearer ', ''))) {
    return res.status(401).json({ error: 'Non autorisé' });
  }
  res.json(technicians.get(token.replace('Bearer ', '')));
});

// ==================== REPORTS ====================
app.post('/api/reports', async (req, res) => {
  try {
    const {
      id, category, serviceType, problem, fullName, mobile, landline,
      wilaya, commune, address, description, status, priority, history
    } = req.body;

    const required = ['id','category','serviceType','problem','fullName','mobile','landline','wilaya','commune','address'];
    for (const f of required) {
      if (!req.body[f]) return res.status(400).json({ error: `Champ manquant: ${f}` });
    }

    const report = new Report({
      id, category, serviceType, problem, fullName, mobile, landline,
      wilaya, commune, address, description, status, priority,
      history: history || [], assignedTo: null, notes: []
    });

    await report.save();
    res.status(201).json(report);
  } catch (err) {
    console.error('Create report error:', err);
    res.status(500).json({ error: 'Échec de création du signalement' });
  }
});

// ==================== EXPORT ====================
app.get('/api/reports/export', async (req, res) => {
  try {
    const reports = await Report.find().sort({ createdAt: -1 });
    const headers = ['ID','Client','Mobile','Fixe','Service','Problème','Adresse','Statut','Priorité','Wilaya','Commune','Créé le'];
    const rows = reports.map(r => [r.id,r.fullName,r.mobile,r.landline,r.serviceType,r.problem,r.address,r.status,r.priority,r.wilaya,r.commune,new Date(r.createdAt).toLocaleDateString('fr-FR')]);
    let csv = headers.join(',') + '\n';
    rows.forEach(row => csv += row.map(v => `"${String(v).replace(/"/g,'""')}"`).join(',') + '\n');
    res.setHeader('Content-Type','text/csv; charset=utf-8');
    res.setHeader('Content-Disposition','attachment; filename=rapports-pannelink.csv');
    res.send('\uFEFF' + csv);
  } catch (err) {
    res.status(500).json({ error: 'Échec d export' });
  }
});

app.get('/api/reports/:trackingId', async (req, res) => {
  try {
    const report = await Report.findOne({ id: req.params.trackingId });
    if (!report) return res.status(404).json({ error: 'Signalement non trouvé' });
    res.json(report);
  } catch (err) {
    res.status(500).json({ error: 'Échec de récupération' });
  }
});

app.get('/api/reports', async (req, res) => {
  try {
    const { status, priority, search, sort = 'createdAt', order = 'desc', page = 1, limit = 50 } = req.query;
    const query = {};
    if (status) query.status = status;
    if (priority) query.priority = priority;
    if (search) {
      query.$or = [
        { id: new RegExp(search, 'i') },
        { fullName: new RegExp(search, 'i') },
        { mobile: new RegExp(search, 'i') },
        { problem: new RegExp(search, 'i') }
      ];
    }
    const sortObj = { [sort]: order === 'asc' ? 1 : -1 };
    const reports = await Report.find(query).sort(sortObj).limit(parseInt(limit)).skip((parseInt(page)-1)*parseInt(limit));
    const total = await Report.countDocuments(query);
    res.json({ reports, total, page: parseInt(page), limit: parseInt(limit) });
  } catch (err) {
    res.status(500).json({ error: 'Échec de listage' });
  }
});

app.patch('/api/reports/:trackingId/status', async (req, res) => {
  try {
    const { status } = req.body;
    const valid = ['received','processing','assigned','resolved'];
    if (!status || !valid.includes(status)) return res.status(400).json({ error: 'Statut invalide' });
    const report = await Report.findOneAndUpdate(
      { id: req.params.trackingId },
      { status, $push: { history: { status, time: new Date() } } },
      { new: true }
    );
    if (!report) return res.status(404).json({ error: 'Signalement non trouvé' });
    res.json(report);
  } catch (err) {
    res.status(500).json({ error: 'Échec de mise à jour du statut' });
  }
});

// Auth middleware
function auth(req, res, next) {
  const token = req.headers['authorization'];
  if (!token || !technicians.has(token.replace('Bearer ', ''))) return res.status(401).json({ error: 'Non autorisé' });
  req.tech = technicians.get(token.replace('Bearer ', ''));
  next();
}

app.patch('/api/reports/:trackingId/assign', auth, async (req, res) => {
  try {
    const { technicianId } = req.body;
    const report = await Report.findOneAndUpdate(
      { id: req.params.trackingId },
      { assignedTo: technicianId },
      { new: true }
    );
    if (!report) return res.status(404).json({ error: 'Signalement non trouvé' });
    res.json(report);
  } catch (err) {
    res.status(500).json({ error: 'Échec d assignation' });
  }
});

app.post('/api/reports/:trackingId/notes', auth, async (req, res) => {
  try {
    const { note } = req.body;
    if (!note) return res.status(400).json({ error: 'Note requise' });
    const report = await Report.findOneAndUpdate(
      { id: req.params.trackingId },
      { $push: { notes: { text: note, author: req.tech.name, authorId: req.tech.id, time: new Date() } } },
      { new: true }
    );
    if (!report) return res.status(404).json({ error: 'Signalement non trouvé' });
    res.json(report);
  } catch (err) {
    res.status(500).json({ error: 'Échec d ajout de note' });
  }
});

app.post('/api/reports/bulk', auth, async (req, res) => {
  try {
    const { ids, status, technicianId } = req.body;
    if (!ids || !Array.isArray(ids) || ids.length === 0) return res.status(400).json({ error: 'Aucun ID' });
    const update = {};
    if (status) { update.status = status; update.$push = { history: { status, time: new Date() } }; }
    if (technicianId) update.assignedTo = technicianId;
    const result = await Report.updateMany({ id: { $in: ids } }, update);
    res.json({ modifiedCount: result.modifiedCount });
  } catch (err) {
    res.status(500).json({ error: 'Échec mise à jour en lot' });
  }
});

app.delete('/api/reports/:trackingId', auth, async (req, res) => {
  try {
    const result = await Report.deleteOne({ id: req.params.trackingId });
    if (result.deletedCount === 0) return res.status(404).json({ error: 'Non trouvé' });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Échec de suppression' });
  }
});

// ==================== DASHBOARD STATS ====================
app.get('/api/dashboard/stats', async (req, res) => {
  try {
    const total = await Report.countDocuments();
    const byStatus = await Report.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]);
    const byPriority = await Report.aggregate([{ $group: { _id: '$priority', count: { $sum: 1 } } }]);
    const byCategory = await Report.aggregate([{ $group: { _id: '$category', count: { $sum: 1 } } }]);
    const recent = await Report.find().sort({ createdAt: -1 }).limit(10);
    res.json({ total, byStatus, byPriority, byCategory, recent });
  } catch (err) {
    res.status(500).json({ error: 'Échec des stats' });
  }
});

// ==================== TECHNICIANS ====================
app.get('/api/technicians', auth, (req, res) => {
  res.json(Array.from(technicians.values()));
});

// ==================== ROUTES ====================
app.get('/dashboard', (req, res) => {
  res.sendFile(path.join(__dirname, 'dashboard.html'));
});

app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api')) return next();
  res.sendFile(path.join(__dirname, 'index.html'));
});

mongoose.connect(process.env.MONGO_URI)
  .then(() => {
    console.log('MongoDB connected');
    app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
  })
  .catch(err => console.error('MongoDB error:', err));

module.exports = app;
