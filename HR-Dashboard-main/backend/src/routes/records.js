// Generic CRUD + audit logging for every HR MIS module.
// Columns come only from the static MODULES config (never from client input),
// so building SQL with template strings for column/table names here is safe.
const express = require('express');
const bcrypt = require('bcryptjs');
const { pool } = require('../db');
const { MODULES } = require('../config/modules');
const { parseNumericInput } = require('../numeric');
const {
  canView,
  canCreate,
  canEdit,
  canDelete,
  canAccessCompany,
  getRoleCompanies,
  setUserCompanyAccess,
  ensureRoleForDesignation,
  canonicalRoleName,
  ALL_COMPANY_IDS,
  ASSIGNABLE_ROLES,
} = require('../config/roles');
const { authenticate } = require('../middleware/auth');

const router = express.Router();
router.use(authenticate);

function permissionModuleKey(moduleKey) {
  if (moduleKey === 'dailyManpower') return 'manpower';
  if (moduleKey === 'compliances') return 'Compliances/Agreements';
  return moduleKey;
}

// The frontend module key 'Compliances/Agreements' maps to the backend
// 'compliances' module config (DB table: compliances).
function backendModuleKey(moduleKey) {
  return moduleKey === 'Compliances/Agreements' ? 'compliances' : moduleKey;
}

const PERIOD_DATE_EXPRESSIONS = {
  manpower: "COALESCE(entry_date, to_date(NULLIF(month, ''), 'YYYY-MM'))",
  dailyManpower: 'date',
  recruitment: "to_date(NULLIF(month, ''), 'YYYY-MM')",
  recruitmentAnalysis: 'mrf_date',
  hiring: "COALESCE(date_of_joining, to_date(NULLIF(month, ''), 'YYYY-MM'))",
  separation: "COALESCE(last_working_day, to_date(NULLIF(month, ''), 'YYYY-MM'))",
  attendance: "to_date(NULLIF(month, ''), 'YYYY-MM')",
  electricity: "to_date(NULLIF(month, ''), 'YYYY-MM')",
  canteen: "to_date(NULLIF(month, ''), 'YYYY-MM')",
  healthcheck: 'date_of_usage',
  engagement: 'date',
  training: 'training_date',
  retirement: 'COALESCE(last_working_day, retirement_date)',
};


function columnsFor(moduleKey, conf) {
  if (moduleKey === 'usersmgmt') {
    return conf.columns;
  }

  // Prevent duplicate company columns
  const columns = conf.columns.filter(
    (column) => column.db !== 'company'
  );

  return [
    ...columns,
    { js: 'company', db: 'company', type: 'text' }
  ];
}

function isCompanyScoped(moduleKey) {
  return moduleKey !== 'usersmgmt';
}

function canReadCompany(user, company) {
  return ALL_COMPANY_IDS.includes(company) && canAccessCompany(user, company);
}

function canManageRecordCompany(user, company) {
  return (user.role === 'Administrator' && (company === null || company === undefined || company === '')) ||
    canReadCompany(user, company);
}

function normalizeValue(val, type, unit) {
  if (val === undefined || val === null || val === '') return null;
  if (type === 'jsonb') return JSON.stringify(Array.isArray(val) ? val : []);
  if (type === 'number' || type === 'decimal') {
    return parseNumericInput(val, unit);
  }
  return val;
}

function importDatabaseError(error) {
  if (error.code === '23505') return 'A record with that unique value already exists.';
  if (error.code === '23502') return `A required value is missing${error.column ? ` (${error.column})` : ''}.`;
  if (error.code === '23503') return `A referenced value is invalid${error.column ? ` (${error.column})` : ''}.`;
  if (error.code === '23514') return `A database validation rule rejected this row${error.constraint ? ` (${error.constraint})` : ''}.`;
  if (error.code === '22P02') return `A value has the wrong format${error.column ? ` (${error.column})` : ''}.`;
  if (error.code === '22003') return `A number is outside the allowed range${error.column ? ` (${error.column})` : ''}.`;
  if (error.code === '22007' || error.code === '22008') return 'The date is invalid or outside the supported range.';
  return `The database rejected this row${error.code ? ` (${error.code})` : ''}.`;
}

