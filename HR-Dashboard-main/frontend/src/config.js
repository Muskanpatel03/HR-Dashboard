import {
  Factory,
  Briefcase,
  UserPlus,
  UserMinus,
  Landmark,
  Wallet,
  CalendarClock,
  Zap,
  UtensilsCrossed,
  HeartPulse,
  PartyPopper,
  ClipboardList,
  Shield,
  CalendarDays,
  FileCheck,
  ShieldCheck,
} from 'lucide-react';

import {
  RETAIN_SHORT_MONTHS,
  RETAIN_LONG_MONTHS,
  EARLY_EXIT_DAYS,
  timeToFill,
} from './linkedData';

export const C = {
  ink: '#38264D',       // primary text and heading color
  navy: '#4C2B83',
  navyHover: '#5A3A91',
  navyActive: '#684AA0',
  navyBorder: '#3E216F',
  navyHighlight: '#BDA8D7',
  navyTint: '#EEE8F5',
  navyWash: '#F7F4FA',
  navyLine: '#D9CFE5',
  navyText: '#E7DFF0',
  navyMuted: '#C7B7D9',
  panel: '#FFFFFF',     // sidebar / header background
  paper: '#F7F4FA',     // page background
  card: '#FFFFFF',
  line: '#D9CFE5',
  steel: '#4C2B83',     // primary accent
  steelTint: '#F0EAF7', // light purple wash for active nav / badges
  amber: '#C97F1E',
  amberTint: '#FBF1DF',
  rust: '#B04A34',
  moss: '#347B43',
  ink2: '#746B7D',
};

export const FONT_HEAD = "'Arial Narrow', 'Roboto Condensed', 'Segoe UI', sans-serif";
export const FONT_BODY = "'Segoe UI', system-ui, sans-serif";
export const FONT_MONO = "ui-monospace, 'Cascadia Code', 'Courier New', monospace";

export const COMPANY_OPTIONS = [
  { id: 'Automat Industries (Site 4)', label: 'Automat Industries (Site 4)', shortLabel: 'Site 4', accent: 'hsl(267, 50%, 42%)' },
  { id: 'Automat Irrigation', label: 'Automat Irrigation', shortLabel: 'Irrigation', accent: 'hsl(132, 41%, 37%)' },
  { id: 'Smith', label: 'Smith', shortLabel: 'Smith', accent: 'hsl(270, 32%, 56%)' },
  { id: 'HO', label: 'HO', shortLabel: 'Head Office', accent: 'hsl(140, 24%, 44%)' },
];

export const apiModuleKey = (moduleKey) => (
  moduleKey === 'Compliances/Agreements' ? 'compliances' : moduleKey
);


export const RECRUITMENT_STAGES = [
  'Requirement', 'Sourcing', 'Screening', 'Shortlisted', 'Interview Scheduled',
  'Interviewed', 'Selected', 'Offer', 'Joined', 'Rejected', 'Not Joined',
];

const latestHealthcheckSnapshotRows = (rows) => {
  const latestByCompany = new Map();
  rows.forEach((row) => {
    const company = String(row.company || '');
    const current = latestByCompany.get(company);
    const snapshotDate = String(row.asOfDate || row.dateOfUsage || '');
    const usageDate = String(row.dateOfUsage || '');
    if (!current || snapshotDate > current.snapshotDate ||
      (snapshotDate === current.snapshotDate && usageDate > current.usageDate) ||
      (snapshotDate === current.snapshotDate && usageDate === current.usageDate && Number(row.id || 0) > Number(current.row.id || 0))) {
      latestByCompany.set(company, { row, snapshotDate, usageDate });
    }
  });
  return [...latestByCompany.values()].map(({ row }) => row);
};

const totalLatestHealthcheckField = (fieldName) => (rows) => latestHealthcheckSnapshotRows(rows)
  .reduce((total, row) => total + (Number(row[fieldName]) || 0), 0);

// Master Department list — used everywhere a "Department" dropdown appears.
export const DEPARTMENTS = [
  'ACCOUNT & FINANCE', 'ADMIN', 'CEO OFFICE',
  { value: 'Civil Maintainance', label: 'CIVIL MAINTAINANCE' },
  'DISPATCH', 'EXPORTS', 'HUMAN RESOURCE', 'INVENTORY CONTROL', 'IT', 'LOGISTICS',
  'MAINTENANCE', 'MARKETING', 'NPD', 'O & M',
  { value: 'PANTRY', label: 'PANTRY' },
  'PRODUCTION', 'PROJECTS', 'PURCHASE', 'QC_SHOP FLOOR', 'QUALITY', 'QUALITY CONTROL', 'R&D',
  'SALES', 'SALES_CENTRAL', { value: 'Sales_HO', label: 'SALES_HO' },
  { value: 'Sales_Hyderabad', label: 'SALES_HYDERABAD' },
  'TOOL ROOM', 'WAREHOUSE', { value: 'Water Meter', label: 'WATER METER' },
];

export const IRRIGATION_DIRECT_MANPOWER_DEPARTMENTS = [
  'Assembly', 'Moulding', 'PVC Tube (Extrusion)', 'Sand Media Filter',
];

