-- AUTOMAT HR MIS — PostgreSQL schema
-- Run with: psql -d automat_hr_mis -f schema.sql

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT,
  department TEXT,
  designation TEXT,
  location TEXT,
  company TEXT,
  role TEXT NOT NULL DEFAULT 'Viewer',
  status TEXT NOT NULL DEFAULT 'Active',
  email_verified BOOLEAN NOT NULL DEFAULT false,
  permissions JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Safe to re-run on a database created before these columns existed.
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE users ADD COLUMN IF NOT EXISTS permissions JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE users ADD COLUMN IF NOT EXISTS company TEXT;

-- Admin-editable, role-wise read/write access control. "modules" = the JSON
-- string "all" or a JSON array of module keys this role can VIEW; "edit" =
-- the same shape for which of those the role can also CREATE/UPDATE/DELETE
-- in. Seeded from backend/src/config/roles.js on first boot; from then on
-- an Administrator edits rows here via GET/PUT /api/roles.
CREATE TABLE IF NOT EXISTS role_permissions (
  role TEXT PRIMARY KEY,
  modules JSONB NOT NULL DEFAULT '[]'::jsonb,
  create_modules JSONB NOT NULL DEFAULT '[]'::jsonb,
  edit JSONB NOT NULL DEFAULT '[]'::jsonb,
  delete_modules JSONB NOT NULL DEFAULT '[]'::jsonb,
  company_access JSONB NOT NULL DEFAULT '["Automat Industries (Site 4)", "Automat Irrigation", "Smith", "HO"]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE role_permissions ADD COLUMN IF NOT EXISTS company_access JSONB NOT NULL
  DEFAULT '["Automat Industries (Site 4)", "Automat Irrigation", "Smith", "HO"]'::jsonb;
ALTER TABLE role_permissions ADD COLUMN IF NOT EXISTS create_modules JSONB;
UPDATE role_permissions SET create_modules = edit WHERE create_modules IS NULL;
ALTER TABLE role_permissions ALTER COLUMN create_modules SET DEFAULT '[]'::jsonb;
ALTER TABLE role_permissions ALTER COLUMN create_modules SET NOT NULL;
ALTER TABLE role_permissions ADD COLUMN IF NOT EXISTS delete_modules JSONB NOT NULL DEFAULT '[]'::jsonb;
UPDATE role_permissions SET delete_modules = '"all"'::jsonb WHERE role = 'Administrator' AND delete_modules = '[]'::jsonb;

CREATE TABLE IF NOT EXISTS operation_matrix (
  id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  data JSONB NOT NULL DEFAULT jsonb_build_object(
    'fiscalYearEnd', EXTRACT(YEAR FROM (now() AT TIME ZONE 'Asia/Kolkata'))::integer +
      CASE WHEN EXTRACT(MONTH FROM (now() AT TIME ZONE 'Asia/Kolkata')) >= 4 THEN 1 ELSE 0 END,
    'reportMonth', to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM'),
    'particulars', '[]'::jsonb
  ),
  updated_by TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO operation_matrix (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS operation_matrix_by_industry (
  industry TEXT PRIMARY KEY,
  data JSONB NOT NULL DEFAULT jsonb_build_object(
    'fiscalYearEnd', EXTRACT(YEAR FROM (now() AT TIME ZONE 'Asia/Kolkata'))::integer +
      CASE WHEN EXTRACT(MONTH FROM (now() AT TIME ZONE 'Asia/Kolkata')) >= 4 THEN 1 ELSE 0 END,
    'reportMonth', to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM'),
    'particulars', '[]'::jsonb
  ),
  updated_by TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE operation_matrix_by_industry ALTER COLUMN data SET DEFAULT jsonb_build_object(
  'fiscalYearEnd', EXTRACT(YEAR FROM (now() AT TIME ZONE 'Asia/Kolkata'))::integer +
    CASE WHEN EXTRACT(MONTH FROM (now() AT TIME ZONE 'Asia/Kolkata')) >= 4 THEN 1 ELSE 0 END,
  'reportMonth', to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM'),
  'particulars', '[]'::jsonb
);
ALTER TABLE operation_matrix ALTER COLUMN data SET DEFAULT jsonb_build_object(
  'fiscalYearEnd', EXTRACT(YEAR FROM (now() AT TIME ZONE 'Asia/Kolkata'))::integer +
    CASE WHEN EXTRACT(MONTH FROM (now() AT TIME ZONE 'Asia/Kolkata')) >= 4 THEN 1 ELSE 0 END,
  'reportMonth', to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM'),
  'particulars', '[]'::jsonb
);

INSERT INTO operation_matrix_by_industry (industry, data, updated_by, updated_at)
SELECT 'Automat Industries (Site 4)', data, updated_by, updated_at
FROM operation_matrix WHERE id = 1
ON CONFLICT (industry) DO NOTHING;

INSERT INTO operation_matrix_by_industry (industry)
VALUES ('Smith'), ('Automat Irrigation'), ('HO')
ON CONFLICT (industry) DO NOTHING;

INSERT INTO operation_matrix_by_industry (industry, data, updated_by, updated_at)
SELECT 'Smith', data, updated_by, updated_at
FROM operation_matrix_by_industry WHERE industry = 'Smith3'
ON CONFLICT (industry) DO UPDATE SET
  data = CASE
    WHEN jsonb_array_length(operation_matrix_by_industry.data->'particulars') = 0 THEN EXCLUDED.data
    ELSE jsonb_set(
      operation_matrix_by_industry.data,
      '{particulars}',
      (operation_matrix_by_industry.data->'particulars') || COALESCE((
        SELECT jsonb_agg(old_row)
        FROM jsonb_array_elements(EXCLUDED.data->'particulars') AS old_row
        WHERE NOT EXISTS (
          SELECT 1 FROM jsonb_array_elements(operation_matrix_by_industry.data->'particulars') AS current_row
          WHERE current_row->>'id' = old_row->>'id'
        )
      ), '[]'::jsonb)
    )
  END;
DELETE FROM operation_matrix_by_industry WHERE industry = 'Smith3';

CREATE TABLE IF NOT EXISTS operation_matrix_periods (
  industry TEXT NOT NULL,
  fiscal_year_end INTEGER NOT NULL,
  report_month TEXT NOT NULL,
  data JSONB NOT NULL,
  updated_by TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (industry, fiscal_year_end, report_month)
);

INSERT INTO operation_matrix_periods (industry, fiscal_year_end, report_month, data, updated_by, updated_at)
SELECT industry, (data->>'fiscalYearEnd')::integer, data->>'reportMonth', data, updated_by, updated_at
FROM operation_matrix_by_industry
WHERE data->>'fiscalYearEnd' ~ '^[0-9]{4}$'
  AND data->>'reportMonth' ~ '^\d{4}-(0[1-9]|1[0-2])$'
ON CONFLICT (industry, fiscal_year_end, report_month) DO NOTHING;

CREATE TABLE IF NOT EXISTS email_otps (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  otp_hash TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_email_otps_user ON email_otps (user_id);


CREATE TABLE IF NOT EXISTS manpower (
  id SERIAL PRIMARY KEY,
  month TEXT,
  location TEXT,
  department TEXT,
  employee_type TEXT,
  headcount INTEGER,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS daily_manpower (
  id SERIAL PRIMARY KEY,
  date DATE,
  location TEXT,
  department TEXT,
  direct_present INTEGER,
  indirect_present INTEGER,
  direct_absent INTEGER,
  indirect_absent INTEGER,
  production INTEGER,
  fixed_manpower INTEGER,
  day_shift INTEGER,
  present INTEGER,
  night_shift INTEGER,
  absent INTEGER,
  total_manpower INTEGER,
  double_shift INTEGER,
  department_type TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE daily_manpower ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT now();
ALTER TABLE daily_manpower ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT now();
ALTER TABLE daily_manpower ADD COLUMN IF NOT EXISTS direct_present INTEGER;
ALTER TABLE daily_manpower ADD COLUMN IF NOT EXISTS indirect_present INTEGER;
ALTER TABLE daily_manpower ADD COLUMN IF NOT EXISTS direct_absent INTEGER;
ALTER TABLE daily_manpower ADD COLUMN IF NOT EXISTS indirect_absent INTEGER;
ALTER TABLE daily_manpower ADD COLUMN IF NOT EXISTS production INTEGER;
ALTER TABLE daily_manpower ADD COLUMN IF NOT EXISTS fixed_manpower INTEGER;
ALTER TABLE daily_manpower ADD COLUMN IF NOT EXISTS day_shift INTEGER;
ALTER TABLE daily_manpower ADD COLUMN IF NOT EXISTS present INTEGER;
ALTER TABLE daily_manpower ADD COLUMN IF NOT EXISTS night_shift INTEGER;
ALTER TABLE daily_manpower ADD COLUMN IF NOT EXISTS absent INTEGER;
ALTER TABLE daily_manpower ADD COLUMN IF NOT EXISTS total_manpower INTEGER;
ALTER TABLE daily_manpower ADD COLUMN IF NOT EXISTS double_shift INTEGER;
ALTER TABLE daily_manpower ADD COLUMN IF NOT EXISTS department_production TEXT;
ALTER TABLE daily_manpower ADD COLUMN IF NOT EXISTS department_type TEXT;
UPDATE daily_manpower
SET day_shift = COALESCE(NULLIF(day_shift, 0), direct_present, 0),
    night_shift = COALESCE(NULLIF(night_shift, 0), indirect_present, 0),
    absent = COALESCE(NULLIF(absent, 0), COALESCE(direct_absent, 0) + COALESCE(indirect_absent, 0), 0)
WHERE (COALESCE(day_shift, 0) = 0 AND COALESCE(direct_present, 0) <> 0)
   OR (COALESCE(night_shift, 0) = 0 AND COALESCE(indirect_present, 0) <> 0)
   OR (COALESCE(absent, 0) = 0 AND (COALESCE(direct_absent, 0) + COALESCE(indirect_absent, 0)) <> 0);
UPDATE daily_manpower
SET department_production = CONCAT_WS(' - ', NULLIF(department, ''), NULLIF(production::TEXT, ''))
WHERE department_production IS NULL
  AND (department IS NOT NULL OR production IS NOT NULL);
UPDATE daily_manpower
SET department_type = CASE
  WHEN LOWER(TRIM(department_production)) IN ('qc & rd', 'water flow meter', 'accounts_day', 'purchase day', 'purchase_day', 'projects/warehouse', 'projects/ warehouse', 'hr', 'admin', 'pantry', 'gaurad_sbd', 'driver', 'gardener', 'hk', 'absolute 4 security', 'it', 'hadar') THEN 'Non-Production'
  WHEN LOWER(TRIM(department_production)) IN ('prod_aipl', 'prod_ind', 'prod_misc', 'dispatch', 'shop floor qc', 'shop floor_qc', 'o & m', 'inventory control / store', 'inventory control /store', 'others_romil_ji', 'others_romil ji', 'outsources welder & carpenter, other') THEN 'Production'
  ELSE department_type
END
WHERE LOWER(TRIM(department_production)) IN ('qc & rd', 'water flow meter', 'accounts_day', 'purchase day', 'purchase_day', 'projects/warehouse', 'projects/ warehouse', 'hr', 'admin', 'pantry', 'gaurad_sbd', 'driver', 'gardener', 'hk', 'absolute 4 security', 'it', 'hadar', 'prod_aipl', 'prod_ind', 'prod_misc', 'dispatch', 'shop floor qc', 'shop floor_qc', 'o & m', 'inventory control / store', 'inventory control /store', 'others_romil_ji', 'others_romil ji', 'outsources welder & carpenter, other');

CREATE TABLE IF NOT EXISTS recruitment (
  id SERIAL PRIMARY KEY,
  opening_type TEXT,
  opening_position TEXT,
  designation TEXT,
  number_of_positions INTEGER NOT NULL DEFAULT 1,
  remarks TEXT,
  month TEXT,
  department TEXT,
  location TEXT,
  shortlisted INTEGER DEFAULT 0,
  offered INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS hiring (
  id SERIAL PRIMARY KEY,
  date_of_joining DATE,
  employee_name TEXT,
  designation TEXT,
  opening_type TEXT,
  month TEXT,
  department TEXT,
  location TEXT,
  joined INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS separation (
  id SERIAL PRIMARY KEY,
  employee_name TEXT,
  month TEXT,
  department TEXT,
  reason TEXT,
  mode TEXT,
  location TEXT,
  last_working_day DATE,
  exit TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS loan_summary (
  id SERIAL PRIMARY KEY,
  unit TEXT,
  budget_personal NUMERIC,
  budget_home NUMERIC,
  available_personal NUMERIC,
  available_home NUMERIC,
  taken_personal NUMERIC,
  taken_home NUMERIC,
  recovered_fy2526 NUMERIC,
  taken_fy2526 NUMERIC,
  taken_fy2425 NUMERIC,
  outstanding_till_jul26 NUMERIC,
  company TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE loan_summary ADD COLUMN IF NOT EXISTS unit TEXT;
ALTER TABLE loan_summary ADD COLUMN IF NOT EXISTS budget_personal NUMERIC;
ALTER TABLE loan_summary ADD COLUMN IF NOT EXISTS budget_home NUMERIC;
ALTER TABLE loan_summary ADD COLUMN IF NOT EXISTS available_personal NUMERIC;
ALTER TABLE loan_summary ADD COLUMN IF NOT EXISTS available_home NUMERIC;
ALTER TABLE loan_summary ADD COLUMN IF NOT EXISTS taken_personal NUMERIC;
ALTER TABLE loan_summary ADD COLUMN IF NOT EXISTS taken_home NUMERIC;
ALTER TABLE loan_summary ADD COLUMN IF NOT EXISTS recovered_fy2526 NUMERIC;
ALTER TABLE loan_summary ADD COLUMN IF NOT EXISTS taken_fy2526 NUMERIC;
ALTER TABLE loan_summary ADD COLUMN IF NOT EXISTS taken_fy2425 NUMERIC;
ALTER TABLE loan_summary ADD COLUMN IF NOT EXISTS outstanding_till_jul26 NUMERIC;
ALTER TABLE loan_summary ADD COLUMN IF NOT EXISTS company TEXT;
ALTER TABLE loan_summary ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT now();
ALTER TABLE loan_summary ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT now();

CREATE TABLE IF NOT EXISTS retirement (
  id SERIAL PRIMARY KEY,
  employee_name TEXT,
  employee_id TEXT,
  designation TEXT,
  department TEXT,
  location TEXT,
  criticality TEXT,
  date_of_birth DATE,
  last_working_day DATE,
  retirement_date DATE,
  company TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS electricity (
  id SERIAL PRIMARY KEY,
  location TEXT,
  month TEXT,
  opening_reading NUMERIC,
  closing_reading NUMERIC,
  solar_generation NUMERIC,
  bill_amount NUMERIC,
  remarks TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS canteen (
  id SERIAL PRIMARY KEY,
  month TEXT,
  location TEXT,
  monthly_bill NUMERIC,
  employee_recovery NUMERIC,
  management_coupon INTEGER,
  visitors_customers INTEGER,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE electricity ADD COLUMN IF NOT EXISTS remarks TEXT;
ALTER TABLE canteen ADD COLUMN IF NOT EXISTS management_coupon INTEGER;
ALTER TABLE canteen ADD COLUMN IF NOT EXISTS visitors_customers INTEGER;

CREATE TABLE IF NOT EXISTS healthcheck (
  id SERIAL PRIMARY KEY,
  period TEXT,
  as_of_date DATE,
  employee_name TEXT,
  department TEXT,
  designation TEXT,
  date_of_usage DATE,
  total_coupons_purchased INTEGER,
  total_coupons_available INTEGER,
  coupons_available_ho INTEGER,
  coupons_available_industries INTEGER,
  coupon_issued TEXT,
  coupon_used TEXT,
  checkup_date DATE,
  status TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS engagement (
  id SERIAL PRIMARY KEY,
  activity_name TEXT,
  date DATE,
  department TEXT,
  location TEXT,
  eligible_employees INTEGER,
  participants INTEGER,
  organizer TEXT,
  cost NUMERIC,
  status TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS attendance (
  id SERIAL PRIMARY KEY,
  month TEXT,
  department TEXT,
  location TEXT,
  total_working_days NUMERIC(10,2),
  employee_strength INTEGER,
  present_man_days NUMERIC(10,2),
  absent_days NUMERIC(10,2),
  leave_days NUMERIC(10,2),
  remarks TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE attendance ADD COLUMN IF NOT EXISTS month TEXT;
ALTER TABLE attendance ADD COLUMN IF NOT EXISTS department TEXT;
ALTER TABLE attendance ADD COLUMN IF NOT EXISTS location TEXT;
ALTER TABLE attendance ADD COLUMN IF NOT EXISTS total_working_days NUMERIC(10,2);
ALTER TABLE attendance ADD COLUMN IF NOT EXISTS employee_strength INTEGER;
ALTER TABLE attendance ADD COLUMN IF NOT EXISTS present_man_days NUMERIC(10,2);
ALTER TABLE attendance ADD COLUMN IF NOT EXISTS absent_days NUMERIC(10,2);
ALTER TABLE attendance ADD COLUMN IF NOT EXISTS leave_days NUMERIC(10,2);
ALTER TABLE attendance ADD COLUMN IF NOT EXISTS remarks TEXT;
ALTER TABLE attendance ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT now();
ALTER TABLE attendance ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT now();
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM attendance
    WHERE (total_working_days IS NOT NULL AND (
             total_working_days::numeric <> round(total_working_days::numeric, 2)
             OR abs(total_working_days::numeric) > 99999999.99
           ))
       OR (absent_days IS NOT NULL AND (
             absent_days::numeric <> round(absent_days::numeric, 2)
             OR abs(absent_days::numeric) > 99999999.99
           ))
       OR (present_man_days IS NOT NULL AND (
             present_man_days::numeric <> round(present_man_days::numeric, 2)
             OR abs(present_man_days::numeric) > 99999999.99
           ))
       OR (leave_days IS NOT NULL AND (
             leave_days::numeric <> round(leave_days::numeric, 2)
             OR abs(leave_days::numeric) > 99999999.99
           ))
  ) THEN
    RAISE EXCEPTION 'Attendance values exceed NUMERIC(10,2) without rounding';
  END IF;
END;
$$;
ALTER TABLE attendance ALTER COLUMN total_working_days TYPE NUMERIC(10,2) USING total_working_days::NUMERIC(10,2);
ALTER TABLE attendance ALTER COLUMN present_man_days TYPE NUMERIC(10,2) USING present_man_days::NUMERIC(10,2);
ALTER TABLE attendance ALTER COLUMN absent_days TYPE NUMERIC(10,2) USING absent_days::NUMERIC(10,2);
ALTER TABLE attendance ALTER COLUMN leave_days TYPE NUMERIC(10,2) USING leave_days::NUMERIC(10,2);
CREATE TABLE IF NOT EXISTS training (
  id SERIAL PRIMARY KEY,
  section TEXT,
  training_name TEXT,
  training_date DATE,
  location TEXT,
  trainer TEXT,
  number_of_people INTEGER,
  average_rating NUMERIC,
  remarks TEXT,
  company TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS audit_log (
  id SERIAL PRIMARY KEY,
  time TIMESTAMPTZ DEFAULT now(),
  user_name TEXT,
  role TEXT,
  module TEXT,
  action TEXT,
  detail TEXT,
  company TEXT
);

ALTER TABLE audit_log ADD COLUMN IF NOT EXISTS company TEXT;

-- Manpower: ensure the columns the app actually uses exist (safe to re-run).
-- planned_direct_count / planned_indirect_count hold the Plan vs Actual comparison
-- on the same row as the actual direct_count / indirect_count.
ALTER TABLE manpower ADD COLUMN IF NOT EXISTS direct_count INTEGER;
ALTER TABLE manpower ADD COLUMN IF NOT EXISTS indirect_count INTEGER;
ALTER TABLE manpower ADD COLUMN IF NOT EXISTS planned_direct_count INTEGER;
ALTER TABLE manpower ADD COLUMN IF NOT EXISTS planned_indirect_count INTEGER;
-- plan_actual was an earlier approach (separate Plan/Actual rows); superseded
-- by the planned_*/actual columns above. Left in place, harmless, unused.

-- Per-person cost (₹) so Planned/Actual total cost can be derived per row
-- (headcount × cost per person) and rolled up into section/period totals.
ALTER TABLE manpower ADD COLUMN IF NOT EXISTS planned_cost_per_person NUMERIC;
ALTER TABLE manpower ADD COLUMN IF NOT EXISTS actual_cost_per_person NUMERIC;

CREATE INDEX IF NOT EXISTS idx_audit_time ON audit_log (time DESC);
CREATE INDEX IF NOT EXISTS idx_recruitment_status ON recruitment (status);
CREATE INDEX IF NOT EXISTS idx_manpower_month ON manpower (month);
ALTER TABLE manpower ADD COLUMN IF NOT EXISTS entry_date DATE;
ALTER TABLE IF EXISTS retirement ADD COLUMN IF NOT EXISTS designation TEXT;
ALTER TABLE IF EXISTS retirement ADD COLUMN IF NOT EXISTS criticality TEXT;
ALTER TABLE IF EXISTS retirement ADD COLUMN IF NOT EXISTS date_of_birth DATE;
ALTER TABLE IF EXISTS retirement ADD COLUMN IF NOT EXISTS last_working_day DATE;

ALTER TABLE recruitment ADD COLUMN IF NOT EXISTS opening_position TEXT;
ALTER TABLE recruitment ADD COLUMN IF NOT EXISTS designation TEXT;
ALTER TABLE recruitment ADD COLUMN IF NOT EXISTS opening_type TEXT;
ALTER TABLE recruitment ADD COLUMN IF NOT EXISTS remarks TEXT;
ALTER TABLE recruitment ADD COLUMN IF NOT EXISTS month TEXT;
ALTER TABLE recruitment ADD COLUMN IF NOT EXISTS shortlisted INTEGER DEFAULT 0;
ALTER TABLE recruitment ADD COLUMN IF NOT EXISTS offered INTEGER DEFAULT 0;
ALTER TABLE recruitment ADD COLUMN IF NOT EXISTS status TEXT;
ALTER TABLE hiring ADD COLUMN IF NOT EXISTS month TEXT;
ALTER TABLE hiring ADD COLUMN IF NOT EXISTS joined INTEGER DEFAULT 0;
ALTER TABLE hiring ADD COLUMN IF NOT EXISTS date_of_joining DATE;
ALTER TABLE hiring ADD COLUMN IF NOT EXISTS employee_name TEXT;
ALTER TABLE hiring ADD COLUMN IF NOT EXISTS designation TEXT;
ALTER TABLE hiring ADD COLUMN IF NOT EXISTS opening_type TEXT;
ALTER TABLE separation ADD COLUMN IF NOT EXISTS month TEXT;
ALTER TABLE separation ADD COLUMN IF NOT EXISTS employee_name TEXT;
ALTER TABLE separation ADD COLUMN IF NOT EXISTS mode TEXT;
ALTER TABLE separation ADD COLUMN IF NOT EXISTS last_working_day DATE;
ALTER TABLE separation ADD COLUMN IF NOT EXISTS exit TEXT;
ALTER TABLE healthcheck ADD COLUMN IF NOT EXISTS designation TEXT;
ALTER TABLE healthcheck ADD COLUMN IF NOT EXISTS date_of_usage DATE;
ALTER TABLE healthcheck ADD COLUMN IF NOT EXISTS period TEXT;
ALTER TABLE healthcheck ADD COLUMN IF NOT EXISTS as_of_date DATE;
ALTER TABLE healthcheck ADD COLUMN IF NOT EXISTS total_coupons_purchased INTEGER;
ALTER TABLE healthcheck ADD COLUMN IF NOT EXISTS total_coupons_available INTEGER;
ALTER TABLE healthcheck ADD COLUMN IF NOT EXISTS coupons_available_ho INTEGER;
ALTER TABLE healthcheck ADD COLUMN IF NOT EXISTS coupons_available_industries INTEGER;
ALTER TABLE training ADD COLUMN IF NOT EXISTS section TEXT;
ALTER TABLE training ADD COLUMN IF NOT EXISTS trainer TEXT;
ALTER TABLE training ADD COLUMN IF NOT EXISTS number_of_people INTEGER;
ALTER TABLE training ADD COLUMN IF NOT EXISTS average_rating NUMERIC;
ALTER TABLE training ADD COLUMN IF NOT EXISTS remarks TEXT;

-- Preserve records created before the company ID was corrected to Smith.
UPDATE manpower SET company = 'Smith' WHERE company = 'Smith3';
UPDATE daily_manpower SET company = 'Smith' WHERE company = 'Smith3';
UPDATE recruitment SET company = 'Smith' WHERE company = 'Smith3';
UPDATE hiring SET company = 'Smith' WHERE company = 'Smith3';
UPDATE separation SET company = 'Smith' WHERE company = 'Smith3';
UPDATE loan_summary SET company = 'Smith' WHERE company = 'Smith3';
UPDATE retirement SET company = 'Smith' WHERE company = 'Smith3';
UPDATE electricity SET company = 'Smith' WHERE company = 'Smith3';
UPDATE canteen SET company = 'Smith' WHERE company = 'Smith3';
UPDATE healthcheck SET company = 'Smith' WHERE company = 'Smith3';
UPDATE engagement SET company = 'Smith' WHERE company = 'Smith3';
UPDATE training SET company = 'Smith' WHERE company = 'Smith3';
UPDATE attendance SET company = 'Smith' WHERE company = 'Smith3';
UPDATE role_permissions
SET company_access = (company_access - 'Smith3') || '["Smith"]'::jsonb
WHERE company_access @> '["Smith3"]'::jsonb AND NOT company_access @> '["Smith"]'::jsonb;

ALTER TABLE IF EXISTS manpower ADD COLUMN IF NOT EXISTS company TEXT;
ALTER TABLE IF EXISTS daily_manpower ADD COLUMN IF NOT EXISTS company TEXT;
ALTER TABLE IF EXISTS recruitment ADD COLUMN IF NOT EXISTS company TEXT;
ALTER TABLE IF EXISTS hiring ADD COLUMN IF NOT EXISTS company TEXT;
ALTER TABLE IF EXISTS separation ADD COLUMN IF NOT EXISTS company TEXT;
ALTER TABLE IF EXISTS loan_summary ADD COLUMN IF NOT EXISTS company TEXT;
ALTER TABLE IF EXISTS retirement ADD COLUMN IF NOT EXISTS company TEXT;
ALTER TABLE IF EXISTS electricity ADD COLUMN IF NOT EXISTS company TEXT;
ALTER TABLE IF EXISTS canteen ADD COLUMN IF NOT EXISTS company TEXT;
ALTER TABLE IF EXISTS healthcheck ADD COLUMN IF NOT EXISTS company TEXT;
ALTER TABLE IF EXISTS engagement ADD COLUMN IF NOT EXISTS company TEXT;
ALTER TABLE IF EXISTS training ADD COLUMN IF NOT EXISTS company TEXT;
ALTER TABLE IF EXISTS attendance ADD COLUMN IF NOT EXISTS company TEXT;

CREATE INDEX IF NOT EXISTS idx_manpower_company_period ON manpower (company, month);
CREATE INDEX IF NOT EXISTS idx_daily_manpower_company_period ON daily_manpower (company, date);
CREATE INDEX IF NOT EXISTS idx_recruitment_company_period ON recruitment (company, month);
CREATE INDEX IF NOT EXISTS idx_hiring_company_period ON hiring (company, month);
CREATE INDEX IF NOT EXISTS idx_separation_company_period ON separation (company, last_working_day);
CREATE INDEX IF NOT EXISTS idx_attendance_company_period ON attendance (company, month);
CREATE INDEX IF NOT EXISTS idx_electricity_company_period ON electricity (company, month);
CREATE INDEX IF NOT EXISTS idx_canteen_company_period ON canteen (company, month);
CREATE INDEX IF NOT EXISTS idx_engagement_company_period ON engagement (company, date);
CREATE INDEX IF NOT EXISTS idx_training_company_period ON training (company, training_date);
CREATE INDEX IF NOT EXISTS idx_retirement_company_period ON retirement (company, retirement_date);
CREATE INDEX IF NOT EXISTS idx_healthcheck_company_period ON healthcheck (company, as_of_date);

-- LEGAL DOCUMENTS MODULE
CREATE TABLE IF NOT EXISTS licenses (
  id SERIAL PRIMARY KEY,
  license_name TEXT NOT NULL,
  description TEXT,
  valid_from DATE,
  valid_till DATE,
  time_period TEXT,
  renewal_date DATE,
  remarks TEXT,
  company TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Ensure columns exist in databases created earlier
ALTER TABLE licenses ADD COLUMN IF NOT EXISTS license_name TEXT;
ALTER TABLE licenses ADD COLUMN IF NOT EXISTS description TEXT;
ALTER TABLE licenses ADD COLUMN IF NOT EXISTS valid_from DATE;
ALTER TABLE licenses ADD COLUMN IF NOT EXISTS valid_till DATE;
ALTER TABLE licenses ADD COLUMN IF NOT EXISTS time_period TEXT;
ALTER TABLE licenses ADD COLUMN IF NOT EXISTS renewal_date DATE;
ALTER TABLE licenses ADD COLUMN IF NOT EXISTS remarks TEXT;
ALTER TABLE licenses ADD COLUMN IF NOT EXISTS company TEXT;
ALTER TABLE licenses ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE licenses ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE IF EXISTS compliances_agreements ADD COLUMN IF NOT EXISTS month TEXT;
ALTER TABLE IF EXISTS compliances_agreements ADD COLUMN IF NOT EXISTS submission_target_date DATE;
ALTER TABLE IF EXISTS compliances_agreements ADD COLUMN IF NOT EXISTS submission_date DATE;
ALTER TABLE IF EXISTS compliances_agreements ADD COLUMN IF NOT EXISTS status TEXT;
ALTER TABLE public.licenses
ADD COLUMN IF NOT EXISTS document_no TEXT;

-- Document attachments for Legal Documents (license) records
CREATE TABLE IF NOT EXISTS license_documents (
  license_id INTEGER PRIMARY KEY REFERENCES licenses(id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  file_size INTEGER NOT NULL,
  content BYTEA NOT NULL,
  uploaded_by TEXT,
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