function decimalFieldError(moduleKey, conf, body) {
  for (const column of conf.columns) {
    if (!['number', 'decimal'].includes(column.type)) continue;
    const value = body[column.js];
    if (value === undefined || value === null || value === '') continue;
    const normalized = parseNumericInput(value, column.unit);
    if (normalized === null) return `${column.js}: Enter a valid number (for example, 120000 or 1.2 lakh).`;
    if (moduleKey === 'attendance' && column.type === 'decimal' && Math.abs(normalized) > 99999999.99) {
      return `${column.js}: Must be between -99999999.99 and 99999999.99.`;
    }
  }
  return null;
}

function bodyForModule(moduleKey, body) {
  if (moduleKey !== 'usersmgmt') return body;
  const designation = String(body.designation || '').trim();
  const designationRole = canonicalRoleName(designation || body.role);
  const isSystemAdministrator = designationRole === 'SYSTEM ADMINISTRATOR';
  const role = body.role === 'Administrator' || isSystemAdministrator
    ? 'Administrator'
    : designationRole;
  return {
    ...body,
    designation: designation ? (isSystemAdministrator ? 'System Administrator' : designationRole) : body.designation,
    role,
  };
}

function companyAccessForUser(body) {
  const requested = Array.isArray(body.companiesAccess) ? body.companiesAccess : [];
  const companies = [...new Set([body.company, ...requested].filter(Boolean))];
  return companies.filter((company) => ALL_COMPANY_IDS.includes(company));
}

function toJsRow(dbRow, columns) {
  const out = { id: dbRow.id };

  columns.forEach((c) => {
    out[c.js] = dbRow[c.db];
  });

  if (columns.some((column) => column.js === 'companiesAccess')) {
    const assigned = Array.isArray(out.companiesAccess) ? out.companiesAccess : [];
    out.companiesAccess = assigned.filter((company) => company !== out.company);
  }

  if (dbRow.date_of_birth) {
    const dob = new Date(dbRow.date_of_birth);
    const today = new Date();

    let age = today.getFullYear() - dob.getFullYear();

    const monthDiff = today.getMonth() - dob.getMonth();

    if (
      monthDiff < 0 ||
      (monthDiff === 0 && today.getDate() < dob.getDate())
    ) {
      age--;
    }

    out.age = age;
    out.ageAsOnDate = today.toISOString().split('T')[0];
  } else {
    out.age = null;
    out.ageAsOnDate = null;
  }

  return out;
}

// Richer summary for Create/Delete: up to 3 non-empty fields, not just one.
function summarize(dbRow, columns) {
  const parts = [];
  for (const c of columns) {
    const val = dbRow[c.db];
    if (val !== null && val !== undefined && val !== '') {
      parts.push(`${c.js}: ${val}`);
      if (parts.length === 3) break;
    }
  }
  return parts.length ? parts.join(', ') : `#${dbRow.id}`;
}

// For Update: exactly which fields changed, old value -> new value.
function diffDetail(oldRow, newRow, columns) {
  const changes = [];
  columns.forEach((c) => {
    const oldVal = oldRow[c.db];
    const newVal = newRow[c.db];
    const oldStr = oldVal === null || oldVal === undefined || oldVal === '' ? '—' : String(oldVal);
    const newStr = newVal === null || newVal === undefined || newVal === '' ? '—' : String(newVal);
    if (oldStr !== newStr) changes.push(`${c.js}: ${oldStr} \u2192 ${newStr}`);
  });
  return changes.length ? changes.join('; ') : 'No field changes';
}

async function logAudit(client, { user, moduleKey, action, detail, company = null }) {
  await client.query(
    'INSERT INTO audit_log (user_name, role, module, action, detail, company) VALUES ($1,$2,$3,$4,$5,$6)',
    [user.name, user.role, moduleKey, action, detail, company]
  );
}