export const IRRIGATION_INDIRECT_MANPOWER_DEPARTMENTS = [
  'Tool Room', 'Staff', 'Operation/Production', 'QA office worker / Lab worker/PMG', 'Store',
  'Dispatch', 'Export', 'Warehouse', 'Maintenance', 'Lift Operator', 'Civil', 'NPD', 'Project',
  'Sales & Logistic', 'Purchase', 'Account', 'Housekeeping', 'Pantry', 'Admin', 'Driver',
  'Gardner', 'Canteen', 'Naps Supervisor', 'Security',
];
const IRRIGATION_MANPOWER_DEPARTMENTS = [
  'Accounts', 'Assembly', 'Civil', 'Dispatch', 'Export', 'HR & Admin', 'IOT', 'IT',
  'Maintenance', 'Management', 'Moulding', 'NPD', 'Operation', 'PPC', 'Production',
  'Project', 'Purchase', 'PVC Tube', 'Quality', 'Roto Moulding', 'Sales & Logistic',
  'Store', 'Supporting Staff', 'ToolRoom', 'Ware House',
];
const departmentOptionsForCompany = (values) => values.company === 'Automat Irrigation'
  ? IRRIGATION_MANPOWER_DEPARTMENTS
  : DEPARTMENTS;

// Master Designation list — used for the Designation dropdown (User Management).
export const DESIGNATIONS = [
  'A.G.M', 'AREA MANAGER', 'Area Manager (Lanscape & Automation)', 'ASSISTANT',
  'ASSISTANT MANAGER', 'Assistant Technical Manager Automation',
  'ASST. MANAGER MARKETING', 'AUTOMATION TECHNICIAN', 'BLEDER', 'COORDINATOR',
  'Deputy General Manager', 'DEPUTY MANAGER', 'DEPUTY MANAGER MARKETING', 'Recruiter',
  'DESIGN ENGINEER', 'DESIGNER', 'DIRECTOR', 'DRIVER', 'ELECTRICIAN',
  'ENGINEER', 'EXECUTIVE', 'GENERAL MANAGER', 'GUARD', 'HELPER', 'HOD',
  'INSPECTOR', 'Junior Executive', 'JUNIOR TECHNICIAN', 'LAB ASSISTANT',
  'LAB INCHARGE', 'MANAGER', 'MANAGING DIRECTOR', 'Mgt.-Trainee',
  'OFFICER SECURITY', 'OPERATOR', 'PAINTER', 'Peon', 'PLUMBER', 'PRESIDENT',
  'QUALITY INSPECTOR', 'Receptionist', 'REGIONAL MANAGER',
  'RESPONSE EXECUTIVE', 'SALES CORDINATOR', 'Sales Engineer',
  'Sales Engineer (Smart Irrigation)', 'SALES EXECUTIVE', 'Sales Head',
  'Sales Technician', 'Sales Technician (Automation)', 'Site Supervisor',
  'Site Supervisor ( Automation)', 'Sn.Supervisor', 'SR. AUTOMATION TECHNICIAN',
  'Sr. Designer', 'SR. ENGINEER', 'SR. EXECUTIVE', 'SR. MANAGER',
  'Sr. Sales Coordinator', 'Sr. Site Supervisor', 'Sr. Technician',
  'STORE ASSISTANT', 'STORE EXECUTIVE', 'SUPERVISOR', 'TEAM MEMBER -IB',
  'TECHNICIAN', 'Technician cum Driver', 'Territory Manager', 'WORKER',
  'Zonal Head', 'ZONAL MANAGER',
];
export const DESIGNATIONS_DISPLAY = DESIGNATIONS.map((d) => d.toLowerCase() === 'recruiter' ? 'Recruiter' : d.toUpperCase());

// Manpower Plan vs Actual: each record carries both the planned headcount
// and the actual headcount for that month/location/department, so variance
// can be computed directly instead of needing two separate rows.

// Must match backend/src/config/roles.js — this static object is now only
// the FIRST-RUN SEED / offline fallback. Once logged in, the app uses the
// live, admin-editable permissions returned by the server (user.roleAccess)
// in preference to this. See ROLE_META below for admin-editable metadata.
export const ROLES = {
  Administrator: { modules: 'all', edit: 'all' },
    'HR Manager': {
    modules: ['dashboard', 'manpower', 'recruitment', 'hiring', 'separation', 'retirement', 'healthcheck', 'engagement', 'training', 'attendance'],
    edit: ['manpower', 'recruitment', 'hiring', 'separation', 'retirement', 'healthcheck', 'engagement', 'training', 'attendance'],
  },

  'Plant Head': {
    modules: ['dashboard', 'manpower', 'attendance', 'engagement', 'healthcheck', 'retirement'],
    edit: ['manpower', 'attendance', 'engagement','training', 'healthcheck'],
  },
  Recruiter: { modules: ['dashboard', 'recruitment', 'hiring'], edit: ['recruitment', 'hiring'] },
    'Finance & Accounts': { modules: ['dashboard', 'loanSummary', 'electricity', 'canteen'], edit: ['loanSummary', 'electricity', 'canteen'] },
  'Plant Operations': { modules: ['dashboard', 'electricity', 'canteen', 'attendance'], edit: ['electricity', 'canteen', 'training', 'attendance'] },
  Management: { modules: 'all', edit: [] },
  // Public self-signup default only — excludes Audit Trail and User
  // Management (staff emails/roles) since these shouldn't be public.
   Viewer: {
    modules: ['dashboard', 'manpower', 'recruitment', 'hiring', 'separation', 'loanSummary', 'retirement', 'electricity', 'canteen', 'healthcheck', 'engagement','training', 'attendance'],
    edit: [],
  },
};

