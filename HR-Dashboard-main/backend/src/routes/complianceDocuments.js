// Agreement attachments for Irrigation Compliance/Agreements records.
const express = require('express');
const { pool } = require('../db');
const { canView, canEdit, canCreate, canAccessCompany } = require('../config/roles');
const { authenticate } = require('../middleware/auth');

const router = express.Router();
const COMPANY = 'Automat Irrigation';
const MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED_EXTENSIONS = /\.(pdf|jpg|jpeg|png|webp|doc|docx)$/i;

const parseId = (value) => {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
};

const canAttach = (role) => canEdit(role, 'Compliances/Agreements') || canCreate(role, 'Compliances/Agreements');

const cleanFileName = (raw) => {
  let name = 'agreement';
  try { name = decodeURIComponent(String(raw || '')) || name; } catch { /* keep default */ }
  return name.replace(/[\\/\r\n"]/g, '_').trim().slice(0, 150) || 'agreement';
};

const mimeForFileName = (name) => {
  if (/\.pdf$/i.test(name)) return 'application/pdf';
  if (/\.jpe?g$/i.test(name)) return 'image/jpeg';
  if (/\.png$/i.test(name)) return 'image/png';
  if (/\.webp$/i.test(name)) return 'image/webp';
  if (/\.docx$/i.test(name)) return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  if (/\.doc$/i.test(name)) return 'application/msword';
  return 'application/octet-stream';
};

async function loadRecord(id) {
  const { rows } = await pool.query(
    'SELECT id, company, compliance_name FROM compliances_agreements WHERE id = $1',
    [id]
  );
  return rows[0] || null;
}

async function checkAccess(req, res, record) {
  if (!record) {
    res.status(404).json({ error: 'Compliance record not found' });
    return false;
  }
  if (record.company !== COMPANY || !canAccessCompany(req.user, COMPANY)) {
    res.status(403).json({ error: 'Agreement uploads are available only for Irrigation records you can access' });
    return false;
  }
  return true;
}

async function audit(user, action, record, fileName = '') {
  const detail = `${action} agreement ${record.compliance_name || `#${record.id}`}${fileName ? `: ${fileName}` : ''}`;
  await pool.query(
    'INSERT INTO audit_log (user_name, role, module, action, detail, company) VALUES ($1,$2,$3,$4,$5,$6)',
    [user.name, user.role, 'compliances', 'Updated', detail, COMPANY]
  );
}

router.get('/documents', authenticate, async (req, res) => {
  if (!canView(req.user.role, 'Compliances/Agreements')) return res.status(403).json({ error: 'Not permitted to view this module' });
  if (!canAccessCompany(req.user, COMPANY)) return res.status(403).json({ error: 'Not permitted to access Irrigation' });
  try {
    const { rows } = await pool.query(
      `SELECT d.compliance_id, d.file_name, d.file_size, d.uploaded_at
       FROM compliance_agreement_documents d
       JOIN compliances_agreements c ON c.id = d.compliance_id
       WHERE c.company = $1`,
      [COMPANY]
    );
    res.json({ documents: rows.map((row) => ({
      recordId: row.compliance_id,
      fileName: row.file_name,
      fileSize: row.file_size,
      uploadedAt: row.uploaded_at,
    })) });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to load agreement files' });
  }
});

router.get('/:id/document', authenticate, async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid compliance record' });
  if (!canView(req.user.role, 'Compliances/Agreements')) return res.status(403).json({ error: 'Not permitted to view this module' });
  try {
    const record = await loadRecord(id);
    if (!await checkAccess(req, res, record)) return;
    const { rows } = await pool.query(
      'SELECT file_name, content FROM compliance_agreement_documents WHERE compliance_id = $1',
      [id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'No agreement file is attached to this record' });
    res.setHeader('Content-Type', mimeForFileName(rows[0].file_name));
    res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(rows[0].file_name)}`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(rows[0].content);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to load the agreement file' });
  }
});

router.put('/:id/document', authenticate, express.raw({ type: () => true, limit: '10mb' }), async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid compliance record' });
  if (!canAttach(req.user.role)) return res.status(403).json({ error: 'Not permitted to attach agreement files here' });
  try {
    const record = await loadRecord(id);
    if (!await checkAccess(req, res, record)) return;
    const body = req.body;
    if (!Buffer.isBuffer(body) || body.length === 0) return res.status(400).json({ error: 'Choose a file to upload' });
    if (body.length > MAX_BYTES) return res.status(413).json({ error: 'The file must be 10 MB or smaller' });
    const fileName = cleanFileName(req.get('x-file-name'));
    if (!ALLOWED_EXTENSIONS.test(fileName)) {
      return res.status(400).json({ error: 'Allowed file types: PDF, JPG, PNG, WEBP, DOC, DOCX' });
    }
    await pool.query(
      `INSERT INTO compliance_agreement_documents (compliance_id, file_name, file_size, content, uploaded_by, uploaded_at)
       VALUES ($1, $2, $3, $4, $5, now())
       ON CONFLICT (compliance_id) DO UPDATE
         SET file_name = EXCLUDED.file_name, file_size = EXCLUDED.file_size,
             content = EXCLUDED.content, uploaded_by = EXCLUDED.uploaded_by, uploaded_at = now()`,
      [id, fileName, body.length, body, req.user.name]
    );
    await audit(req.user, 'Attached', record, fileName);
    res.json({ success: true, document: { recordId: id, fileName, fileSize: body.length } });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to save the agreement file' });
  }
});

router.delete('/:id/document', authenticate, async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Invalid compliance record' });
  if (!canAttach(req.user.role)) return res.status(403).json({ error: 'Not permitted to remove agreement files here' });
  try {
    const record = await loadRecord(id);
    if (!await checkAccess(req, res, record)) return;
    const result = await pool.query('DELETE FROM compliance_agreement_documents WHERE compliance_id = $1', [id]);
    if (result.rowCount) await audit(req.user, 'Removed file from', record);
    res.json({ success: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to remove the agreement file' });
  }
});

module.exports = router;
