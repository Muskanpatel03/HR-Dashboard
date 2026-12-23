import React, {
  lazy,
  Suspense,
  useEffect,
  useState,
  useCallback,
  useMemo,
} from "react";

import {
  Search,
  Plus,
  Pencil,
  Trash2,
  AlertCircle,
  Download,
  Upload,
  FileText,
  Paperclip,
} from "lucide-react";

import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
  Legend,
} from "recharts";

import api from "../api";
import RecordForm from "./RecordForm";
import PeriodSummary from "./PeriodSummary";

const ExcelImport = lazy(() => import('./ExcelImport'));
const PdfImport = lazy(() => import('./PdfImport'));

import {
  C,
  FONT_BODY,
  FONT_HEAD,
  FONT_MONO,
  COMPUTED,
  CHARTS,
  COMPANY_OPTIONS,
  DAILY_MANPOWER_CONFIG,
  IRRIGATION_DIRECT_MANPOWER_DEPARTMENTS,
  IRRIGATION_INDIRECT_MANPOWER_DEPARTMENTS,
  apiModuleKey,
  fmtMoney,
} from "../config";


// ============================================================
// CHART COLORS
// ============================================================

const PIE_COLORS = [
  C.steel,
  C.moss,
  "#9477B5",
  "#70A478",
  "#BDA8D7",
  "#A2C6A7",
];


// ============================================================
// CHART AGGREGATION
// ============================================================

function companyChartLabel(companyId) {
  const company = COMPANY_OPTIONS.find((option) => option.id === companyId);
  if (!company) return companyId || "Unknown company";
  return company.id === "HO" ? "HO / Corporate" : company.label;
}

function aggregate(records, chartConf, byCompany = false) {
  const map = {};

  records.forEach((record) => {
    const category = record[chartConf.groupBy] || "—";
    const company = companyChartLabel(record.company);
    const key = byCompany ? company || "Unknown company" : category;

    if (!map[key]) {
      map[key] = {
        name: key,
      };

      if (chartConf.series) {
        chartConf.series.forEach((s) => {
          map[key][s.key] = 0;
        });
      }
    }

    if (chartConf.series) {
      chartConf.series.forEach((s) => {
        map[key][s.key] += s.fields.reduce(
          (sum, field) =>
            sum + (Number(record[field]) || 0),
          0
        );
      });
    } else {
      let value = 1;

      if (chartConf.aggregate === "sum") {
        if (Array.isArray(chartConf.valueField)) {
          value = chartConf.valueField.reduce(
            (sum, field) =>
              sum + (Number(record[field]) || 0),
            0
          );
        } else {
          value =
            Number(record[chartConf.valueField]) || 0;
        }
      }

      map[key].value =
        (map[key].value || 0) + value;
    }
  });

  const values = Object.values(map);
  const companyOrder = new Map(COMPANY_OPTIONS.map((company, index) => [companyChartLabel(company.id), index]));
  return byCompany
    ? values.sort((a, b) => (companyOrder.get(a.name) ?? Infinity) - (companyOrder.get(b.name) ?? Infinity))
    : values;
}

const PERIODS = ["Monthly", "Quarterly", "Half-Yearly", "Annual"];

function defaultSortFor(config) {
  if (config.defaultSort) return config.defaultSort;
  const firstChronologicalField = config.fields.find((field) =>
    field.type === "month" || field.type === "date"
  );
  return firstChronologicalField
    ? { field: firstChronologicalField.name, dir: "asc" }
    : null;
}

// Financial year = April to March (same as the rest of the dashboard).
// Q1 = Apr-Jun, Q2 = Jul-Sep, Q3 = Oct-Dec, Q4 = Jan-Mar. H1 = Apr-Sep, H2 = Oct-Mar.
function periodKey(monthStr, period) {
  const [y, m] = String(monthStr || "").split("-").map(Number);
  if (!y || !m) return { key: "0000", label: "Unspecified" };
  const fy = m >= 4 ? y : y - 1;
  const fyLabel = `FY${fy}-${String((fy + 1) % 100).padStart(2, "0")}`;
  const idx = (m + 8) % 12; // Apr = 0 ... Mar = 11
  if (period === "Quarterly") { const q = Math.floor(idx / 3) + 1; return { key: `${fy}-Q${q}`, label: `Q${q} ${fyLabel}` }; }
  if (period === "Half-Yearly") { const h = idx < 6 ? 1 : 2; return { key: `${fy}-H${h}`, label: `H${h} ${fyLabel}` }; }
  return { key: `${fy}`, label: fyLabel };
}

// Manpower headcount is a snapshot, not a flow: for a quarter / half-year / year
// (or any group spanning several months) use only the LATEST month's headcount
// instead of adding every month together. Inside that month the monthly entry is
// used when present, otherwise the latest "Specific Day" entry (no double count).
const effMonth = (r) =>
  r.entryDate ? String(r.entryDate).slice(0, 7) : String(r.month || "").slice(0, 7);

function latestSnapshotRows(rows) {
  let latest = "";
  rows.forEach((r) => { const m = effMonth(r); if (m > latest) latest = m; });
  if (!latest) return rows;
  const inMonth = rows.filter((r) => effMonth(r) === latest);
  const monthly = inMonth.filter((r) => !r.entryDate);
  if (monthly.length) return monthly;
  let latestDay = "";
  inMonth.forEach((r) => { const d = String(r.entryDate).slice(0, 10); if (d > latestDay) latestDay = d; });
  return inMonth.filter((r) => String(r.entryDate).slice(0, 10) === latestDay);
}

// Fields that are headcount snapshots (not additive across months), per module.
const SNAPSHOT_FIELDS = {
  manpower: ["plannedDirectCount", "plannedIndirectCount", "directCount", "indirectCount"],
};

// Weighted average of a per-head rate field (noSum): sum(rate*weight)/sum(weight)
function weightedAvg(rows, f) {
  let num = 0, den = 0;
  rows.forEach((r) => {
    if (r[f.name] === undefined || r[f.name] === null || r[f.name] === "") return;
    const w = f.weightFields.reduce((s, k) => s + (Number(r[k]) || 0), 0);
    num += (Number(r[f.name]) || 0) * w;
    den += w;
  });
  return den > 0 ? Math.round((num / den) * 100) / 100 : 0;
}

// Rolls monthly rows up to quarter / half-year / year.
// Numbers are summed; noSum rate fields are blended by headcount.
// Rows stay separate per location/department (every non-numeric column).
function rollupByPeriod(rows, fields, periodName, period, moduleKey) {
  const sums = fields.filter((f) => f.type === "number" && !f.noSum);
  const rates = fields.filter((f) => f.noSum && f.weightFields);
  const dims = fields.filter((f) => f.name !== periodName && f.type !== "number" && f.type !== "password");
  const groups = {};
  rows.forEach((r) => {
    const { key, label } = periodKey(r[periodName], period);
    const gk = key + "::" + dims.map((f) => r[f.name] ?? "").join("|");
    if (!groups[gk]) {
      groups[gk] = { id: gk, _key: key, _src: [], [periodName]: label };
      dims.forEach((f) => { groups[gk][f.name] = r[f.name]; });
      sums.forEach((f) => { groups[gk][f.name] = 0; });
    }
    const g = groups[gk];
    g._src.push(r);
    sums.forEach((f) => { g[f.name] += Number(r[f.name]) || 0; });
  });
  return Object.values(groups)
    .map((g) => {
      rates.forEach((f) => { g[f.name] = weightedAvg(g._src, f); });
      (SNAPSHOT_FIELDS[moduleKey] || []).forEach((name) => {
        if (g[name] === undefined) return;
        g[name] = latestSnapshotRows(g._src).reduce((s, r) => s + (Number(r[name]) || 0), 0);
      });
      return g;
    })
    .sort((a, b) => a._key.localeCompare(b._key));
}
// ============================================================
// CSV ESCAPE
// ============================================================

function csvEscape(value) {
  const stringValue = String(value ?? "");

  return /[",\n]/.test(stringValue)
    ? `"${stringValue.replace(/"/g, '""')}"`
    : stringValue;
}


// ============================================================
// DATE / MONTH HELPERS
//
// Converts:
// 1968-07-01  (or 1968-07-01T00:00:00.000Z)
//
// Into:
// 01-07-1968
// ============================================================

const MONTH_LABELS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
const monthKeyOf = (v) => (v ? String(v).slice(0, 7) : "");
const monthLabel = (key) => {
  const [y, m] = key.split("-");
  return `${MONTH_LABELS[Number(m) - 1]} ${y}`;
};
const LOAN_HEADING_STORAGE_KEY = "loan-summary-heading-periods";
function currentIndianPeriod() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit",
  }).formatToParts(new Date());
  const year = Number(parts.find((part) => part.type === "year")?.value);
  const month = Number(parts.find((part) => part.type === "month")?.value);
  return { year, month, monthKey: `${year}-${String(month).padStart(2, "0")}` };
}

function previousMonthKey(monthKey) {
  const [year, month] = monthKey.split("-").map(Number);
  const previous = new Date(Date.UTC(year, month - 2, 1));
  return `${previous.getUTCFullYear()}-${String(previous.getUTCMonth() + 1).padStart(2, "0")}`;
}