// Roles an Administrator can hand out via User Management. Viewer is excluded —
// it is only ever granted through public self-signup (enforced server-side too).
export const ASSIGNABLE_ROLES = [
  ...Object.keys(ROLES).filter((r) => r !== 'Viewer'),
  ...DESIGNATIONS_DISPLAY,
];
// Must match backend/src/config/modules.js field names (js side)
export const MODULES = [
   { key: 'manpower', label: 'Manpower', icon: Factory, showTotals: true, wrapHeaders: true, fields: [
    { name: 'month', label: 'Month', type: 'month' },
  { name: 'entryDate', label: 'Specific Day', type: 'date' },
      {
        name: 'location', label: 'Location', type: 'text',
        optionsFor: (values) => values.company === 'Automat Irrigation' ? ['Irrigation/Haridwar'] : [],
      },
    {
      name: 'department', label: 'Department', type: 'select',
      optionsFor: (values) => values.company === 'Automat Irrigation'
        ? IRRIGATION_MANPOWER_DEPARTMENTS
        : DEPARTMENTS,
    },
    { name: 'plannedDirectCount', label: 'Planned Direct', type: 'number' },
    { name: 'plannedIndirectCount', label: 'Planned Indirect', type: 'number' },
    { name: 'directCount', label: 'Actual Direct', type: 'number' },
    { name: 'indirectCount', label: 'Actual Indirect', type: 'number' },
    { name: 'plannedCostPerPerson', label: 'Planned Cost / Person (₹)', type: 'number', currency: true, noSum: true, weightFields: ['plannedDirectCount', 'plannedIndirectCount'] },
    { name: 'actualCostPerPerson', label: 'Actual Cost / Person (₹)', type: 'number', currency: true, noSum: true, weightFields: ['directCount', 'indirectCount'] },
  ]},
  { key: 'recruitment', label: 'Recruitment', icon: Briefcase, showTotals: true, wrapHeaders: true, fields: [
    { name: 'openingType', label: 'Opening Type', type: 'select', options: ['New', 'Replacement'] },
    { name: 'openingPosition', label: 'Position Name', type: 'text' },
    { name: 'designation', label: 'Designation', type: 'designation', options: DESIGNATIONS_DISPLAY },
    { name: 'numberOfPositions', label: 'No. of Open Positions', type: 'number' },
    { name: 'remarks', label: 'Remarks', type: 'text' },
    { name: 'month', label: 'Month', type: 'month' },
    { name: 'department', label: 'Department', type: 'select', optionsFor: departmentOptionsForCompany },
    { name: 'location', label: 'Location', type: 'text' },
    { name: 'shortlisted', label: 'Shortlisted', type: 'number' },
    { name: 'offered', label: 'Offered', type: 'number' },
    { name: 'status', label: 'Stage', type: 'select', options: RECRUITMENT_STAGES },
  ]},
  { key: 'hiring', label: 'Joined', icon: UserPlus, showTotals: true, wrapHeaders: true, fields: [
    { name: 'dateOfJoining', label: 'Date of Joining (DOJ)', type: 'date' },
    { name: 'employeeName', label: 'Employee Name', type: 'text' },
    { name: 'designation', label: 'Designation', type: 'designation', options: DESIGNATIONS_DISPLAY },
    { name: 'openingType', label: 'Joining Type', type: 'select', options: ['New', 'Replacement'] },
    { name: 'month', label: 'Month', type: 'month' },
    { name: 'department', label: 'Department', type: 'select', optionsFor: departmentOptionsForCompany },
    { name: 'location', label: 'Location', type: 'text' },
    { name: 'joined', label: 'Joined', type: 'number' },
  ]},
  { key: 'separation', label: 'Separation', icon: UserMinus, showTotals: true, wrapHeaders: true, fields: [
    { name: 'employeeName', label: 'Name', type: 'text' },
    { name: 'month', label: 'Month', type: 'month' },
    { name: 'department', label: 'Department', type: 'select', optionsFor: departmentOptionsForCompany },
    { name: 'reason', label: 'Reason', type: 'text' },
    { name: 'mode', label: 'Mode', type: 'text' },
    { name: 'location', label: 'Location', type: 'text' },
    { name: 'lastWorkingDay', label: 'LWD / Last Working Day', type: 'date' },
    { name: 'exit', label: 'Exit', type: 'select', options: ['Yes', 'No'] },
  ]},
  { key: 'loanSummary', label: 'Loan Summary', icon: Wallet, showTotals: true,  wrapHeaders: true, columnGroups: [
    { title: 'Budget & Corpus Position', fields: ['unit', 'budgetPersonal', 'budgetHome', 'availablePersonal', 'availableHome', 'takenPersonal', 'takenHome'] },
    { title: 'Recovery & Outstanding', fields: ['unit', 'recoveredFY2526', 'takenFY2526', 'takenFY2425', 'outstandingTillJul26'] },
  ], fields: [
        { name: 'unit', label: 'Unit', type: 'select', options: ['Site 4', 'Irrigation', 'Smith', 'Corporate'] },
    { name: 'budgetPersonal', label: 'Budget FY26-27 – Personal (₹ Lac)', type: 'number', currency: true, unit: 'lakh' },
    { name: 'budgetHome', label: 'Budget FY26-27 – Home (₹ Lac)', type: 'number', currency: true, unit: 'lakh' },
    { name: 'availablePersonal', label: 'Available Corpus Till Aug-26 – Personal (₹ Lac)', type: 'number', currency: true, unit: 'lakh' },
    { name: 'availableHome', label: 'Available Corpus Till Aug-26 – Home (₹ Lac)', type: 'number', currency: true, unit: 'lakh' },
    { name: 'takenPersonal', label: 'Loan Taken Till Aug-26 – Personal (₹ Lac)', type: 'number', currency: true, unit: 'lakh' },
    { name: 'takenHome', label: 'Loan Taken Till Aug-26 – Home (₹ Lac)', type: 'number', currency: true, unit: 'lakh' },
    { name: 'recoveredFY2526', label: 'Amount Recovered FY25-26 (₹ Lac)', type: 'number', currency: true, unit: 'lakh' },
    { name: 'takenFY2526', label: 'Loan Taken FY25-26 (₹ Lac)', type: 'number', currency: true, unit: 'lakh' },
    { name: 'takenFY2425', label: 'Loan Taken FY24-25 (₹ Lac)', type: 'number', currency: true, unit: 'lakh' },
    { name: 'outstandingTillJul26', label: 'Total Outstanding Till Jul-26 (₹ Lac)', type: 'number', currency: true, unit: 'lakh' },
  ]},
  
    {
    key: 'retirement',
    label: 'Retirement',
    icon: CalendarClock,
    defaultSort: { field: 'lastWorkingDay', dir: 'asc' },
    monthFilterField: 'lastWorkingDay',
    fields: [
      { name: 'employeeName', label: 'Employee', type: 'text' },
      { name: 'employeeId', label: 'Employee ID', type: 'text' },
      { name: 'designation', label: 'Designation', type: 'designation', options: DESIGNATIONS_DISPLAY },
      { name: 'department', label: 'Department', type: 'text' },
      { name: 'location', label: 'Location', type: 'text' },
      { name: 'criticality', label: 'Critical / General', type: 'select', options: ['Critical', 'General'] },
      { name: 'dateOfBirth', label: 'Date of Birth', type: 'date' },
      { name: 'lastWorkingDay', label: 'Last Working Day', type: 'date' },
    ],
  },
  { key: 'electricity', label: 'Electricity', icon: Zap, showTotals: true, wrapHeaders: true, fields: [
    { name: 'location', label: 'Location / Plant', type: 'text' },
    { name: 'month', label: 'Month', type: 'month' },
    { name: 'openingReading', label: 'Opening Reading', type: 'number' },
    { name: 'closingReading', label: 'Closing Reading', type: 'number' },
    { name: 'solarGeneration', label: 'Solar Generation (units)', type: 'number' },
    { name: 'billAmount', label: 'Bill Amount (₹)', type: 'number', currency: true },
    { name: 'remarks', label: 'Remarks', type: 'text' },
  ]},
  { key: 'canteen', label: 'Canteen', icon: UtensilsCrossed, showTotals: true, wrapHeaders: true, fields: [
    { name: 'month', label: 'Month', type: 'month' },
    { name: 'location', label: 'Location', type: 'text' },
    { name: 'monthlyBill', label: 'Monthly Bill (₹)', type: 'number', currency: true },
    { name: 'employeeRecovery', label: 'Employee Recovery (₹)', type: 'number', currency: true },
    { name: 'managementCoupon', label: 'Management Coupon (₹)', type: 'number', currency: true },
    { name: 'visitorsCustomers', label: 'Visitors/Customers', type: 'number' },
  ]},
  {
  key: 'healthcheck',
  label: 'Health Check',
  icon: HeartPulse,
  showTotals: true,
  wrapHeaders: true,
  monthFilterField: 'dateOfUsage',

  fields: [
    {
      name: 'employeeName',
      label: 'Employee Name',
      type: 'text'
    },
    {
      name: 'department',
      label: 'Department',
      type: 'select',
      optionsFor: departmentOptionsForCompany
    },
    {
      name: 'designation',
      label: 'Designation',
      type: 'designation',
      options: DESIGNATIONS_DISPLAY
    },
    {
      name: 'dateOfUsage',
      label: 'Date of Usage (DOU)',
      type: 'date'
    },
    {
      name: 'period',
      label: 'Month / Period',
      type: 'text'
    },
    {
      name: 'asOfDate',
      label: 'As of Date',
      type: 'date'
    },
    {
      name: 'totalCouponsPurchased',
      label: 'Total No. Coupons Purchased',
      type: 'number',
      total: totalLatestHealthcheckField('totalCouponsPurchased'),
    },
    {
      name: 'totalCouponsAvailable',
      label: 'Total No. of Coupons Available',
      type: 'number',
      total: totalLatestHealthcheckField('totalCouponsAvailable'),
    },
    {
      name: 'couponsAvailableHO',
      label: 'No. of Coupons Available (HO)',
      type: 'number'
    },
    {
      name: 'couponsAvailableIndustries',
      label: 'No. of Coupons Available (Industries)',
      type: 'number'
    }
  ]
},
  { key: 'engagement', label: 'Engagement', icon: PartyPopper, showTotals: true, wrapHeaders: true, fields: [
    { name: 'activityName', label: 'Activity', type: 'text' },
    { name: 'date', label: 'Date', type: 'date' },
    { name: 'department', label: 'Department', type: 'select', optionsFor: departmentOptionsForCompany },
    { name: 'location', label: 'Location', type: 'text' },
    { name: 'eligibleEmployees', label: 'Eligible Employees', type: 'number' },
    { name: 'participants', label: 'Participants', type: 'number' },
    { name: 'organizer', label: 'Organizer', type: 'text' },
    { name: 'cost', label: 'Cost (₹)', type: 'number', currency: true },
    { name: 'status', label: 'Status', type: 'select', options: ['Last Month', 'Current Month', 'Next Month', 'Completed'] },
  ]},
  {
  key: 'training',
  label: 'Training',
  icon: CalendarDays,
  showTotals: true, wrapHeaders: true, fields: [
    { name: 'section', label: 'Training Section', type: 'select', options: ['Behavioural', 'Technical', 'SME', 'Coach In', 'EHS'] },
    { name: 'trainingName', label: 'Training Name', type: 'text' },
    { name: 'location', label: 'Location', type: 'text' },
    { name: 'trainingDate', label: 'Training Date', type: 'date' },
    { name: 'trainer', label: 'Trainer', type: 'text' },
    { name: 'numberOfPeople', label: 'No. of People', type: 'number' },
    { name: 'averageRating', label: 'Average Rating', type: 'number' },
    { name: 'remarks', label: 'Remarks', type: 'text' },
  ],
},
  { key: 'attendance', label: 'Attendance', icon: ClipboardList, showTotals: true, wrapHeaders: true, computedAfterField: 'leave', fields: [
    { name: 'month', label: 'Month', type: 'month' },
    { name: 'department', label: 'Department', type: 'select', optionsFor: departmentOptionsForCompany },
    { name: 'location', label: 'Office / Location', type: 'select', options: ['Industries', 'Sales Project', 'Head Office (HO)', 'Corporate Office'], optionsFor: (values) => values.company === 'Automat Irrigation' ? ['Irrigation/Haridwar'] : values.company === 'Smith' ? ['Industries', 'Sales Project', 'Head Office (HO)', 'Corporate Office', 'Mohan Nagar'] : ['Industries', 'Sales Project', 'Head Office (HO)', 'Corporate Office'] },
    { name: 'totalWorkingDays', label: 'Working Days', type: 'number', step: '0.01' },
    { name: 'employeeStrength', label: 'Employee Strength', type: 'number' },
    { name: 'presentManDays', label: 'Present Man Days', type: 'number', step: '0.01' },
    { name: 'absentDays', label: 'Absent Employee-Days', type: 'number', step: '0.01' },
    { name: 'leave', label: 'Leave Days', type: 'number', step: '0.01' },
    { name: 'remarks', label: 'Remarks', type: 'text' },
  ]},
  
  { key: 'usersmgmt', label: 'User Management', icon: Shield, showTotals: true, wrapHeaders: true, fields: [
    { name: 'name', label: 'Name', type: 'text' },
    { name: 'email', label: 'Email', type: 'text' },
    { name: 'department', label: 'Department', type: 'select', optionsFor: departmentOptionsForCompany },
  { name: 'designation', label: 'Designation', type: 'designation', options: DESIGNATIONS_DISPLAY },
    { name: 'company', label: 'Company access', type: 'select', options: COMPANY_OPTIONS.map(({ id, label }) => ({ value: id, label })) },
    { name: 'companiesAccess', label: 'Additional company access', type: 'multiselect', options: COMPANY_OPTIONS.map(({ id, label }) => ({ value: id, label })) },
    { name: 'location', label: 'Location', type: 'text' },
    { name: 'status', label: 'Status', type: 'select', options: ['Active', 'Pending', 'Inactive'] },
        { name: 'password', label: 'Set Password', type: 'password' },
  ]},

  // LICENSE

  // LEGAL DOCUMENTS MODULE
  {
    key: 'license',
    label: 'Legal Documents',
    icon: FileCheck,
    showTotals: false,
    showSerialNumber: true,
    serialNumberLabel: 'Sr.No.',
    wrapHeaders: true,
   fields: [
  { name: 'licenseName', label: 'Legal Document Name', type: 'text', required: true },
  { name: 'documentNo', label: 'Document No.', type: 'text' },
  { name: 'validFrom', label: 'Valid From', type: 'date' },
  { name: 'validTill', label: 'Valid Till', type: 'date' },
  { name: 'timePeriod', label: 'Time Period', type: 'text' },
  { name: 'renewalDate', label: 'Next Review Date', type: 'date' },
  { name: 'description', label: 'Description', type: 'textarea' },
  { name: 'remarks', label: 'Remarks', type: 'textarea' },
],
  },


// Compliances/Agreements
{
  key: 'Compliances/Agreements',
  label: 'Compliances/Agreements',
  icon: ShieldCheck,
  showTotals: false,
  wrapHeaders: true,
  fields: [
    {
      name: 'complianceName',
      label: 'Compliance Name',
      type: 'text',
    },
    {
      name: 'description',
      label: 'Description',
      type: 'text',
    },
    { name: 'month', label: 'Month', type: 'text' },
    { name: 'submissionTargetDate', label: 'Submission Target Date', type: 'date' },
    { name: 'submissionDate', label: 'Submission Date', type: 'date' },
    {
      name: 'renewalDate',
      label: 'Renewal Date',
      type: 'date',
    },
    { name: 'status', label: 'Status', type: 'text' },
    {
      name: 'remarks',
      label: 'Remarks',
      type: 'text',
    },
  ],
},
];

