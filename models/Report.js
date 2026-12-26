const mongoose = require('mongoose');

const historyItemSchema = new mongoose.Schema({
  status: { type: String, required: true },
  time: { type: Date, required: true }
}, { _id: false });

const noteSchema = new mongoose.Schema({
  text: { type: String, required: true },
  author: { type: String, required: true },
  authorId: { type: String, required: true },
  time: { type: Date, default: Date.now }
}, { _id: false });

const reportSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  category: { type: String, required: true },
  serviceType: { type: String, required: true },
  problem: { type: String, required: true },
  fullName: { type: String, required: true },
  mobile: { type: String, required: true },
  landline: { type: String, required: true },
  wilaya: { type: String, required: true },
  commune: { type: String, required: true },
  address: { type: String, required: true },
  description: { type: String, default: '' },
  status: { type: String, default: 'processing' },
  priority: { type: String, default: 'Moyenne' },
  assignedTo: { type: String, default: null },
  createdAt: { type: Date, default: Date.now },
  history: [historyItemSchema],
  notes: [noteSchema]
});

module.exports = mongoose.model('Report', reportSchema);