const CURRENT_INDIAN_PERIOD = currentIndianPeriod();
const CURRENT_FY_START = CURRENT_INDIAN_PERIOD.month >= 4
  ? CURRENT_INDIAN_PERIOD.year
  : CURRENT_INDIAN_PERIOD.year - 1;
const DEFAULT_LOAN_HEADING_SETTINGS = {
  budgetYear: CURRENT_FY_START,
  recoveryYear: CURRENT_FY_START - 1,
  historicalYear: CURRENT_FY_START - 2,
  corpusMonth: CURRENT_INDIAN_PERIOD.monthKey,
  outstandingMonth: previousMonthKey(CURRENT_INDIAN_PERIOD.monthKey),
};

function readLoanHeadingSettings() {
  try {
    const stored = JSON.parse(localStorage.getItem(LOAN_HEADING_STORAGE_KEY) || "{}");
    const legacyDefaults = {
      budgetYear: 2026,
      recoveryYear: 2025,
      historicalYear: 2024,
      corpusMonth: "2026-08",
      outstandingMonth: "2026-07",
    };
    Object.entries(legacyDefaults).forEach(([key, value]) => {
      if (stored[key] === value) stored[key] = DEFAULT_LOAN_HEADING_SETTINGS[key];
    });
    return {
      ...DEFAULT_LOAN_HEADING_SETTINGS,
      ...stored,
    };
  } catch {
    return DEFAULT_LOAN_HEADING_SETTINGS;
  }
}

function fiscalYearLabel(year) {
  const start = Number(year);
  return `FY${String(start).slice(-2)}-${String(start + 1).slice(-2)}`;
}

function monthHeading(month) {
  const [year, monthNumber] = String(month).split("-").map(Number);
  return year && monthNumber >= 1 && monthNumber <= 12
    ? `${MONTH_LABELS[monthNumber - 1]}-${String(year).slice(-2)}`
    : "—";
}