const companyField = {
  name: 'company',
  label: 'Company',
  type: 'select',
  options: COMPANY_OPTIONS.map(({ id, label }) => ({ value: id, label })),
};

MODULES.forEach((module) => {
  if (module.key !== 'usersmgmt') module.fields.unshift(companyField);
});

const PRODUCTION_DAILY_DEPARTMENTS = [
  'PROD_AIPL', 'PROD_IND', 'PROD_MISC', 'DISPATCH', 'SHOP FLOOR_QC', 'O & M',
  'INVENTORY CONTROL /STORE', 'OTHERS_ROMIL JI', 'OUTSOURCES Welder & Carpenter, Other',
];

const NON_PRODUCTION_DAILY_DEPARTMENTS = [
  'QC & RD', 'Water Flow Meter', 'ACCOUNTS_DAY', 'PURCHASE_DAY', 'PROJECTS/ WAREHOUSE',
  'HR', 'ADMIN', 'PANTRY', 'GAURAD_SBD', 'DRIVER', 'GARDENER', 'HK', 'ABSOLUTE 4 SECURITY', 'IT', 'Hadar',
];

const SMITH_PRODUCTION_DAILY_DEPARTMENTS = [
  'Visual', 'CNC', 'Tool Room', 'Press Shop', 'Sliding Head', 'Traub', 'Prod-Secondary',
  'Marking', 'SPM', 'Vibroning & Buffing', 'Sec-Hobbing', 'Cent. Grinding',
  'Clamp Assembly', 'Mov. Assembly', 'Pres. Gauge', 'Elec. and Maint.',
];