router.get('/:module', async (req, res) => {
  const moduleKey = backendModuleKey(req.params.module);
  const conf = MODULES[moduleKey];
  if (!conf) return res.status(404).json({ error: 'Unknown module' });
  if (!canView(req.user.role, permissionModuleKey(moduleKey))) return res.status(403).json({ error: 'Not permitted to view this module' });
  try {
    const requestedCompany = typeof req.query.company === 'string' ? req.query.company : '';
    if (requestedCompany && !ALL_COMPANY_IDS.includes(requestedCompany)) {
      return res.status(400).json({ error: 'Invalid company' });
    }
    if (requestedCompany && !canAccessCompany(req.user, requestedCompany)) {
      return res.status(403).json({ error: 'Not permitted to access this company' });
    }
    const accessibleCompanies = getRoleCompanies(req.user);
    const companyIds = requestedCompany ? [requestedCompany] : accessibleCompanies;
    const companyFilter = isCompanyScoped(moduleKey) &&
      (Boolean(requestedCompany) || accessibleCompanies.length < ALL_COMPANY_IDS.length);
    const periodMonth = typeof req.query.periodMonth === 'string' ? req.query.periodMonth : '';
    const periodYear = typeof req.query.periodYear === 'string' ? req.query.periodYear : '';
    if (periodMonth && !/^\d{4}-(0[1-9]|1[0-2])$/.test(periodMonth)) {
      return res.status(400).json({ error: 'Invalid period month' });
    }
    if (periodYear && !/^(20\d{2}|2100)$/.test(periodYear)) {
      return res.status(400).json({ error: 'Invalid financial year' });
    }
    if (periodMonth && periodYear) {
      return res.status(400).json({ error: 'Choose a month or financial year, not both' });
    }

    const queryValues = [];
    const conditions = [];
    if (companyFilter) {
      queryValues.push(companyIds);
      conditions.push(`company = ANY($${queryValues.length}::text[])`);
    }
    const periodDateExpression = PERIOD_DATE_EXPRESSIONS[moduleKey];
    if (periodDateExpression && (periodMonth || periodYear)) {
      queryValues.push(periodMonth ? `${periodMonth}-01` : Number(periodYear));
      const parameter = `$${queryValues.length}`;
      conditions.push(periodMonth
        ? `(${periodDateExpression}) >= ${parameter}::date AND (${periodDateExpression}) < (${parameter}::date + INTERVAL '1 month')`
        : `(${periodDateExpression}) >= make_date(${parameter}::int, 4, 1) AND (${periodDateExpression}) < make_date(${parameter}::int + 1, 4, 1)`);
    }
    const where = conditions.length ? ` WHERE ${conditions.join(' AND ')}` : '';

    if (req.query.summary === 'true' && ['hiring', 'separation', 'recruitmentAnalysis'].includes(moduleKey)) {
      const expression = moduleKey === 'hiring' ? 'COALESCE(SUM(joined), 0)' : 'COUNT(*)';
      const activeSeparationFilter = moduleKey === 'separation'
        ? ` AND LOWER(COALESCE(exit, '')) <> 'no'`
        : '';
      const { rows: [summary] } = await pool.query(
        `SELECT ${expression} AS total FROM ${conf.table}${where}${activeSeparationFilter}`,
        queryValues
      );
      return res.json({ summary: { total: Number(summary.total) || 0 } });
    }

    const columns = columnsFor(moduleKey, conf);
    const cols = columns.map((c) => c.db).join(', ');
    const result = await pool.query(`SELECT id, ${cols} FROM ${conf.table}${where} ORDER BY id DESC`, queryValues);
    res.json({ records: result.rows.map((row) => toJsRow(row, columns)) });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to load records' });
  }
});