function formatDate(value) {
  if (!value) return "—";
  const m = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}-${m[2]}-${m[1]}`;

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return String(value);
  }

  const day = String(
    date.getUTCDate()
  ).padStart(2, "0");

  const month = String(
    date.getUTCMonth() + 1
  ).padStart(2, "0");

  const year = date.getUTCFullYear();

  return `${day}-${month}-${year}`;
}


// ============================================================
// TABLE VALUE FORMATTER
// ============================================================

function formatCellValue(value, type) {
  if (
    value === undefined ||
    value === null ||
    value === ""
  ) {
    return "—";
  }

  if (type === "date") {
    return formatDate(value);
  }

  if (type === "number") {
    return Number(value).toLocaleString(
      "en-IN",
      { minimumFractionDigits: 0, maximumFractionDigits: 2 }
    );
  }

  return String(value);
}


// ============================================================
// CSV DOWNLOAD
// ============================================================

function downloadCSV(
  moduleKey,
  visibleFields,
  computedFields,
  rows
) {
  const attendanceRemarksLast =
    moduleKey === "attendance" &&
    visibleFields.some((field) => field.name === "remarks");
  const csvVisibleFields = attendanceRemarksLast
    ? [
        ...visibleFields.filter((field) => field.name !== "remarks"),
        ...computedFields,
        ...visibleFields.filter((field) => field.name === "remarks"),
      ]
    : [
        ...visibleFields,
        ...computedFields,
      ];
  const headers = [
    ...csvVisibleFields.map((field) => field.label),
  ];

  const lines = [
    headers.map(csvEscape).join(","),
  ];

  rows.forEach((record) => {
    const values = csvVisibleFields.map((field) => {
      const value =
        field.compute
          ? field.compute(record)
          : field.type === "date"
            ? formatDate(record[field.name])
            : record[field.name];

      return csvEscape(value);
    });

    lines.push(values.join(","));
  });

  const blob = new Blob(
    [lines.join("\n")],
    {
      type: "text/csv;charset=utf-8;",
    }
  );

  const url =
    URL.createObjectURL(blob);

  const link =
    document.createElement("a");

  link.href = url;

  link.download =
    `${moduleKey}-export-${new Date()
      .toISOString()
      .slice(0, 10)}.csv`;

  document.body.appendChild(link);

  link.click();

  link.remove();

  URL.revokeObjectURL(url);
}


// ============================================================
// MODULE CHART
// ============================================================

function ModuleChart({
  config,
  records,
  companyId,
}) {
  const chartConf =
    CHARTS[config.key];
  const byCompany = companyId === "all" && records.some((record) => record.company);

  const data = useMemo(
    () =>
      chartConf
        ? aggregate(
            records,
            chartConf,
            byCompany
          )
        : [],
    [chartConf, records, byCompany]
  );

  if (
    !chartConf ||
    records.length === 0
  ) {
    return null;
  }

  const total = data.reduce(
    (sum, item) =>
      sum + (item.value || 0),
    0
  );
  const isCurrencyChart = config.key === 'loanSummary' || config.key === 'electricity';
  const formatChartCurrency = (value) => config.key === 'loanSummary'
    ? `${fmtMoney(value)} Lac`
    : fmtMoney(value);

  return (
    <div
      style={{
        background: C.card,
        border: `1px solid ${C.line}`,
      }}
      className="p-4 rounded"
    >
      <div
        style={{
          fontFamily: FONT_HEAD,
          fontSize: 15,
          color: C.ink,
        }}
        className="mb-3"
      >
        {byCompany
          ? `${config.key === "loanSummary" ? "Outstanding (₹ Lac)" : chartConf.title.replace(/\s+by\s+.*$/i, "")} by company`
          : chartConf.title}
      </div>

      <div
        style={{
          position: "relative",
        }}
      >
        <ResponsiveContainer
          width="100%"
          height={280}
        >
          {chartConf.type === "pie" ? (
            <PieChart
              margin={{
                top: 28,
                right: 10,
                bottom: 0,
                left: 10,
              }}
            >
              <Pie
                data={data}
                dataKey="value"
                nameKey="name"
                cx="50%"
                cy="46%"
                innerRadius={42}
                outerRadius={68}
                paddingAngle={2}
                label={({ percent }) =>
                  `${(
                    percent * 100
                  ).toFixed(0)}%`
                }
                labelLine={{
                  stroke: C.ink2,
                  strokeWidth: 1,
                }}
              >
                {data.map(
                  (_, index) => (
                    <Cell
                      key={index}
                      fill={
                        PIE_COLORS[
                          index %
                            PIE_COLORS.length
                        ]
                      }
                    />
                  )
                )}
              </Pie>

              <Tooltip formatter={isCurrencyChart ? (value) => formatChartCurrency(value) : undefined} />

              <Legend
                wrapperStyle={{
                  fontSize: 11,
                  paddingTop: 8,
                }}
                layout="horizontal"
                verticalAlign="bottom"
              />
            </PieChart>
          ) : (
            <BarChart data={data}>
              <CartesianGrid
                strokeDasharray="3 3"
                stroke={C.line}
              />

              <XAxis
                dataKey="name"
                tick={{
                  fontSize: 11,
                  fill: C.ink2,
                }}
              />

              <YAxis
                tick={{
                  fontSize: 11,
                  fill: C.ink2,
                }}
                tickFormatter={isCurrencyChart ? formatChartCurrency : undefined}
                allowDecimals={false}
              />

              <Tooltip formatter={isCurrencyChart ? (value) => formatChartCurrency(value) : undefined} />

              {chartConf.series ? (
                <>
                  <Legend
                    wrapperStyle={{
                      fontSize: 11,
                    }}
                  />

                  {chartConf.series.map(
                    (series, index) => (
                      <Bar
                        key={series.key}
                        dataKey={series.key}
                        name={series.label}
                        fill={
                          PIE_COLORS[
                            index %
                              PIE_COLORS.length
                          ]
                        }
                        radius={[
                          3,
                          3,
                          0,
                          0,
                        ]}
                      />
                    )
                  )}
                </>
              ) : (
                <Bar
                  dataKey="value"
                  fill={C.steel}
                  radius={[
                    3,
                    3,
                    0,
                    0,
                  ]}
                />
              )}
            </BarChart>
          )}
        </ResponsiveContainer>

        {chartConf.type === "pie" && (
          <div
            style={{
              position: "absolute",
              top: "calc(46% + 14px)",
              left: "50%",
              transform:
                "translate(-50%, -50%)",
              textAlign: "center",
              pointerEvents: "none",
            }}
          >
            <div
              style={{
                fontFamily: FONT_MONO,
                fontSize: 20,
                color: C.ink,
              }}
            >
              {total}
            </div>

            <div
              style={{
                fontSize: 10,
                color: C.ink2,
              }}
            >
              total
            </div>
          </div>
        )}
      </div>
    </div>
  );
}


// ============================================================
// MAIN MODULE VIEW
// ============================================================

// Keep recent section results in memory so returning to a section can render
// immediately while its request refreshes the data in the background.
const moduleRecordsCache = new Map();

export default function ModuleView({
  config,
  editable,
  creatable = false,
  canDelete = false,
  recordFilter,
  defaultValues = {},
  companyId,
  periodFilter,
  onRecordsChange,
  onSelectedDateChange,
  dailyManpowerRecords = [],
}) {
  const recordsCacheKey = `${config.key}:${config.key !== 'usersmgmt' ? companyId || 'all' : 'all'}:${periodFilter?.month || ''}:${periodFilter?.financialYear || ''}`;
  const [records, setRecords] =
    useState([]);

  const [loading, setLoading] =
    useState(() => !moduleRecordsCache.has(recordsCacheKey));

  const [error, setError] =
    useState("");

  const [showForm, setShowForm] =
    useState(false);

  const [showImport, setShowImport] = useState(false);
  const [showPdfImport, setShowPdfImport] = useState(false);

  // Separation: PDF attached to each record (recordId -> { fileName, fileSize })
  const [docs, setDocs] = useState({});
  const [docBusyId, setDocBusyId] = useState(null);

  // PDF chosen inside the New-record form, uploaded right after the record
  // is saved (license / separation modules).
  const [pendingDoc, setPendingDoc] = useState(null);

  const [selectedIds, setSelectedIds] = useState(new Set());

  useEffect(() => {
    setSelectedIds(new Set());
  }, [config.key, companyId]);

  const [editingId, setEditingId] =
    useState(null);

  const [formValues, setFormValues] =
    useState({});
  const [loanHeadingSettings, setLoanHeadingSettings] =
    useState(readLoanHeadingSettings);

  const updateLoanHeadingSetting = (name, value) => {
    setLoanHeadingSettings((settings) => {
      const nextSettings = { ...settings, [name]: value };
      localStorage.setItem(LOAN_HEADING_STORAGE_KEY, JSON.stringify(nextSettings));
      return nextSettings;
    });
  };
  const [period, setPeriod] = useState("Monthly");
  const [search, setSearch] =
    useState("");

  // Sorting + month filter (both optional per module via config)
  const [sort, setSort] =
    useState(defaultSortFor(config));

  const [monthFilter, setMonthFilter] =
    useState("all");
  const [selectedDate, setSelectedDate] = useState("");
  // "" = not chosen yet (defaults to newest month once); "all" = user picked All months
  const [dailyMonth, setDailyMonth] = useState("");

  useEffect(() => {
    if (config.key === "dailyManpower") onSelectedDateChange?.(selectedDate);
  }, [config.key, selectedDate, onSelectedDateChange]);

  useEffect(() => {
    setSort(defaultSortFor(config));
    setMonthFilter("all");
    setSelectedDate("");
    setDailyMonth("");
  }, [config.key]);

  useEffect(() => {
    setSelectedDate("");
  }, [companyId]);

  useEffect(() => {
    if (!showForm || editingId || !config.fields.some((field) => field.name === 'company')) return;
    setFormValues((current) => ({
      ...current,
      company: companyId && companyId !== 'all' ? companyId : '',
    }));
  }, [companyId, config.fields, editingId, showForm]);

  const toggleSort = (field) =>
    setSort((s) =>
      s && s.field === field
        ? {
            field,
            dir: s.dir === "asc" ? "desc" : "asc",
          }
        : { field, dir: "asc" }
    );


  // ==========================================================
  // LOAD RECORDS
  // ==========================================================

  const load = useCallback(
    async (signal) => {
      const cachedRecords = moduleRecordsCache.get(recordsCacheKey);
      if (cachedRecords) {
        setRecords(cachedRecords);
        if (config.key === "dailyManpower") onRecordsChange?.(cachedRecords);
      } else {
        setLoading(true);
      }
      setError("");

      try {
        const params = {
          ...(config.key !== 'usersmgmt' && companyId && companyId !== 'all'
            ? { company: companyId }
            : {}),
          ...(periodFilter?.month ? { periodMonth: periodFilter.month } : {}),
          ...(periodFilter?.financialYear ? { periodYear: periodFilter.financialYear } : {}),
        };
        const { data } = await api.get(`/${apiModuleKey(config.key)}`, { params, signal });

        const loadedRecords = Array.isArray(data.records) ? data.records : [];
        moduleRecordsCache.set(recordsCacheKey, loadedRecords);
        setRecords(loadedRecords);
        if (config.key === "dailyManpower") onRecordsChange?.(loadedRecords);
      } catch (err) {
        if (!signal?.aborted && err.code !== 'ERR_CANCELED') {
          setError(err.response?.data?.error || "Failed to load records");
        }
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [config.key, onRecordsChange, companyId, periodFilter, recordsCacheKey]
  );


  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load]);


  // ==========================================================
  // SEPARATION: PDF ATTACHMENTS
  // ==========================================================

  const loadDocs = useCallback(async () => {
    const irrigationCompliance = config.key === 'Compliances/Agreements' && companyId === 'Automat Irrigation';
    if (config.key !== "separation" && config.key !== "license" && !irrigationCompliance) {
      setDocs({});
      return;
    }
    try {
      const endpoint = config.key === "license"
        ? "/license/documents"
        : irrigationCompliance ? "/compliances/documents" : "/separation/documents";
      const { data } = await api.get(endpoint);
      const map = {};
      (data.documents || []).forEach((doc) => { map[doc.recordId] = doc; });
      setDocs(map);
    } catch {
      // the document column simply shows no files if this fails
    }
  }, [config.key, companyId]);

  useEffect(() => {
    loadDocs();
  }, [loadDocs]);

  
const uploadDoc = async (record, file) => {
  if (!file) return;

  const isLicense = config.key === "license";
  const isIrrigationCompliance = config.key === 'Compliances/Agreements' && companyId === 'Automat Irrigation';

  // Legal Documents: PDF only
  if (!isIrrigationCompliance && (
    file.type !== "application/pdf" &&
    !/\.pdf$/i.test(file.name)
  )) {
    alert("Please upload a PDF file only.");
    return;
  }

  if (isIrrigationCompliance && !/\.(pdf|jpg|jpeg|png|webp|doc|docx)$/i.test(file.name)) {
    alert('Allowed agreement files: PDF, JPG, PNG, WEBP, DOC, DOCX.');
    return;
  }

  const maxSize = isLicense || isIrrigationCompliance
    ? 10 * 1024 * 1024
    : 5 * 1024 * 1024;

  if (file.size > maxSize) {
    alert(
      `File size must be ${maxSize / (1024 * 1024)} MB or smaller.`
    );
    return;
  }

  setDocBusyId(record.id);

  try {
    const endpoint = isLicense
      ? `/license/${record.id}/document`
      : isIrrigationCompliance
        ? `/compliances/${record.id}/document`
        : `/separation/${record.id}/document`;

    await api.put(endpoint, file, {
      headers: {
        "Content-Type": file.type || "application/octet-stream",
        "X-File-Name": encodeURIComponent(file.name),
      },
    });

    await loadDocs();
  } catch (err) {
    alert(err.response?.data?.error || "File upload failed");
  } finally {
    setDocBusyId(null);
  }
};


  const viewDoc = async (record) => {
    const tab = window.open("", "_blank");
    try {
      const isIrrigationCompliance = config.key === 'Compliances/Agreements' && companyId === 'Automat Irrigation';
      const endpoint = config.key === "license"
        ? `/license/${record.id}/document`
        : isIrrigationCompliance
          ? `/compliances/${record.id}/document`
          : `/separation/${record.id}/document`;
      const res = await api.get(endpoint, { responseType: "blob" });
      const url = URL.createObjectURL(new Blob([res.data], { type: res.headers["content-type"] || "application/octet-stream" }));
      if (tab) tab.location.href = url;
      else window.open(url, "_blank");
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch {
      if (tab) tab.close();
      alert("Could not open the document.");
    }
  };

  const removeDoc = async (record) => {
    if (!window.confirm("Remove the document from this record?")) return;
    setDocBusyId(record.id);
    try {
      const isIrrigationCompliance = config.key === 'Compliances/Agreements' && companyId === 'Automat Irrigation';
      const endpoint = config.key === "license"
        ? `/license/${record.id}/document`
        : isIrrigationCompliance
          ? `/compliances/${record.id}/document`
          : `/separation/${record.id}/document`;
      await api.delete(endpoint);
      await loadDocs();
    } catch (err) {
      alert(err.response?.data?.error || "Could not remove the document");
    } finally {
      setDocBusyId(null);
    }
  };


  // ==========================================================
  // NEW RECORD
  // ==========================================================

  const newRecordValues = () => ({
      ...defaultValues,
      ...(config.key === "recruitment" ? { numberOfPositions: 1 } : {}),
      ...(companyId && companyId !== 'all' ? { company: companyId } : {}),
      ...(config.key === "dailyManpower" && selectedDate ? { date: selectedDate } : {}),
      ...(config.key === "dailyManpower" ? { departmentType: companyId === 'Automat Irrigation' ? 'Direct Manpower' : 'Production' } : {}),
  });

  const openNew = () => {
    setFormValues(newRecordValues());
    setEditingId(null);
    setPendingDoc(null);
    setShowForm(true);
  };


  // ==========================================================
  // EDIT RECORD
  // ==========================================================

  const openEdit = (record) => {
    setFormValues({
      ...record,
    });

    setEditingId(record.id);
    setShowForm(true);
  };


  // ==========================================================
  // CLOSE FORM
  // ==========================================================

  const closeForm = () => {
    setShowForm(false);
    setEditingId(null);
    setFormValues({});
    setPendingDoc(null);
  };


  // ==========================================================
  // SAVE RECORD
  // ==========================================================

  const submit = async (addAnother = false) => {
    const isIrrigationCompliance = config.key === 'Compliances/Agreements' && companyId === 'Automat Irrigation';
    try {
      let savedRecord;
      
      const recordValues = config.key === 'dailyManpower' && formValues.company === 'Smith'
      
        ? { ...formValues, nightShift: 0 }
        : formValues;
      if (editingId) {
        const { data } = await api.put(
          `/${apiModuleKey(config.key)}/${editingId}`,
          recordValues
        );
        savedRecord = data.record;
      } else {
        const { data } = await api.post(
          `/${apiModuleKey(config.key)}`,
          recordValues
        );
        savedRecord = data.record;
      }

      const nextRecords = editingId
        ? records.map((record) => record.id === savedRecord.id ? savedRecord : record)
        : [savedRecord, ...records];
      moduleRecordsCache.set(recordsCacheKey, nextRecords);
      setRecords(nextRecords);
      if (config.key === "dailyManpower") onRecordsChange?.(nextRecords);

      // Upload the PDF chosen inside the form onto the just-saved record
      if (pendingDoc && savedRecord?.id) {
        try {
          const endpoint = config.key === "license"
            ? `/license/${savedRecord.id}/document`
            : isIrrigationCompliance
              ? `/compliances/${savedRecord.id}/document`
              : `/separation/${savedRecord.id}/document`;
          await api.put(endpoint, pendingDoc.file, {
            headers: {
              "Content-Type": pendingDoc.file.type || "application/octet-stream",
              "X-File-Name": encodeURIComponent(pendingDoc.file.name),
            },
          });
          await loadDocs();
        } catch (uploadError) {
          alert(
            uploadError.response?.data?.error ||
              (isIrrigationCompliance
                ? "Record saved, but the agreement upload failed. Use 'Attach agreement' in the table to try again."
                : "Record saved, but the PDF upload failed. Use 'Attach PDF' in the table to try again.")
          );
        }
      }

      if (addAnother && !editingId) {
        setFormValues(newRecordValues());
        setPendingDoc(null);
      } else {
        closeForm();
      }
    } catch (err) {
      alert(
        err.response?.data?.error ||
          "Save failed"
      );
    }
  };


  // ==========================================================
  // DELETE RECORD
  // ==========================================================

  const remove = async (id) => {
    const confirmed =
      window.confirm(
        "Delete this record? This cannot be undone."
      );

    if (!confirmed) {
      return;
    }

    try {
      await api.delete(
        `/${apiModuleKey(config.key)}/${id}`
      );

      await load();
    } catch (err) {
      alert(
        err.response?.data?.error ||
          "Delete failed"
      );
    }
  };

  const bulkRemove = async () => {
    const ids = [...selectedIds];
    if (ids.length === 0) return;

    const confirmed = window.confirm(
      `Delete ${ids.length} selected record${ids.length !== 1 ? "s" : ""}? This cannot be undone.`
    );
    if (!confirmed) return;

    try {
      await api.post(`/${apiModuleKey(config.key)}/bulk-delete`, { ids });
      setSelectedIds(new Set());
      await load();
    } catch (err) {
      alert(err.response?.data?.error || "Bulk delete failed");
    }
  };

  const toggleOne = (id) =>
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });

  const toggleMany = (ids, checked) =>
    setSelectedIds((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => (checked ? next.add(id) : next.delete(id)));
      return next;
    });


  // ==========================================================
  // MONTH FILTER OPTIONS
  // (only when the module config sets monthFilterField)
  // ==========================================================

  const monthField = config.monthFilterField;

  const monthOptions = useMemo(() => {
    if (!monthField) return [];

    return [
      ...new Set(
        records
          .map((r) => monthKeyOf(r[monthField]))
          .filter(Boolean)
      ),
    ].sort();
  }, [records, monthField]);

  const dailyManpowerDates = useMemo(() => {
    if (config.key !== "dailyManpower") return [];

    const countsByDate = new Map();
    records.forEach((record) => {
      if (companyId && companyId !== 'all' && record.company !== companyId) return;
      const date = String(record.date || "").slice(0, 10);
      if (date) countsByDate.set(date, (countsByDate.get(date) || 0) + 1);
    });

    return [...countsByDate]
      .map(([date, count]) => ({ date, count }))
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [config.key, records, companyId]);

  const dailyManpowerMonths = useMemo(() => {
    if (config.key !== "dailyManpower") return [];
    return [...new Set(dailyManpowerDates.map(({ date }) => date.slice(0, 7)))].sort().reverse();
  }, [config.key, dailyManpowerDates]);

  // Keep the date picker compact as history grows. The newest month is the
  // useful default, while older months remain available from the month menu.
  useEffect(() => {
    if (
      config.key === "dailyManpower" &&
      dailyManpowerMonths.length &&
      dailyMonth !== "all" &&
      !dailyManpowerMonths.includes(dailyMonth)
    ) {
      setDailyMonth(dailyManpowerMonths[0]);
    }
  }, [config.key, dailyMonth, dailyManpowerMonths]);

  useEffect(() => {
    if (config.key !== "dailyManpower") return;
    if (periodFilter?.month) setDailyMonth(periodFilter.month);
    else if (periodFilter?.financialYear) setDailyMonth("all");
    else setDailyMonth("");
  }, [config.key, periodFilter]);

  const visibleDailyManpowerDates = useMemo(() => {
    if (dailyMonth === "all" || dailyMonth === "") return dailyManpowerDates;
    return dailyManpowerDates.filter(({ date }) => date.slice(0, 7) === dailyMonth);
  }, [dailyManpowerDates, dailyMonth]);


  // ==========================================================
  // MONTH FILTER + SEARCH + SORT
  // ==========================================================

  const recordsForView = useMemo(() => {
    if (config.key !== 'manpower' || companyId !== 'Automat Irrigation' || !dailyManpowerRecords.length) return records;
    const latestDate = dailyManpowerRecords.reduce((latest, record) => {
      const date = String(record.date || '').slice(0, 10);
      return date > latest ? date : latest;
    }, '');
    if (!latestDate) return records;
    const countsByDepartment = new Map();
    dailyManpowerRecords.forEach((record) => {
      if (String(record.date || '').slice(0, 10) !== latestDate) return;
      const department = String(record.departmentProduction || '').trim();
      if (!department) return;
      const count = (Number(record.dayShift) || 0) + (Number(record.nightShift) || 0);
      const row = countsByDepartment.get(department) || { directCount: 0, indirectCount: 0 };
      if (IRRIGATION_DIRECT_MANPOWER_DEPARTMENTS.includes(department)) row.directCount += count;
      else if (IRRIGATION_INDIRECT_MANPOWER_DEPARTMENTS.includes(department)) row.indirectCount += count;
      else if (record.departmentType === 'Direct Manpower') row.directCount += count;
      else if (record.departmentType === 'IN-Direct Manpower') row.indirectCount += count;
      countsByDepartment.set(department, row);
    });
    const departments = [...new Set([
      ...IRRIGATION_DIRECT_MANPOWER_DEPARTMENTS,
      ...IRRIGATION_INDIRECT_MANPOWER_DEPARTMENTS,
      ...countsByDepartment.keys(),
    ])];
    const latestMonth = latestDate.slice(0, 7);
    return departments.map((department) => {
      const previous = records
        .filter((record) => record.department === department && String(record.entryDate || record.month || '').slice(0, 7) === latestMonth)
        .sort((a, b) => String(b.entryDate || b.month || '').localeCompare(String(a.entryDate || a.month || '')))[0] || {};
      return {
        ...previous,
        id: `irrigation-daily-total:${latestDate}:${department}`,
        company: 'Automat Irrigation',
        month: latestDate.slice(0, 7),
        entryDate: latestDate,
        department,
        directCount: countsByDepartment.get(department)?.directCount || 0,
        indirectCount: countsByDepartment.get(department)?.indirectCount || 0,
        __dailyDerived: true,
      };
    });
  }, [config.key, companyId, records, dailyManpowerRecords]);

  const filtered = useMemo(() => {
    const query =
      search.trim().toLowerCase();

    let rows = recordsForView.filter(
      (record) => {
        if (recordFilter && !recordFilter(record)) {
          return false;
        }

        if (config.key !== "usersmgmt" && companyId && companyId !== 'all' && record.company !== companyId) {
          return false;
        }

        if (
          config.key === "dailyManpower" &&
          selectedDate &&
          String(record.date || "").slice(0, 10) !== selectedDate
        ) {
          return false;
        }

        if (
          config.key === "dailyManpower" &&
          dailyMonth !== "all" &&
          dailyMonth !== "" &&
          String(record.date || "").slice(0, 7) !== dailyMonth
        ) {
          return false;
        }

        // Month filter
        if (
          monthField &&
          monthFilter !== "all" &&
          monthKeyOf(record[monthField]) !==
            monthFilter
        ) {
          return false;
        }

        // Search
        if (!query) {
          return true;
        }

        return config.fields.some(
          (field) => {
            const rawValue =
              record[field.name];

            const value =
              field.type === "date"
                ? formatDate(rawValue)
                : String(
                    rawValue ?? ""
                  );

            return value
              .toLowerCase()
              .includes(query);
          }
        );
      }
    );

    // Sort
    if (sort) {
      const { field, dir } = sort;

      const type = config.fields.find(
        (f) => f.name === field
      )?.type;

      const blank = (v) =>
        v === null ||
        v === undefined ||
        v === "";

      rows = [...rows].sort((a, b) => {
        const av = a[field];
        const bv = b[field];

        if (blank(av) && blank(bv)) return 0;
        if (blank(av)) return 1; // blanks always last
        if (blank(bv)) return -1;

        const cmp =
          type === "number"
            ? Number(av) - Number(bv)
            : type === "month"
              ? String(av).localeCompare(String(bv))
            : String(av).localeCompare(
                String(bv),
                undefined,
                { numeric: true }
              );

        return dir === "desc" ? -cmp : cmp;
      });
    }

    return rows;
  }, [
    recordsForView,
    search,
    sort,
    monthFilter,
    dailyMonth,
    monthField,
    config.fields,
    config.key,
    recordFilter,
    companyId,
    selectedDate,
  ]);


  // ==========================================================
  // FIELDS
  // ==========================================================

  const loanHeadingLabels = config.key === "loanSummary"
    ? {
        budgetPersonal: `Budget ${fiscalYearLabel(loanHeadingSettings.budgetYear)} – Personal (₹ Lac)`,
        budgetHome: `Budget ${fiscalYearLabel(loanHeadingSettings.budgetYear)} – Home (₹ Lac)`,
        availablePersonal: `Available Corpus Till ${monthHeading(loanHeadingSettings.corpusMonth)} – Personal (₹ Lac)`,
        availableHome: `Available Corpus Till ${monthHeading(loanHeadingSettings.corpusMonth)} – Home (₹ Lac)`,
        takenPersonal: `Loan Taken Till ${monthHeading(loanHeadingSettings.corpusMonth)} – Personal (₹ Lac)`,
        takenHome: `Loan Taken Till ${monthHeading(loanHeadingSettings.corpusMonth)} – Home (₹ Lac)`,
        recoveredFY2526: `Amount Recovered ${fiscalYearLabel(loanHeadingSettings.recoveryYear)} (₹ Lac)`,
        takenFY2526: `Loan Taken ${fiscalYearLabel(loanHeadingSettings.recoveryYear)} (₹ Lac)`,
        takenFY2425: `Loan Taken ${fiscalYearLabel(loanHeadingSettings.historicalYear)} (₹ Lac)`,
        outstandingTillJul26: `Total Outstanding Till ${monthHeading(loanHeadingSettings.outstandingMonth)} (₹ Lac)`,
      }
    : {};

  const moduleViewConfig = useMemo(() => {
    if (config.key === 'attendance') {
      const fields = companyId === 'Smith'
        ? config.fields
        : config.fields.filter((field) => field.name !== 'presentManDays');
      return { ...config, fields };
    }
    if (config.key !== 'Compliances/Agreements') return config;
    const irrigationCompany = companyId === 'Automat Irrigation';
    const irrigationOnlyFields = new Set(['month', 'submissionTargetDate', 'submissionDate', 'status']);
    const fields = config.fields
      .filter((field) => irrigationCompany
        ? field.name !== 'description'
        : !irrigationOnlyFields.has(field.name))
      .map((field) => irrigationCompany && field.name === 'complianceName'
        ? { ...field, label: 'Compliance Name/Agreements' }
        : field);
    return { ...config, fields };
  }, [config, companyId]);

  const visibleFields = moduleViewConfig.fields
    .filter((field) => field.type !== "password")
    .map((field) => {
      if (config.key === 'manpower' && companyId === 'Automat Irrigation' && field.name === 'department') {
        return field;
      }
      if (config.key === 'dailyManpower' && companyId === 'Automat Irrigation' && field.name === 'departmentProduction') {
        return field;
      }
      return loanHeadingLabels[field.name]
        ? { ...field, label: loanHeadingLabels[field.name] }
        : field;
    });

  const computedFields =
    COMPUTED[config.key] || [];

  const periodField = config.fields.find((f) => f.type === "month");
  const displayRows = useMemo(
    () =>
      periodField && period !== "Monthly"
        ? rollupByPeriod(filtered, config.fields, periodField.name, period, config.key)
        : filtered,
    [filtered, config.fields, periodField, period],
  );
  // Rolled-up rows aren't single DB records, so edit/delete only in Monthly view
  const canEditRows = editable && (!periodField || period === "Monthly");
  const canBulk = canDelete && (!periodField || period === "Monthly");
  const showPdfColumn = (config.key === "separation" && period === "Monthly") || config.key === "license" || (config.key === 'Compliances/Agreements' && companyId === 'Automat Irrigation');
  const canAttach = editable || creatable;
  // ==========================================================
  // COLUMN GROUPS
  // ==========================================================

  const groups = useMemo(() => {
    if (!config.columnGroups) {
      return [
        {
          title: null,
          fields: visibleFields,
        },
      ];
    }

    const irrigationGroups = config.key === 'dailyManpower' && companyId === 'Automat Irrigation'
      ? config.columnGroups.map((group, index) => ({
          ...group,
          title: index === 0 ? 'Direct Manpower' : 'Indirect Manpower',
          filterValue: index === 0 ? 'Direct Manpower' : 'IN-Direct Manpower',
        }))
      : null;
    const companyGroups = irrigationGroups || (config.key === 'dailyManpower' && (!companyId || companyId === 'all')
      ? config.columnGroups.flatMap((group) => [
          { ...group, title: `${group.title} - Other companies`, companyFilter: 'nonSmith' },
          { ...group, title: `${group.title} - Smith`, companyFilter: 'Smith' },
        ])
      : config.columnGroups.map((group) => ({
          ...group,
          ...(config.key === 'dailyManpower' && companyId === 'Smith' ? { companyFilter: 'Smith' } : {}),
        })));

    return companyGroups.map(
      (group) => ({
        title: group.title,
        filterField: group.filterField,
        filterValue: group.filterValue,
        companyFilter: group.companyFilter,

        fields: group.fields
          .map((fieldName) =>
            visibleFields.find(
              (field) =>
                field.name ===
                fieldName
            )
          )
          .filter(Boolean)
          .filter((field) => !(group.companyFilter === 'Smith' && field.name === 'nightShift'))
          .filter((field) => !(group.companyFilter !== 'Smith' && ['present', 'totalManpower'].includes(field.name)))
          .map((field) => group.companyFilter === 'Smith' && field.name === 'dayShift'
            ? { ...field, label: 'Shift' }
            : field),
      })
    );
  }, [
    config.columnGroups,
    visibleFields,
    config.key,
    companyId,
  ]);


  // ==========================================================
  // RENDER
  // ==========================================================

  return (
    <div className="space-y-4">

      {/* ====================================================
          CHART
      ==================================================== */}

      <ModuleChart
        config={config}
        records={records}
        companyId={companyId}
      />


      {/* ====================================================
          PERIOD SUMMARY
      ==================================================== */}

      <PeriodSummary
        config={config}
        records={records}
      />

      {config.key === "loanSummary" && (
        <div className="flex flex-wrap items-end gap-3 py-2" style={{ borderBottom: `1px solid ${C.line}` }}>
          <span style={{ color: C.ink, fontSize: 12.5, fontWeight: 600, paddingBottom: 8 }}>Heading periods</span>
          {[
            ["Budget FY", "budgetYear"],
            ["Recovery FY", "recoveryYear"],
            ["Historical FY", "historicalYear"],
          ].map(([label, name]) => {
            const currentYear = new Date().getFullYear();
            const fiscalYears = [...new Set([
              ...Array.from({ length: 21 }, (_, index) => currentYear - 10 + index),
              Number(loanHeadingSettings[name]),
            ])].sort((a, b) => a - b);
            return (
              <label key={name} className="flex flex-col gap-1" style={{ color: C.ink2, fontSize: 11.5 }}>
                {label}
                <select
                  value={loanHeadingSettings[name]}
                  onChange={(event) => updateLoanHeadingSetting(name, Number(event.target.value))}
                  className="px-2.5 py-2 text-sm rounded"
                  style={{ background: C.card, border: `1px solid ${C.line}`, color: C.ink }}
                >
                  {fiscalYears.map((year) => <option key={year} value={year}>{fiscalYearLabel(year)}</option>)}
                </select>
              </label>
            );
          })}
          {[
            ["Corpus / Taken Till", "corpusMonth"],
            ["Outstanding Till", "outstandingMonth"],
          ].map(([label, name]) => (
            <label key={name} className="flex flex-col gap-1" style={{ color: C.ink2, fontSize: 11.5 }}>
              {label}
              <input
                type="month"
                value={loanHeadingSettings[name]}
                onChange={(event) => updateLoanHeadingSetting(name, event.target.value)}
                className="px-2.5 py-2 text-sm rounded"
                style={{ background: C.card, border: `1px solid ${C.line}`, color: C.ink }}
              />
            </label>
          ))}
        </div>
      )}


      {/* ====================================================
          SEARCH + ACTIONS
      ==================================================== */}

      <div className="flex items-center justify-between gap-3 flex-wrap">

        <div className="relative">

          <Search
            size={14}
            style={{
              color: C.ink2,
            }}
            className="absolute left-2.5 top-2.5"
          />

          <input
            value={search}
            onChange={(event) =>
              setSearch(
                event.target.value
              )
            }
            placeholder="Search records…"
            className="pl-8 pr-3 py-2 text-sm rounded"
            style={{
              background: C.card,
              border: `1px solid ${C.line}`,
              width: 240,
            }}
          />

        </div>


        <div className="flex items-center gap-2">

          {config.key === "dailyManpower" && (
            <label className="flex items-center gap-2 text-sm" style={{ color: C.ink2 }}>
              <span>Month</span>
              <select
                value={dailyMonth}
                onChange={(event) => {
                  setDailyMonth(event.target.value);
                  setSelectedDate("");
                }}
                className="px-2.5 py-2 text-sm rounded"
                style={{ background: C.card, border: `1px solid ${C.line}`, color: C.ink }}
              >
                <option value="all">All months</option>
                {dailyManpowerMonths.map((month) => (
                  <option key={month} value={month}>{monthLabel(month)}</option>
                ))}
              </select>
              <span>Date</span>
              <input
                type="date"
                value={selectedDate}
                onChange={(event) => {
                  setSelectedDate(event.target.value);
                  if (event.target.value) setDailyMonth(event.target.value.slice(0, 7));
                }}
                className="px-2.5 py-2 text-sm rounded"
                style={{ background: C.card, border: `1px solid ${C.line}`, color: C.ink }}
              />
              {selectedDate && (
                <button type="button" onClick={() => setSelectedDate("")} className="text-xs underline">
                  Clear
                </button>
              )}
            </label>
          )}

          {/* Month filter (only for modules that enable it) */}

          {monthField && (
            <select
              value={monthFilter}
              onChange={(event) =>
                setMonthFilter(
                  event.target.value
                )
              }
              className="px-2.5 py-2 text-sm rounded"
              style={{
                background: C.card,
                border: `1px solid ${C.line}`,
              }}
            >
              <option value="all">
                All months
              </option>

              {monthOptions.map(
                (month) => (
                  <option
                    key={month}
                    value={month}
                  >
                    {monthLabel(month)}
                  </option>
                )
              )}
            </select>
          )}


          <span
            style={{
              color: C.ink2,
              fontSize: 12.5,
            }}
          >
            {filtered.length} record
            {filtered.length !== 1
              ? "s"
              : ""}
          </span>


          {canBulk && selectedIds.size > 0 && (
            <button
              type="button"
              onClick={bulkRemove}
              className="flex items-center gap-1.5 px-3 py-2 text-sm rounded"
              style={{ background: C.rust, color: "#fff" }}
            >
              <Trash2 size={14} />
              Delete selected ({selectedIds.size})
            </button>
          )}

          {/* Export CSV */}

          <button
            onClick={() =>
              downloadCSV(config.key, visibleFields, computedFields, displayRows)
            }
            disabled={
              filtered.length === 0
            }
            className="flex items-center gap-1.5 px-3 py-2 text-sm rounded"
            style={{
              border: `1px solid ${C.line}`,
              color:
                filtered.length === 0
                  ? C.ink2
                  : C.ink,
              opacity:
                filtered.length === 0
                  ? 0.5
                  : 1,
              cursor:
                filtered.length === 0
                  ? "not-allowed"
                  : "pointer",
            }}
          >
            <Download size={14} />

            Export CSV
          </button>


          {creatable && (
            <button
              type="button"
              onClick={() => setShowImport(true)}
              className="flex items-center gap-1.5 px-3 py-2 text-sm rounded"
              style={{ border: `1px solid ${C.line}`, color: C.ink }}
            >
              <Upload size={14} />
              Import Excel
            </button>
          )}

          {(config.key === "separation" || config.key === "license") && canAttach && (
            <button
              type="button"
              onClick={() => setShowPdfImport(true)}
              className="flex items-center gap-1.5 px-3 py-2 text-sm rounded"
              style={{ border: `1px solid ${C.line}`, color: C.ink }}
            >
              <FileText size={14} />
              Import {config.key === "license" ? "Document" : "PDF"}
            </button>
          )}

          {/* Add record */}

          {creatable && (
            <button
              onClick={openNew}
              className="flex items-center gap-1.5 px-3 py-2 text-sm rounded"
              style={{
                background: C.steel,
                color: "#fff",
              }}
            >
              <Plus size={14} />

              Add record
            </button>
          )}

        </div>
      </div>

      {showImport && creatable && (
        <Suspense fallback={null}>
          <ExcelImport
            config={moduleViewConfig}
            companyId={companyId}
            onClose={() => setShowImport(false)}
            onImported={(importedMonth) => {
              if (config.key === 'dailyManpower' && importedMonth) {
                setDailyMonth(importedMonth);
                setSelectedDate('');
              }
              return load();
            }}
          />
        </Suspense>
      )}

      {showPdfImport && (config.key === "separation" || config.key === "license") && canAttach && (
        <Suspense fallback={null}>
          <PdfImport
            records={filtered}
            docs={docs}
            onClose={() => setShowPdfImport(false)}
            onImported={loadDocs}
            moduleKey={config.key}
          />
        </Suspense>
      )}

      {config.key === "dailyManpower" && dailyManpowerDates.length > 0 && (
        <section className="daily-manpower-date-panel" aria-label="Daily manpower dates">
          <div className="daily-manpower-date-heading">
            <div>
              <div className="daily-manpower-date-title">Daily records</div>
              <div className="daily-manpower-date-caption" aria-live="polite">
                {selectedDate ? `Showing ${filtered.length} records for ${formatDate(selectedDate)}` : "Choose a date to see all of that day's records"}
              </div>
            </div>
            <div className="flex items-center gap-2">
              {selectedDate && canDelete && (
                <button
                  type="button"
                  className="daily-manpower-all-dates"
                  style={{ color: C.rust }}
                  onClick={async () => {
                    const scope = companyId && companyId !== 'all' ? ` for ${companyId}` : ' across your accessible companies';
                    if (!window.confirm(`Delete all daily manpower records for ${formatDate(selectedDate)}${scope}? This cannot be undone.`)) return;
                    try {
                      const response = await api.post(`/${apiModuleKey(config.key)}/delete-by-date`, {
                        date: selectedDate,
                        ...(companyId && companyId !== 'all' ? { company: companyId } : {}),
                      });
                      setSelectedDate('');
                      setSelectedIds(new Set());
                      await load();
                      alert(`Deleted ${response.data.deleted} daily manpower record${response.data.deleted === 1 ? '' : 's'}.`);
                    } catch (err) {
                      alert(err.response?.data?.error || 'Could not delete daily manpower for this date.');
                    }
                  }}
                >
                  <Trash2 size={14} /> Delete date
                </button>
              )}
              {selectedDate && (
                <button type="button" onClick={() => setSelectedDate("")} className="daily-manpower-all-dates">
                  All dates
                </button>
              )}
            </div>
          </div>
          <div className="daily-manpower-date-grid">
            {visibleDailyManpowerDates.map(({ date, count }) => {
              const isSelected = selectedDate === date;
              return (
                <button
                  key={date}
                  type="button"
                  onClick={() => setSelectedDate(date)}
                  aria-pressed={isSelected}
                  aria-label={`${formatDate(date)}, ${count} records`}
                  className={`daily-manpower-date-button${isSelected ? ' is-selected' : ''}`}
                >
                  <span>{formatDate(date)}</span>
                  <span className="daily-manpower-date-count">{count} {count === 1 ? 'row' : 'rows'}</span>
                </button>
              );
            })}
          </div>
        </section>
      )}


      {/* ====================================================
          VIEW ONLY NOTICE
      ==================================================== */}

      {!editable && !creatable && (
        <div
          className="flex items-center gap-1.5 px-3 py-2 rounded text-xs"
          style={{
            background: "#F0EEE7",
            color: C.ink2,
          }}
        >
          <AlertCircle size={13} />

          Your role has view-only
          access to this module.
        </div>
      )}


      {/* ====================================================
          ERROR
      ==================================================== */}

      {error && (
        <div
          style={{
            color: C.rust,
            fontSize: 13,
          }}
        >
          {error}
        </div>
      )}


      {/* ====================================================
          RECORD FORM
      ==================================================== */}

      {showForm && (
        <RecordForm
          config={moduleViewConfig}
          values={formValues}
          setValues={setFormValues}
          onCancel={closeForm}
          onSubmit={() => submit(false)}
          onSubmitAndNew={() => submit(true)}
          isEdit={!!editingId}
          pendingDoc={pendingDoc}
          onPendingDoc={(file) => setPendingDoc(file ? { file } : null)}
          docSupport={(config.key === "license" || config.key === "separation" || (config.key === 'Compliances/Agreements' && companyId === 'Automat Irrigation')) && !editingId}
          docAccept={config.key === 'Compliances/Agreements' && companyId === 'Automat Irrigation' ? '.pdf,.jpg,.jpeg,.png,.webp,.doc,.docx' : 'application/pdf,.pdf'}
          docLabel={config.key === 'Compliances/Agreements' && companyId === 'Automat Irrigation' ? 'Agreement file' : 'Legal document (PDF)'}
          docButtonLabel={config.key === 'Compliances/Agreements' && companyId === 'Automat Irrigation' ? 'Attach agreement' : 'Attach PDF'}
          docBusy={!!docBusyId}
        />
      )}


      {/* ====================================================
          TABLES
      ==================================================== */}

      <div className="space-y-4">

        {groups.map(
          (group, groupIndex) => {
            const isLast =
              groupIndex ===
              groups.length - 1;
            const showComputed = isLast || config.key === "dailyManpower";
            const groupComputedFields = config.key === 'dailyManpower' && group.companyFilter === 'Smith'
              ? computedFields.filter((computed) => computed.name !== 'total')
              : config.key === 'attendance' && companyId !== 'Smith'
                ? computedFields.filter((computed) => !['totalManDays', 'presentManDays'].includes(computed.name))
                : computedFields;
            const groupCompany = group.companyFilter === 'nonSmith'
              ? 'nonSmith'
              : group.companyFilter || companyId;
            const computedAfterField = group.companyFilter === 'Smith'
              ? 'dayShift'
              : config.computedAfterField;
            const groupRows = group.filterField
              ? displayRows.filter((record) => {
                  if (group.companyFilter === 'Smith' && record.company !== 'Smith') return false;
                  if (group.companyFilter === 'nonSmith' && record.company === 'Smith') return false;
                  if (config.key === 'dailyManpower' && groupCompany === 'Automat Irrigation') {
                    const department = String(record.departmentProduction || '').trim().toLowerCase();
                    const belongsToGroup = group.filterValue === 'Direct Manpower'
                      ? IRRIGATION_DIRECT_MANPOWER_DEPARTMENTS.some((name) => name.toLowerCase() === department)
                      : IRRIGATION_INDIRECT_MANPOWER_DEPARTMENTS.some((name) => name.toLowerCase() === department);
                    if (belongsToGroup) return true;
                    if (record.departmentType === 'Direct Manpower' || record.departmentType === 'IN-Direct Manpower') {
                      return record.departmentType === group.filterValue;
                    }
                    return false;
                  }
                  const value = record[group.filterField];
                  if (value) return value === group.filterValue;
                  const departments = groupCompany === 'Automat Irrigation'
                    ? DAILY_MANPOWER_CONFIG.fields.find((field) => field.name === 'departmentProduction').optionsFor({ company: groupCompany, departmentType: group.filterValue })
                    : group.filterValue === 'Production'
                    ? DAILY_MANPOWER_CONFIG.fields.find((field) => field.name === 'departmentProduction').optionsFor({ company: groupCompany, departmentType: 'Production' })
                    : DAILY_MANPOWER_CONFIG.fields.find((field) => field.name === 'departmentProduction').optionsFor({ company: groupCompany, departmentType: 'Non-Production' });
                  return departments.includes(record.departmentProduction);
                })
              : displayRows;
            const rowsToRender = config.key === 'manpower' && companyId === 'Automat Irrigation'
              ? [
                  { id: 'irrigation-direct-heading', __section: true, section: 'Direct Manpower' },
                  ...IRRIGATION_DIRECT_MANPOWER_DEPARTMENTS.flatMap((department, index) => {
                    const matching = groupRows.filter((row) => row.department === department);
                    return matching.length ? matching : [{ id: `irrigation-direct-${index}`, department, __preset: true }];
                  }),
                  { id: 'irrigation-indirect-heading', __section: true, section: 'Indirect Manpower' },
                  ...IRRIGATION_INDIRECT_MANPOWER_DEPARTMENTS.flatMap((department, index) => {
                    const matching = groupRows.filter((row) => row.department === department);
                    return matching.length ? matching : [{ id: `irrigation-indirect-${index}`, department, __preset: true }];
                  }),
                ]
              : config.key === "dailyManpower"
              ? DAILY_MANPOWER_CONFIG.fields
                  .find((field) => field.name === "departmentProduction")
                  .optionsFor({ company: groupCompany, departmentType: group.filterValue })
                  .flatMap((department, index) => {
                    const matching = groupRows.filter((row) => row.departmentProduction === department);
                    return matching.length ? matching : [{ id: `preset-${group.companyFilter || group.filterValue}-${index}`, departmentProduction: department, __preset: true }];
                  })
                  .concat(groupRows
                    .filter((row) => !DAILY_MANPOWER_CONFIG.fields
                      .find((field) => field.name === "departmentProduction")
                      .optionsFor({ company: groupCompany, departmentType: group.filterValue })
                      .some((department) => department.toLowerCase() === String(row.departmentProduction || '').toLowerCase()))
                  )
              : groupRows;
              const showActions = canEditRows || (canDelete && (!periodField || period === "Monthly"));
            const selectableIds = rowsToRender
              .filter((row) => !row.__preset && !row.__dailyDerived && !row.__section)
              .map((row) => row.id);
            const allSelected =
              selectableIds.length > 0 &&
              selectableIds.every((id) => selectedIds.has(id));

            const groupColSpan =
              group.fields.length +
              (config.showSerialNumber ? 1 : 0) +
              (showComputed
                ? groupComputedFields.length
                : 0) +
              (showActions ? 1 : 0) +
              (canBulk ? 1 : 0) +
              (showPdfColumn ? 1 : 0);

            return (
              <div
                key={groupIndex}
                className="module-table-wrap"
                style={{
                  maxHeight: "70vh",
                }}
              >

                {/* Group heading */}

                {group.title && (
                  <div
                    style={{
                      fontFamily:
                        FONT_HEAD,
                      fontSize: 13.5,
                      color: C.ink,
                      borderBottom: `1px solid ${C.line}`,
                      textAlign: config.key === "loanSummary" ? "center" : undefined,
                    }}
                    className="px-3 py-2"
                  >
                    {group.title}
                  </div>
                )}


                <table
                  className="module-record-table spreadsheet-table text-sm"
                >

                  {/* ==================================================
                      TABLE HEADER
                  ================================================== */}

                  <thead>
                    <tr
                      className="module-record-table-heading"
                    >

                      {canBulk && (
                        <th className="px-3 py-2" style={{ width: 36 }}>
                          <input
                            type="checkbox"
                            checked={allSelected}
                            onChange={(e) => toggleMany(selectableIds, e.target.checked)}
                            title="Select all"
                          />
                        </th>
                      )}

                      {config.showSerialNumber && (
                        <th className="text-left px-3 py-2 font-medium nowrap-cell" style={{ color: C.ink, fontSize: 11.5 }}>S.No.</th>
                      )}

                      {group.fields.map((field) => (
                        <React.Fragment key={field.name}>
                          <th
                            onClick={() => toggleSort(field.name)}
                            title="Click to sort"
                            style={{
                              color: C.ink,
                              fontSize: 11.5,
                              cursor: "pointer",
                              userSelect: "none",
                              minWidth: config.wrapHeaders
                                ? field.type !== "number" ? 120 : 100
                                : undefined,
                            }}
                            className={`text-left px-3 py-2 font-medium ${
                              config.wrapHeaders && field.type !== "number"
                                ? "whitespace-normal break-words leading-tight align-bottom"
                                : "nowrap-cell align-bottom"
                            }`}
                          >
                            {field.label}
                            {sort?.field === field.name
                              ? sort.dir === "asc" ? " ▲" : " ▼"
                              : ""}
                          </th>
                          {showComputed && groupComputedFields.filter((computed) => (computed.afterField || computedAfterField) === field.name).map((computed) => (
                            <th key={computed.name} style={{ color: C.steel, fontSize: 11.5, minWidth: 110 }} className="text-left px-3 py-2 font-medium whitespace-normal break-words leading-tight align-bottom">
                              {computed.label}
                            </th>
                          ))}
                        </React.Fragment>
                      ))}


                      {/* Computed headers */}

                      {showComputed && !config.computedAfterField &&
                        groupComputedFields.map(
                          (computed) => (
                            <th
                              key={
                                computed.name
                              }
                              style={{
                                color:
                                  C.steel,
                                fontSize:
                                  11.5,
                                minWidth: 110,
                              }}
                              className="text-left px-3 py-2 font-medium whitespace-normal break-words leading-tight align-bottom"
                            >
                              {
                                computed.label
                              }
                            </th>
                          )
                        )}


                      {/* PDF header (Separation) */}

                      {showPdfColumn && (
                        <th
                          className="text-left px-3 py-2 font-medium nowrap-cell align-bottom"
                          style={{ color: C.ink, fontSize: 11.5, minWidth: 110 }}
                        >
                          {config.key === "license" ? "View Document" : config.key === 'Compliances/Agreements' ? "Agreement File" : "PDF"}
                        </th>
                      )}


                      {/* Actions header */}

                      {showActions && (
                        <th
                          className="px-3 py-2"
                          style={{
                            width: 90,
                          }}
                        />
                      )}

                    </tr>
                  </thead>


                  {/* ==================================================
                      TABLE BODY
                  ================================================== */}

                  <tbody>

                    {/* Loading */}

                    {loading && (
                      <tr>
                        <td
                          colSpan={
                            groupColSpan
                          }
                          className="px-3 py-8 text-center"
                          style={{
                            color:
                              C.ink2,
                            fontSize:
                              13,
                          }}
                        >
                          Loading…
                        </td>
                      </tr>
                    )}


                    {/* Empty */}

                    {!loading &&
                      rowsToRender.length ===
                        0 && (
                        <tr>
                          <td
                            colSpan={
                              groupColSpan
                            }
                            className="px-3 py-8 text-center"
                            style={{
                              color:
                                C.ink2,
                              fontSize:
                                13,
                            }}
                          >
                            No records yet.
                          </td>
                        </tr>
                      )}


                    {/* Records */}

                    {!loading &&
                      rowsToRender.map(
                        (record, rowIndex) => record.__section ? (
                          <tr key={record.id} style={{ background: C.paper, fontWeight: 600 }}>
                            <td colSpan={groupColSpan} className="px-3 py-2" style={{ color: C.ink }}>{record.section}</td>
                          </tr>
                        ) : (
                          <tr
                            key={
                              record.id
                            }
                            className="spreadsheet-row"
                            style={{
                              borderBottom: `1px solid ${C.line}`,
                            }}
                          >

                            {canBulk && (
                              <td className="px-3 py-2">
                                {!record.__preset && !record.__dailyDerived && (
                                  <input
                                    type="checkbox"
                                    checked={selectedIds.has(record.id)}
                                    onChange={() => toggleOne(record.id)}
                                  />
                                )}
                              </td>
                            )}

                            {config.showSerialNumber && (
                              <td className="px-3 py-2 nowrap-cell" style={{ color: C.ink2 }}>{rowIndex + 1}</td>
                            )}

                            {/* Normal fields */}

                            {group.fields.map((f) => (
                              <React.Fragment key={f.name}>
                                <td
                                  className={`px-3 py-2 ${config.wrapHeaders && f.type !== "number" ? "whitespace-normal break-words" : "nowrap-cell"}`}
                                  style={{
                                    fontFamily: f.type === "number" ? FONT_MONO : FONT_BODY,
                                    minWidth: config.wrapHeaders && f.type !== "number" ? 120 : undefined,
                                  }}
                                >
                                  {record.__preset
                                    ? f.name === "departmentProduction" ? record.departmentProduction : ""
                                    : f.type === "date"
                                      ? formatDate(record[f.name])
                                      : f.currency && record[f.name] !== undefined && record[f.name] !== null && record[f.name] !== ''
                                        ? fmtMoney(record[f.name])
                                        : record[f.name] || "—"}
                                </td>
                                {showComputed && groupComputedFields.filter((computed) => (computed.afterField || computedAfterField) === f.name).map((computed) => (
                                  <td key={computed.name} className="px-3 py-2 nowrap-cell" style={{ fontFamily: FONT_MONO, color: C.steel, minWidth: 110 }}>
                                    {record.__preset ? "" : computed.compute(record)}
                                  </td>
                                ))}
                              </React.Fragment>
                            ))}


                            {/* Computed fields */}

                            {showComputed && !config.computedAfterField &&
                              groupComputedFields.map(
                                (
                                  computed
                                ) => (
                                  <td
                                    key={
                                      computed.name
                                    }
                                    className="px-3 py-2 nowrap-cell"
                                    style={{
                                      fontFamily:
                                        FONT_MONO,
                                      color:
                                        C.steel,
                                      minWidth: 110,
                                    }}
                                  >
                                    {computed.compute(
                                      record
                                    )}
                                  </td>
                                )
                              )}


                            {/* Document / PDF column */}

                            {showPdfColumn && (() => {
                              const isLicense = config.key === "license";
                              const isIrrigationCompliance = config.key === 'Compliances/Agreements' && companyId === 'Automat Irrigation';
                              const acceptTypes = isIrrigationCompliance
                                ? ".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx"
                                : "application/pdf,.pdf";
                              const attachLabel = isIrrigationCompliance ? "Attach agreement" : "Attach PDF";
                              const replaceTitle = isIrrigationCompliance ? "Replace agreement file" : "Replace PDF";
                              const removeTitle = isIrrigationCompliance ? "Remove agreement file" : "Remove PDF";
                              return (
                              <td className="px-3 py-2 nowrap-cell">
                                {docs[record.id] ? (
                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => viewDoc(record)}
                                      title={docs[record.id].fileName}
                                      className="flex items-center gap-1 text-xs underline"
                                      style={{ color: C.steel }}
                                    >
                                      <FileText size={14} />
                                      View
                                    </button>
                                    {canAttach && (
                                      <>
                                        <label
                                          title={replaceTitle}
                                          style={{ color: C.ink2, cursor: docBusyId === record.id ? "wait" : "pointer" }}
                                        >
                                          <Paperclip size={14} />
                                          <input
                                            type="file"
                                            accept={acceptTypes}
                                            hidden
                                            disabled={docBusyId === record.id}
                                            onChange={(event) => {
                                              uploadDoc(record, event.target.files?.[0]);
                                              event.target.value = "";
                                            }}
                                          />
                                        </label>
                                        <button
                                          type="button"
                                          onClick={() => removeDoc(record)}
                                          disabled={docBusyId === record.id}
                                          title={removeTitle}
                                          style={{ color: C.rust }}
                                        >
                                          <Trash2 size={14} />
                                        </button>
                                      </>
                                    )}
                                  </div>
                                ) : canAttach ? (
                                  <label
                                    className="flex items-center gap-1 text-xs"
                                    style={{ color: C.steel, cursor: docBusyId === record.id ? "wait" : "pointer" }}
                                  >
                                    <Paperclip size={14} />
                                    {docBusyId === record.id ? "Uploading…" : attachLabel}
                                    <input
                                      type="file"
                                      accept={acceptTypes}
                                      hidden
                                      disabled={docBusyId === record.id}
                                      onChange={(event) => {
                                        uploadDoc(record, event.target.files?.[0]);
                                        event.target.value = "";
                                      }}
                                    />
                                  </label>
                                ) : (
                                  <span style={{ color: C.ink2 }}>—</span>
                                )}
                              </td>
                              );
                            })()}


                            {/* Actions */}

                                  {showActions && !record.__preset && !record.__dailyDerived && (
                              <td className="px-3 py-2">
                                <div className="flex gap-2">

                                  {/* Edit */}

                                  {canEditRows && (
                                    <button
                                      onClick={() => openEdit(record)}
                                      style={{ color: C.steel }}
                                      title="Edit"
                                    >
                                      <Pencil size={14} />
                                    </button>
                                  )}


                                  {/* Delete */}

                                  {canDelete && (!periodField || period === "Monthly") && (
                                    <button
                                      onClick={() => remove(record.id)}
                                      style={{ color: C.rust }}
                                      title="Delete"
                                    >
                                      <Trash2 size={14} />
                                    </button>
                                  )}

                                </div>
                              </td>
                            )}

                          </tr>
                        )
                      )}


                    {/* ==================================================
                        TOTALS
                    ================================================== */}

                    {config.showTotals &&
                      (groupRows.length > 0 || config.key === "dailyManpower") && (
                        <tr
                          style={{
                            background:
                              C.paper,
                            fontWeight: 600,
                          }}
                        >

                          {canBulk && <td className="px-3 py-2" />}

                          {config.showSerialNumber && <td className="px-3 py-2" />}

                          {group.fields.map((field, fieldIndex) => (
                            <React.Fragment key={field.name}>
                              <td
                                className={`px-3 py-2 ${config.wrapHeaders && field.type !== "number" ? "whitespace-normal break-words" : "nowrap-cell"}`}
                                style={{ fontFamily: field.type === "number" ? FONT_MONO : FONT_BODY, color: C.ink }}
                              >
                                {field.name === config.totalLabelField || (!config.totalLabelField && fieldIndex === 0)
                                  ? "Total"
                                  : field.type === "number"
                                    ? field.total
                                      ? Number(field.total(groupRows) || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })
                                      : field.noSum
                                      ? field.currency
                                        ? fmtMoney(weightedAvg(groupRows, field))
                                        : weightedAvg(groupRows, field).toLocaleString("en-IN", { maximumFractionDigits: 2 })
                                      : field.currency
                                        ? fmtMoney(groupRows.reduce((sum, record) => sum + (Number(record[field.name]) || 0), 0))
                                        : groupRows.reduce((sum, record) => sum + (Number(record[field.name]) || 0), 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })
                                    : ""}
                              </td>
                              {showComputed && groupComputedFields.filter((computed) => (computed.afterField || computedAfterField) === field.name).map((computed) => (
                                <td key={computed.name} className="px-3 py-2 nowrap-cell" style={{ fontFamily: FONT_MONO, color: C.steel }}>
                                  {computed.total ? computed.total(groupRows) : ""}
                                </td>
                              ))}
                            </React.Fragment>
                          ))}


                          {/* Computed totals */}

                          {showComputed && !config.computedAfterField &&
                            groupComputedFields.map(
                              (computed) => (
                                <td
                                  key={
                                    computed.name
                                  }
                                  className="px-3 py-2 nowrap-cell"
                                  style={{
                                    fontFamily:
                                      FONT_MONO,
                                    color:
                                      C.steel,
                                  }}
                                >
                                  {computed.total
                                    ? computed.total(
                                        groupRows
                                      )
                                    : ""}
                                </td>
                              )
                            )}


                          {showPdfColumn && <td className="px-3 py-2" />}


                          {/* Action column */}

                          {showActions && (
                            <td className="px-3 py-2" />
                          )}

                        </tr>
                      )}

                  </tbody>
                </table>

              </div>
            );
          }
        )}

      </div>

    </div>
  );
}