const SMITH_NON_PRODUCTION_DAILY_DEPARTMENTS = [
  'Commercial Staff', 'Product Development', 'PPC', 'Quality', 'Admin Security',
  'Store', 'Canteen', 'House Keeping', 'Packing',
];

const getDailyManpowerDepartments = (company, departmentType) => {
  const production = company === 'Smith'
    ? SMITH_PRODUCTION_DAILY_DEPARTMENTS
    : company === 'all'
      ? [...PRODUCTION_DAILY_DEPARTMENTS, ...SMITH_PRODUCTION_DAILY_DEPARTMENTS]
      : PRODUCTION_DAILY_DEPARTMENTS;
  const nonProduction = company === 'Smith'
    ? SMITH_NON_PRODUCTION_DAILY_DEPARTMENTS
    : company === 'all'
      ? [...NON_PRODUCTION_DAILY_DEPARTMENTS, ...SMITH_NON_PRODUCTION_DAILY_DEPARTMENTS]
      : NON_PRODUCTION_DAILY_DEPARTMENTS;

  if (departmentType === 'Production') return production;
  if (departmentType === 'Non-Production') return nonProduction;
  return [...production, ...nonProduction];
};

export const DAILY_MANPOWER_CONFIG = {
  key: 'dailyManpower',
  label: 'Daily Manpower',
  showTotals: true,
  showSerialNumber: true,
  computedAfterField: 'nightShift',
  totalLabelField: 'departmentProduction',
  wrapHeaders: true,
  columnGroups: [
    {
      title: 'Production Department',
      filterField: 'departmentType',
      filterValue: 'Production',
      fields: ['date', 'departmentProduction', 'fixedManpower', 'dayShift', 'present', 'nightShift', 'absent', 'totalManpower', 'doubleShift'],
    },
    {
      title: 'Non-Production Department',
      filterField: 'departmentType',
      filterValue: 'Non-Production',
      fields: ['date', 'departmentProduction', 'fixedManpower', 'dayShift', 'present', 'nightShift', 'absent', 'totalManpower', 'doubleShift'],
    },
  ],
  fields: [
    { name: 'date', label: 'Date', type: 'date' },
    {
      name: 'departmentType', label: 'Department Type', type: 'select',
      optionsFor: (values) => values.company === 'Automat Irrigation'
        ? ['Direct Manpower', { value: 'IN-Direct Manpower', label: 'Indirect Manpower' }]
        : ['Production', 'Non-Production'],
    },
    {
      name: 'departmentProduction',
      label: 'Department',
      type: 'select',
      optionsFor: (values) => values.company === 'Automat Irrigation'
        ? values.departmentType === 'Direct Manpower'
          ? IRRIGATION_DIRECT_MANPOWER_DEPARTMENTS
          : values.departmentType === 'IN-Direct Manpower'
            ? IRRIGATION_INDIRECT_MANPOWER_DEPARTMENTS
            : [...IRRIGATION_DIRECT_MANPOWER_DEPARTMENTS, ...IRRIGATION_INDIRECT_MANPOWER_DEPARTMENTS]
        : getDailyManpowerDepartments(values.company, values.departmentType),
      resetOnChange: ['departmentType'],
    },
    { name: 'fixedManpower', label: 'Fix Manpower', type: 'number' },
    { name: 'dayShift', label: 'Day Shift', type: 'number' },
    { name: 'present', label: 'Present', type: 'number' },
    { name: 'nightShift', label: 'Night Shift', type: 'number' },
    { name: 'absent', label: 'Absent', type: 'number' },
    { name: 'totalManpower', label: 'Total', type: 'number' },
    { name: 'doubleShift', label: 'Double Shift', type: 'number' },
  ],
};