router.post('/:module/import-batch', async (req, res) => {
  const moduleKey = backendModuleKey(req.params.module);
  const conf = MODULES[moduleKey];
  const records = req.body?.records;
  if (!conf) return res.status(404).json({ error: 'Unknown module' });
  if (!Array.isArray(records) || records.length > 200) return res.status(400).json({ error: 'Send up to 200 records per import batch.' });
  if (!canCreate(req.user.role, permissionModuleKey(moduleKey))) return res.status(403).json({ error: 'Not permitted to add records here' });
  const columns = columnsFor(moduleKey, conf);
  const dbCols = columns.map((column) => column.db);
  const client = await pool.connect();
  const failures = [];
  let imported = 0;
  try {
    await client.query('BEGIN');
    for (let index = 0; index < records.length; index += 1) {
      const body = bodyForModule(moduleKey, records[index] || {});
      const decimalError = decimalFieldError(moduleKey, conf, body);
      if (decimalError) {
        failures.push({ index, message: decimalError });
        continue;
      }
      if (moduleKey === 'usersmgmt' && body.designation) {
        await ensureRoleForDesignation(body.designation);
      }
      if (moduleKey === 'usersmgmt' && !ASSIGNABLE_ROLES.includes(body.role)) {
        failures.push({ index, message: 'Select a valid designation for this user.' });
        continue;
      }
      if (isCompanyScoped(moduleKey) && !ALL_COMPANY_IDS.includes(body.company)) {
        failures.push({ index, message: 'Select a company for this record' });
        continue;
      }
      if (isCompanyScoped(moduleKey) && !canReadCompany(req.user, body.company)) {
        failures.push({ index, message: 'Not permitted to access this company' });
        continue;
      }
      const values = columns.map((column) => normalizeValue(body[column.js], column.type, column.unit));
      const placeholders = values.map((_, i) => `$${i + 1}`).join(', ');
      await client.query(`SAVEPOINT import_row`);
      try {
        let insertCols = [...dbCols];
        let insertVals = [...values];
        if (moduleKey === 'usersmgmt' && body.password) {
          insertCols.push('password_hash');
          insertVals.push(await bcrypt.hash(String(body.password), 10));
        }
        const insertPlaceholders = insertVals.map((_, i) => `$${i + 1}`).join(', ');
        const result = await client.query(
          `INSERT INTO ${conf.table} (${insertCols.join(', ')}) VALUES (${insertPlaceholders}) RETURNING id, ${dbCols.join(', ')}`,
          insertVals
        );
        await logAudit(client, { user: req.user, moduleKey, action: 'Created', detail: summarize(result.rows[0], columns), company: result.rows[0].company || null });
        await client.query('RELEASE SAVEPOINT import_row');
        imported += 1;
      } catch (error) {
        await client.query('ROLLBACK TO SAVEPOINT import_row');
        console.error('Import row rejected', {
          module: moduleKey,
          code: error.code || 'unknown',
          constraint: error.constraint,
          column: error.column,
          message: error.message,
        });
        failures.push({ index, message: importDatabaseError(error) });
      }
    }
    await client.query('COMMIT');
    res.status(200).json({ imported, failures });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error(error);
    res.status(500).json({ error: 'Failed to import batch' });
  } finally {
    client.release();
  }
});

