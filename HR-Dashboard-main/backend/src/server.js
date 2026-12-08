require('dotenv').config();
const express = require('express');
const cors = require('cors');

const authRoutes = require('./routes/auth');
const recordRoutes = require('./routes/records');
const separationDocumentRoutes = require('./routes/separationDocuments');
const licenseDocumentRoutes = require('./routes/licenseDocuments');
const complianceDocumentRoutes = require('./routes/complianceDocuments');
const dashboardRoutes = require('./routes/dashboard');
const auditRoutes = require('./routes/audit');
const rolesRoutes = require('./routes/roles');
const operationMatrixRoutes = require('./routes/operation-matrix');
const { loadRolesFromDb, loadUserCompanyAccess, syncUserRolesToDesignations } = require('./config/roles');
const { ensureCurrentSchema } = require('./db');

const app = express();

// PERFORMANCE: gzip API responses (optional - only active once you run
// `npm install compression` in the backend folder; the app works without it).
try {
  // eslint-disable-next-line global-require
  const compression = require('compression');
  app.use(compression());
} catch (e) {
  console.log('compression package not installed - skipping gzip (run: npm install compression)');
}

app.use(cors({ origin: process.env.CORS_ORIGIN || '*' }));
app.use(express.json());

app.get('/api/health', (req, res) => res.json({ status: 'ok' }));
app.use('/api/auth', authRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/audit', auditRoutes);
app.use('/api/roles', rolesRoutes);
app.use('/api/operation-matrix', operationMatrixRoutes);
app.use('/api/separation', separationDocumentRoutes);
app.use('/api/license', licenseDocumentRoutes);
app.use('/api/compliances', complianceDocumentRoutes);
app.use('/api', recordRoutes);

app.use((req, res) => res.status(404).json({ error: 'Not found' }));
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Unexpected server error' });
});

const PORT = process.env.PORT || 4000;

// Load the live, admin-editable role permissions from the DB before we
// start accepting requests, so the very first request already sees any
// permission changes made in a previous run.
ensureCurrentSchema().then(() => loadRolesFromDb()).then(() => syncUserRolesToDesignations()).then(() => loadUserCompanyAccess()).then(() => {
  app.listen(PORT, () => console.log(`AUTOMAT HR MIS API listening on port ${PORT}`));
}).catch((err) => {
  console.error('Failed to initialize database schema', err);
  process.exit(1);
});