DAILY_MANPOWER_CONFIG.fields.unshift(companyField);

// Recruitment Analysis — shown only as a tab inside Recruitment (it is NOT in
// MODULES, so it gets no sidebar item of its own).
export const RECRUITMENT_ANALYSIS_CONFIG = {
  key: 'recruitmentAnalysis',
  label: 'Recruitment Analysis',
  showTotals: true,
  wrapHeaders: true,
  showSerialNumber: true,
  totalLabelField: 'candidateName',
  defaultSort: { field: 'mrfDate', dir: 'desc' },
  fields: [
    companyField,
    { name: 'candidateName', label: 'Candidate Name', type: 'text' },
    { name: 'position', label: 'Position', type: 'text' },
    { name: 'department', label: 'Department', type: 'select', optionsFor: departmentOptionsForCompany },
    { name: 'location', label: 'Location', type: 'text' },
    { name: 'mrfDate', label: 'MRF Received Date', type: 'date' },
    { name: 'hiringDate', label: 'Hiring Date', type: 'date' },
    { name: 'source', label: 'Source', type: 'select', options: ['Naukri', 'LinkedIn', 'Employee Referral', 'Consultant', 'Walk-in', 'Campus', 'Internal Job Posting', 'Other'] },
    { name: 'offers', label: 'Offers', type: 'select', options: ['Yes', 'No'] },
    { name: 'joined', label: 'Joined', type: 'select', options: ['Yes', 'No'] },
    { name: 'hiringCost', label: 'Hiring Cost (₹)', type: 'number', currency: true },
    { name: 'offerAccepted', label: 'Offer Accepted', type: 'select', options: ['Yes', 'No'] },
    { name: 'hireType', label: 'Hire Type', type: 'select', options: ['External', 'Internal'] },
    { name: 'retainedShort', label: `Retained ${RETAIN_SHORT_MONTHS} Months`, type: 'select', options: ['Yes', 'No'] },
    { name: 'retainedLong', label: `Retained ${RETAIN_LONG_MONTHS} Months`, type: 'select', options: ['Yes', 'No'] },
    { name: 'leftWithin90', label: `Left within ${EARLY_EXIT_DAYS} Days`, type: 'select', options: ['Yes', 'No'] },
  ],
};