router.post('/:module', async (req, res) => {
  const moduleKey = backendModuleKey(req.params.module);
  const conf = MODULES[moduleKey];
  if (!conf) return res.status(404).json({ error: 'Unknown module' });
  if (!canCreate(req.user.role, permissionModuleKey(moduleKey))) return res.status(403).json({ error: 'Not permitted to add records here' });
  const body = bodyForModule(moduleKey, req.body);
  if (moduleKey === 'usersmgmt' && !String(body.password || '').trim()) {
    return res.status(400).json({ error: 'Set a password for the new account.' });
  }
  const decimalError = decimalFieldError(moduleKey, conf, body);
  if (decimalError) return res.status(400).json({ error: decimalError });
  // Allow a free-typed designation: register it as its own role first.
  if (moduleKey === 'usersmgmt' && body.designation) {
    await ensureRoleForDesignation(body.designation);
  }
  if (moduleKey === 'usersmgmt' && !ASSIGNABLE_ROLES.includes(body.role)) {
    return res.status(400).json({ error: 'Select a valid designation for this user.' });
  }
  if (moduleKey === 'usersmgmt' && !ALL_COMPANY_IDS.includes(body.company)) {
    return res.status(400).json({ error: 'Assign this user to one company' });
  }
  if (moduleKey === 'usersmgmt' && companyAccessForUser(body).length !== new Set([body.company, ...(body.companiesAccess || [])].filter(Boolean)).size) {
    return res.status(400).json({ error: 'Select valid company access options' });
  }
  if (moduleKey === 'usersmgmt') body.companiesAccess = companyAccessForUser(body);
  if (
    moduleKey === 'license' &&
    !String(body.licenseName || '').trim()
  ) {
    return res.status(400).json({
      error: 'Please enter the Legal Document name.'
    });
  }
  if (isCompanyScoped(moduleKey)) {
    if (!ALL_COMPANY_IDS.includes(body.company)) {
      return res.status(400).json({ error: 'Select a company for this record' });
    }
    if (!canReadCompany(req.user, body.company)) {
      return res.status(403).json({ error: 'Not permitted to access this company' });
    }
  }

  const client = await pool.connect();
  try {
    const columns = columnsFor(moduleKey, conf);
    const dbCols = columns.map((c) => c.db);
    const values = columns.map((c) => normalizeValue(body[c.js], c.type, c.unit));
    let insertCols = [...dbCols];
    let insertVals = [...values];

    if (moduleKey === 'usersmgmt' && body.password) {
      const hash = await bcrypt.hash(String(body.password), 10);
      insertCols.push('password_hash');
      insertVals.push(hash);
    }

    const placeholders = insertVals.map((_, i) => `$${i + 1}`).join(', ');

    await client.query('BEGIN');
    const result = await client.query(
      `INSERT INTO ${conf.table} (${insertCols.join(', ')}) VALUES (${placeholders}) RETURNING id, ${dbCols.join(', ')}`,
      insertVals
    );
    const row = toJsRow(result.rows[0], columns);
    await logAudit(client, { user: req.user, moduleKey, action: 'Created', detail: summarize(result.rows[0], columns), company: result.rows[0].company || null });
    await client.query('COMMIT');
    if (moduleKey === 'usersmgmt') setUserCompanyAccess(row.id, companyAccessForUser(row));
    res.status(201).json({ record: row });
  } catch (e) {
    await client.query('ROLLBACK');
    console.error(e);
    if (e.code === '23505') return res.status(409).json({ error: 'A record with that unique value already exists (e.g. email)' });
    res.status(500).json({ error: 'Failed to create record' });
  } finally {
    client.release();
  }
});