export const MODULE_MAP = Object.fromEntries(MODULES.map((m) => [m.key, m]));
export const ALL_KEYS = MODULES.map((m) => m.key);

export function fmtMoney(n) {
  const v = Number(n) || 0;
  return '₹' + v.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

// Live "auto-calculated" fields — computed in the browser from whatever the
// user has typed so far (no save needed to see them). Shown in the Add/Edit
// form as read-only rows, and as extra read-only columns in the table.
// Each computed entry may also carry a `total(rows)` roll-up used for the
// section Total row and for the Monthly / Quarterly / Half-Yearly / Annual
// period summary. For additive values (counts, money) it sums the same
// underlying components across every row instead of adding the already-
// formatted per-row strings; for rate/percentage values it recomputes the
// ratio from the aggregated totals (a correct weighted figure, not a plain
// average of per-row percentages).
export const COMPUTED = {
  // Time to Fill is calculated (Hiring Date - MRF Received Date); the Joined
  // tab's date of joining is used if Hiring Date is blank.
  recruitmentAnalysis: [
    {
      name: 'timeToFill',
      label: 'Time to Fill (days)',
      compute: (v) => timeToFill(v) ?? '—',
      total: (rows) => {
        const t = rows.map(timeToFill).filter((x) => x !== null);
        return t.length ? `Avg ${Math.round(t.reduce((x, y) => x + y, 0) / t.length)}` : '';
      },
    },
  ],
  manpower: [
    {
      name: 'plannedTotal',
      label: 'Planned Total',
      compute: (v) => (num(v.plannedDirectCount) + num(v.plannedIndirectCount)).toLocaleString('en-IN'),
      total: (rows) => rows.reduce((s, v) => s + num(v.plannedDirectCount) + num(v.plannedIndirectCount), 0).toLocaleString('en-IN'),
    },
    {
      name: 'totalHeadcount',
      label: 'Actual Total',
      compute: (v) => (num(v.directCount) + num(v.indirectCount)).toLocaleString('en-IN'),
      total: (rows) => rows.reduce((s, v) => s + num(v.directCount) + num(v.indirectCount), 0).toLocaleString('en-IN'),
    },
    {
      name: 'variance',
      label: 'Variance (Actual − Planned)',
      compute: (v) => {
        const planned = num(v.plannedDirectCount) + num(v.plannedIndirectCount);
        const actual = num(v.directCount) + num(v.indirectCount);
        const diff = actual - planned;
        return `${diff > 0 ? '+' : ''}${diff.toLocaleString('en-IN')}`;
      },
      total: (rows) => {
        const planned = rows.reduce((s, v) => s + num(v.plannedDirectCount) + num(v.plannedIndirectCount), 0);
        const actual = rows.reduce((s, v) => s + num(v.directCount) + num(v.indirectCount), 0);
        const diff = actual - planned;
        return `${diff > 0 ? '+' : ''}${diff.toLocaleString('en-IN')}`;
      },
    },
    {
      name: 'plannedCost',
      label: 'Planned Cost (₹)',
      compute: (v) => fmtMoney((num(v.plannedDirectCount) + num(v.plannedIndirectCount)) * num(v.plannedCostPerPerson)),
      total: (rows) => fmtMoney(rows.reduce((s, v) => s + (num(v.plannedDirectCount) + num(v.plannedIndirectCount)) * num(v.plannedCostPerPerson), 0)),
    },
    {
      name: 'actualCost',
      label: 'Actual Cost (₹)',
      compute: (v) => fmtMoney((num(v.directCount) + num(v.indirectCount)) * num(v.actualCostPerPerson)),
      total: (rows) => fmtMoney(rows.reduce((s, v) => s + (num(v.directCount) + num(v.indirectCount)) * num(v.actualCostPerPerson), 0)),
    },
  ],
  dailyManpower: [
    {
      name: 'total',
      label: 'Total',
      compute: (row) => (num(row.dayShift) + (row.company === 'Smith' ? 0 : num(row.nightShift))).toLocaleString('en-IN'),
      total: (rows) => rows.reduce((sum, row) => sum + num(row.dayShift) + (row.company === 'Smith' ? 0 : num(row.nightShift)), 0).toLocaleString('en-IN'),
    },
  ],
   retirement: [
    {
      name: 'age',
      label: 'Age as on Date',
      compute: (row) => {
        if (!row.dateOfBirth) return '—';
        const dob = new Date(row.dateOfBirth);
        const today = new Date();
        let age = today.getFullYear() - dob.getFullYear();
        const monthDiff = today.getMonth() - dob.getMonth();
        if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < dob.getDate())) age--;
        return age >= 0 ? `${age} Years` : '—';
      },
    },
    {
      name: 'daysLeft',
      label: 'Days Left',
      compute: (row) => {
        if (!row.lastWorkingDay) return '—';
        const lwd = new Date(String(row.lastWorkingDay).slice(0, 10) + 'T00:00:00');
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const d = Math.round((lwd - today) / 86400000);
        return d < 0 ? 'Retired' : `${d} days`;
      },
    },
  ],
  retirement: [
  {
    name: 'age',
    label: 'Age as on Date',
    compute: (row) => {
      if (!row.dateOfBirth) return '—';

      const dob = new Date(row.dateOfBirth);
      const today = new Date();

      let age = today.getFullYear() - dob.getFullYear();

      const monthDiff = today.getMonth() - dob.getMonth();

      if (
        monthDiff < 0 ||
        (monthDiff === 0 && today.getDate() < dob.getDate())
      ) {
        age--;
      }

      return age >= 0 ? `${age} Years` : '—';
    }
  }
],
  electricity: [
    {
      name: 'consumption',
      label: 'Consumption (units)',
      compute: (v) => {
        const units = num(v.closingReading) - num(v.openingReading);
        return units >= 0 && (v.openingReading || v.closingReading) ? units.toLocaleString('en-IN') : '—';
      },
      total: (rows) => rows.reduce((s, v) => s + Math.max(0, num(v.closingReading) - num(v.openingReading)), 0).toLocaleString('en-IN'),
    },
    {
      name: 'costPerUnit',
      label: 'Cost per Unit',
      compute: (v) => {
        const units = num(v.closingReading) - num(v.openingReading);
        return units > 0 ? '₹' + (num(v.billAmount) / units).toFixed(2) : '—';
      },
      total: (rows) => {
        const units = rows.reduce((s, v) => s + Math.max(0, num(v.closingReading) - num(v.openingReading)), 0);
        const bill = rows.reduce((s, v) => s + num(v.billAmount), 0);
        return units > 0 ? '₹' + (bill / units).toFixed(2) : '—';
      },
    },
  ],
  canteen: [
    {
      name: 'companyContribution',
      label: 'Company Contribution',
      compute: (v) => fmtMoney(Math.max(0, num(v.monthlyBill) - num(v.employeeRecovery))),
      total: (rows) => fmtMoney(rows.reduce((s, v) => s + Math.max(0, num(v.monthlyBill) - num(v.employeeRecovery)), 0)),
    },
  ],

  attendance: [
    {
      name: 'totalManDays',
      label: 'Total Man Days',
      afterField: 'employeeStrength',
      compute: (v) => (num(v.totalWorkingDays) * num(v.employeeStrength)).toLocaleString('en-IN'),
      total: (rows) => rows.reduce((sum, v) => sum + num(v.totalWorkingDays) * num(v.employeeStrength), 0).toLocaleString('en-IN'),
    },
    {
      name: 'absenteeismPct',
      label: 'Absenteeism %',
      compute: (v) => {
        const available = num(v.totalWorkingDays) * num(v.employeeStrength);
        return available > 0 ? ((num(v.absentDays) / available) * 100).toFixed(2) + '%' : '—';
      },
      total: (rows) => {
        const totalWorkingDays = rows.reduce((s, v) => s + num(v.totalWorkingDays), 0);
        const totalEmployeeStrength = rows.reduce((s, v) => s + num(v.employeeStrength), 0);
        const available = totalWorkingDays * totalEmployeeStrength;
        const absent = rows.reduce((s, v) => s + num(v.absentDays), 0);
        return available > 0 ? ((absent / available) * 100).toFixed(2) + '%' : '—';
      },
    },
  ],
  engagement: [
    {
      name: 'participationPct',
      label: 'Participation %',
      compute: (v) => (num(v.eligibleEmployees) > 0 ? ((num(v.participants) / num(v.eligibleEmployees)) * 100).toFixed(2) + '%' : '—'),
      total: (rows) => {
        const eligible = rows.reduce((s, v) => s + num(v.eligibleEmployees), 0);
        const participants = rows.reduce((s, v) => s + num(v.participants), 0);
        return eligible > 0 ? ((participants / eligible) * 100).toFixed(2) + '%' : '—';
      },
    },
  ],
};
// One summary chart per module, shown at the top of that module's own page
// (not the dashboard). "bar" groups records by a field and sums/counts a
// value; "pie" does the same but renders as a percentage pie.
export const CHARTS = {
    manpower: {
      type: 'bar',
      title: 'Planned vs Actual headcount by location',
      groupBy: 'location',
      series: [
        { key: 'planned', label: 'Planned', fields: ['plannedDirectCount', 'plannedIndirectCount'] },
        { key: 'actual', label: 'Actual', fields: ['directCount', 'indirectCount'] },
      ],
    },
  recruitment: { type: 'bar', title: 'Open Positions by Month', groupBy: 'month', aggregate: 'sum', valueField: 'numberOfPositions' },
  hiring: { type: 'bar', title: 'Joined by Department', groupBy: 'department', aggregate: 'sum', valueField: 'joined' },
  separation: { type: 'pie', title: 'Separations by type', groupBy: 'type', aggregate: 'count' },
  loanSummary: { type: 'bar', title: 'Outstanding by unit (₹ Lac)', groupBy: 'unit', aggregate: 'sum', valueField: 'outstandingTillJul26' },
  electricity: { type: 'bar', title: 'Bill amount by location', groupBy: 'location', aggregate: 'sum', valueField: 'billAmount' },
  canteen: { type: 'bar', title: 'Monthly bill by location', groupBy: 'location', aggregate: 'sum', valueField: 'monthlyBill' },
  healthcheck: { type: 'pie', title: 'Status breakdown', groupBy: 'status', aggregate: 'count' },
  engagement: { type: 'bar', title: 'Participants by activity', groupBy: 'activityName', aggregate: 'sum', valueField: 'participants' },
  attendance: { type: 'bar', title: 'Absent days by department', groupBy: 'department', aggregate: 'sum', valueField: 'absentDays' },
  usersmgmt: { type: 'pie', title: 'Accounts by role', groupBy: 'role', aggregate: 'count' },
};