router.put('/:module/:id', async (req, res) => {
  const { id } = req.params;
  const moduleKey = backendModuleKey(req.params.module);
  const conf = MODULES[moduleKey];
  if (!conf) return res.status(404).json({ error: 'Unknown module' });
  if (!canEdit(req.user.role, permissionModuleKey(moduleKey))) return res.status(403).json({ error: 'Not permitted to edit records here' });
  const body = bodyForModule(moduleKey, req.body);
  if (
  moduleKey === 'license' &&
  !String(body.licenseName || '').trim()
) {
  return res.status(400).json({
    error: 'Please enter the Legal Documents name.'
  });
}
  const decimalError = decimalFieldError(moduleKey, conf, body);
  if (decimalError) return res.status(400).json({ error: decimalError });
  // Allow a free-typed designation when editing a user account.
  if (moduleKey === 'usersmgmt' && body.designation) {
    await ensureRoleForDesignation(body.designation);
  }
  if (moduleKey === 'usersmgmt' && !ASSIGNABLE_ROLES.includes(body.role)) {
    return res.status(400).json({ error: 'Select a valid designation for this user.' });
  }
  if (moduleKey === 'usersmgmt' && !ALL_COMPANY_IDS.includes(body.company)) {
    return res.status(400).json({ error: 'Assign this user to one company' });
  }
  if (moduleKey === 'usersmgmt' && companyAccessForUser(body).length !== new Set([body.company, ...(body.companiesAccess || [])].filter(Boolean)).size) {
    return res.status(400).json({ error: 'Select valid company access options' });
  }
  if (moduleKey === 'usersmgmt') body.companiesAccess = companyAccessForUser(body);
  if (isCompanyScoped(moduleKey)) {
    if (!ALL_COMPANY_IDS.includes(body.company)) {
      return res.status(400).json({ error: 'Select a company for this record' });
    }
    if (!canReadCompany(req.user, body.company)) {
      return res.status(403).json({ error: 'Not permitted to access this company' });
    }
  }

  const client = await pool.connect();
  try {
    const columns = columnsFor(moduleKey, conf);
    const setParts = columns.map((c, i) => `${c.db} = $${i + 1}`);
    let setClause = `${setParts.join(', ')}, updated_at = now()`;
    await client.query('BEGIN');
    const before = await client.query(
      `SELECT id, ${columns.map((c) => c.db).join(', ')} FROM ${conf.table} WHERE id = $1`,
      [id]
    );
    if (!before.rows[0]) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Record not found' });
    }
    if (isCompanyScoped(moduleKey) && !canManageRecordCompany(req.user, before.rows[0].company)) {
      await client.query('ROLLBACK');
      return res.status(403).json({ error: 'Not permitted to access this company' });
    }
    if (isCompanyScoped(moduleKey)) {
      if (!ALL_COMPANY_IDS.includes(body.company)) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'Select a company for this record' });
      }
      if (!canReadCompany(req.user, body.company)) {
        await client.query('ROLLBACK');
        return res.status(403).json({ error: 'Not permitted to access this company' });
      }
    }
    const values = columns.map((column) => {
      const value = body[column.js];
      const existing = before.rows[0][column.db];
      const numeric = column.type === 'number' || column.type === 'decimal';
      const unchanged = numeric && value !== undefined && value !== null &&
        String(value).trim() === String(existing ?? '').trim();
      return unchanged ? existing : normalizeValue(value, column.type, column.unit);
    });
    let params = [...values];
    if (moduleKey === 'usersmgmt' && body.password) {
      const hash = await bcrypt.hash(String(body.password), 10);
      params.push(hash);
      setClause += `, password_hash = $${params.length}`;
    }
    params.push(id);
    const result = await client.query(
      `UPDATE ${conf.table} SET ${setClause} WHERE id = $${params.length} RETURNING id, ${columns.map((c) => c.db).join(', ')}`,
      params
    );
    if (!result.rows[0]) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Record not found' });
    }
       const row = toJsRow(result.rows[0], columns);
    await logAudit(client, { user: req.user, moduleKey, action: 'Updated', detail: diffDetail(before.rows[0], result.rows[0], columns), company: result.rows[0].company || null });
    await client.query('COMMIT');
    if (moduleKey === 'usersmgmt') setUserCompanyAccess(row.id, companyAccessForUser(row));
    res.json({ record: row });
  } catch (e) {
    await client.query('ROLLBACK');
    console.error(e);
    res.status(500).json({ error: 'Failed to update record' });
  } finally {
    client.release();
  }
});
// Bulk delete: POST /api/:module/bulk-delete  { ids: [1,2,3] }
router.post('/:module/delete-by-date', async (req, res) => {
  const moduleKey = backendModuleKey(req.params.module);
  const conf = MODULES[moduleKey];
  if (moduleKey !== 'dailyManpower' || !conf) return res.status(404).json({ error: 'Date deletion is only available for daily manpower' });
  if (!canDelete(req.user.role, permissionModuleKey(moduleKey))) return res.status(403).json({ error: 'Not permitted to delete records here' });
  const date = String(req.body?.date || '');
  const company = req.body?.company;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) {
    return res.status(400).json({ error: 'Choose a valid date.' });
  }
  if (company && !ALL_COMPANY_IDS.includes(company)) return res.status(400).json({ error: 'Invalid company' });
  if (company && !canAccessCompany(req.user, company)) return res.status(403).json({ error: 'Not permitted to access this company' });

  const client = await pool.connect();
  try {
    const columns = columnsFor(moduleKey, conf);
    const values = [date, company ? [company] : getRoleCompanies(req.user)];
    await client.query('BEGIN');
    const existing = await client.query(
      `SELECT id, ${columns.map((column) => column.db).join(', ')} FROM ${conf.table} WHERE date = $1 AND company = ANY($2::text[])`,
      values
    );
    if (existing.rows.length) {
      await client.query(`DELETE FROM ${conf.table} WHERE id = ANY($1::bigint[])`, [existing.rows.map((row) => row.id)]);
      for (const row of existing.rows) {
        await logAudit(client, { user: req.user, moduleKey, action: 'Deleted', detail: summarize(row, columns), company: row.company || null });
      }
    }
    await client.query('COMMIT');
    res.json({ success: true, deleted: existing.rows.length });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error(error);
    res.status(500).json({ error: 'Failed to delete daily manpower for this date' });
  } finally {
    client.release();
  }
});

router.post('/:module/bulk-delete', async (req, res) => {
  const moduleKey = backendModuleKey(req.params.module);
  const conf = MODULES[moduleKey];
  if (!conf) return res.status(404).json({ error: 'Unknown module' });
  if (!canDelete(req.user.role, permissionModuleKey(moduleKey))) return res.status(403).json({ error: 'Not permitted to delete records here' });

  const rawIds = req.body?.ids;
  if (!Array.isArray(rawIds) || rawIds.length === 0 || rawIds.length > 500) {
    return res.status(400).json({ error: 'Send between 1 and 500 record ids.' });
  }
  const ids = [...new Set(rawIds.map(Number))].filter(Number.isInteger);
  if (ids.length === 0) return res.status(400).json({ error: 'No valid ids sent.' });

  // Safety: an admin must not delete their own login account by accident
  if (moduleKey === 'usersmgmt' && ids.includes(Number(req.user.id))) {
    return res.status(400).json({ error: 'You cannot delete your own user account.' });
  }

  const client = await pool.connect();
  try {
    const columns = columnsFor(moduleKey, conf);
    await client.query('BEGIN');

    const existing = await client.query(
      `SELECT id, ${columns.map((c) => c.db).join(', ')} FROM ${conf.table} WHERE id = ANY($1::bigint[])`,
      [ids]
    );

    if (isCompanyScoped(moduleKey)) {
      const blocked = existing.rows.some((row) => !canManageRecordCompany(req.user, row.company));
      if (blocked) {
        await client.query('ROLLBACK');
        return res.status(403).json({ error: 'Not permitted to access this company' });
      }
    }

    await client.query(
      `DELETE FROM ${conf.table} WHERE id = ANY($1::bigint[])`,
      [existing.rows.map((row) => row.id)]
    );

    for (const row of existing.rows) {
      await logAudit(client, {
        user: req.user,
        moduleKey,
        action: 'Deleted',
        detail: summarize(row, columns),
        company: row.company || null,
      });
    }

    await client.query('COMMIT');
    res.json({ success: true, deleted: existing.rows.length });
  } catch (e) {
    await client.query('ROLLBACK');
    console.error(e);
    res.status(500).json({ error: 'Failed to delete records' });
  } finally {
    client.release();
  }
});
router.delete('/:module/:id', async (req, res) => {
  const { id } = req.params;
  const moduleKey = backendModuleKey(req.params.module);
  const conf = MODULES[moduleKey];
  if (!conf) return res.status(404).json({ error: 'Unknown module' });
  if (!canDelete(req.user.role, permissionModuleKey(moduleKey))) return res.status(403).json({ error: 'Not permitted to delete records here' });

  const client = await pool.connect();
  try {
    const columns = columnsFor(moduleKey, conf);
    await client.query('BEGIN');
    const existing = await client.query(
      `SELECT id, ${columns.map((c) => c.db).join(', ')} FROM ${conf.table} WHERE id = $1`,
      [id]
    );
    if (!existing.rows[0]) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Record not found' });
    }
    if (isCompanyScoped(moduleKey) && !canManageRecordCompany(req.user, existing.rows[0].company)) {
      await client.query('ROLLBACK');
      return res.status(403).json({ error: 'Not permitted to access this company' });
    }
    await client.query(`DELETE FROM ${conf.table} WHERE id = $1`, [id]);
    await logAudit(client, { user: req.user, moduleKey, action: 'Deleted', detail: summarize(existing.rows[0], columns), company: existing.rows[0].company || null });
    await client.query('COMMIT');
    res.json({ success: true });
  } catch (e) {
    await client.query('ROLLBACK');
    console.error(e);
    res.status(500).json({ error: 'Failed to delete record' });
  } finally {
    client.release();
  }
});

module.exports = router;
