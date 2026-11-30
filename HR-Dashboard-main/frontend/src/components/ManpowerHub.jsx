import React, { useEffect, useMemo, useState } from 'react';
import ModuleView from './ModuleView';
import CompanySelector from './CompanySelector';
import api from '../api';
import {
  apiModuleKey,
  C,
  COMPANY_OPTIONS,
  DAILY_MANPOWER_CONFIG,
  IRRIGATION_DIRECT_MANPOWER_DEPARTMENTS,
  IRRIGATION_INDIRECT_MANPOWER_DEPARTMENTS,
  MODULE_MAP,
} from '../config';

const TABS = [
  { key: 'total', label: 'Total Manpower' },
  { key: 'daily', label: 'Daily Manpower' },
];

export default function ManpowerHub({
  visibleModuleKeys,
  canEditModule,
  canCreateModule,
  canDelete,
  companyId,
  onCompanyChange,
  allowedCompanies,
  initialTab = 'total',
}) {
  const [active, setActive] = useState(() => {
    if (initialTab === 'daily') return 'daily';
    const savedTab = localStorage.getItem('automat_manpower_tab');
    return TABS.some((tab) => tab.key === savedTab) ? savedTab : initialTab;
  });
  const [dailyRecords, setDailyRecords] = useState([]);
  const [selectedDailyDate, setSelectedDailyDate] = useState('');
  const canViewManpower = visibleModuleKeys.includes('manpower');

  useEffect(() => {
    if (initialTab === 'daily') localStorage.setItem('automat_manpower_tab', 'daily');
  }, [initialTab]);

  useEffect(() => {
    if (companyId !== 'Automat Irrigation' || active !== 'total') return undefined;
    const controller = new AbortController();
    api.get(`/${apiModuleKey('dailyManpower')}`, {
      params: { company: 'Automat Irrigation' },
      signal: controller.signal,
    }).then(({ data }) => {
      setDailyRecords(Array.isArray(data.records) ? data.records : []);
    }).catch((error) => {
      if (error.code !== 'ERR_CANCELED') setDailyRecords([]);
    });
    return () => controller.abort();
  }, [companyId, active]);

  const monthlySnapshots = useMemo(() => {
    const companies = companyId === 'all'
      ? allowedCompanies.map((company) => company.id)
      : [companyId];
    const monthlySnapshots = new Map();
    const departmentField = DAILY_MANPOWER_CONFIG.fields.find((field) => field.name === 'departmentProduction');
    const productionDepartments = new Set(departmentField.optionsFor({ company: 'all', departmentType: 'Production' }).map((department) => department.trim().toLowerCase()));
    const nonProductionDepartments = new Set(departmentField.optionsFor({ company: 'all', departmentType: 'Non-Production' }).map((department) => department.trim().toLowerCase()));

    dailyRecords.forEach((record) => {
      if (!companies.includes(record.company)) return;
      const date = String(record.date || '').slice(0, 10);
      if (!date) return;
      const month = date.slice(0, 7);
      const key = `${month}:${record.company}`;
      const current = monthlySnapshots.get(key) || { month, company: record.company, recordedDates: new Set(), productionTotal: 0, nonProductionTotal: 0, total: 0 };
      const total = (Number(record.dayShift) || 0) + (record.company === 'Smith' ? 0 : (Number(record.nightShift) || 0));
      const department = String(record.departmentProduction || '').trim().toLowerCase();
      const group = record.company === 'Automat Irrigation'
        ? record.departmentType === 'Direct Manpower' ? 'productionTotal' : 'nonProductionTotal'
        : productionDepartments.has(department) || (!nonProductionDepartments.has(department) && record.departmentType === 'Production')
          ? 'productionTotal'
          : 'nonProductionTotal';
      current.total += total;
      current[group] += total;
      current.recordedDates.add(date);
      monthlySnapshots.set(key, current);
    });

    return [...monthlySnapshots.values()].map((snapshot) => ({
      ...snapshot,
      recordedDays: snapshot.recordedDates.size,
    })).sort((a, b) =>
      b.month.localeCompare(a.month) || a.company.localeCompare(b.company)
    );
  }, [dailyRecords, companyId, allowedCompanies]);

  const dailyCategoryTotals = useMemo(() => {
    const companies = companyId === 'all'
      ? allowedCompanies.map((company) => company.id)
      : [companyId];
    const departmentField = DAILY_MANPOWER_CONFIG.fields.find((field) => field.name === 'departmentProduction');
    const productionDepartments = new Set(departmentField.optionsFor({ company: 'all', departmentType: 'Production' }).map((department) => department.trim().toLowerCase()));
    const nonProductionDepartments = new Set(departmentField.optionsFor({ company: 'all', departmentType: 'Non-Production' }).map((department) => department.trim().toLowerCase()));
    const totalsByPeriod = new Map();

    dailyRecords.forEach((record) => {
      if (!companies.includes(record.company)) return;
      const date = String(record.date || '').slice(0, 10);
      if (!date) return;
      if (selectedDailyDate && date !== selectedDailyDate) return;
      const period = selectedDailyDate ? date : date.slice(0, 7);
      const totals = totalsByPeriod.get(period) || { period, production: 0, nonProduction: 0, total: 0 };
      const headcount = (Number(record.dayShift) || 0) + (record.company === 'Smith' ? 0 : (Number(record.nightShift) || 0));
      const department = String(record.departmentProduction || '').trim().toLowerCase();
      const isProduction = record.company === 'Automat Irrigation'
        ? record.departmentType === 'Direct Manpower'
        : productionDepartments.has(department)
          || (!nonProductionDepartments.has(department) && record.departmentType === 'Production');
      if (isProduction) totals.production += headcount;
      else totals.nonProduction += headcount;
      totals.total += headcount;
      totalsByPeriod.set(period, totals);
    });

    return [...totalsByPeriod.values()].sort((a, b) => b.period.localeCompare(a.period));
  }, [dailyRecords, companyId, allowedCompanies, selectedDailyDate]);

  const irrigationDepartmentTotals = useMemo(() => {
    if (companyId !== 'Automat Irrigation') return [];
    const totals = new Map();
    const months = new Set();
    dailyRecords.forEach((record) => {
      if (record.company !== 'Automat Irrigation') return;
      const date = String(record.date || '').slice(0, 10);
      const department = String(record.departmentProduction || '').trim();
      if (!date || !department) return;
      const month = date.slice(0, 7);
      months.add(month);
      const key = `${month}:${department}`;
      const row = totals.get(key) || {
        month,
        department,
        direct: 0,
        indirect: 0,
      };
      const headcount = (Number(record.dayShift) || 0) + (Number(record.nightShift) || 0);
      if (record.departmentType === 'Direct Manpower') row.direct += headcount;
      else if (record.departmentType === 'IN-Direct Manpower') row.indirect += headcount;
      totals.set(key, row);
    });
    const departmentOrder = [
      ...IRRIGATION_DIRECT_MANPOWER_DEPARTMENTS,
      ...IRRIGATION_INDIRECT_MANPOWER_DEPARTMENTS,
    ];
    return [...months].sort((a, b) => b.localeCompare(a)).flatMap((month) =>
      departmentOrder.map((department) => totals.get(`${month}:${department}`) || {
        month, department, direct: 0, indirect: 0,
      })
    );
  }, [dailyRecords, companyId]);

  if (!canViewManpower) return null;

  return (
    <div className="space-y-4">
      <CompanySelector value={companyId} onChange={onCompanyChange} companies={allowedCompanies} />

      {/* Header / Tabs */}
      <div className="flex flex-wrap items-center gap-3">

        <div className="flex gap-1.5">
          {TABS.map((tab) => (
            <button
              key={tab.key}
              onClick={() => {
                setActive(tab.key);
                localStorage.setItem('automat_manpower_tab', tab.key);
              }}
              className="px-3 py-1.5 text-sm rounded"
              style={{
                background:
                  active === tab.key ? C.steel : C.card,
                color:
                  active === tab.key ? '#fff' : C.ink2,
                border:
                  `1px solid ${
                    active === tab.key ? C.steel : C.line
                  }`,
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>

      </div>

      {/* Manpower Content */}
      {active === 'total' && (
        <>
        {companyId === 'Automat Irrigation' && (
          <section className="overflow-x-auto rounded" style={{ background: C.card, border: `1px solid ${C.line}` }}>
            <div className="px-4 py-3" style={{ borderBottom: `1px solid ${C.line}` }}>
              <h2 className="text-sm font-semibold" style={{ color: C.ink }}>Irrigation Total Manpower by Department</h2>
              <p className="mt-1 text-xs" style={{ color: C.ink2 }}>Automatically summed from Daily Manpower entries.</p>
            </div>
            <table className="w-full text-sm">
              <thead>
                <tr style={{ color: C.ink2, background: C.paper }}>
                  {['Month', 'DEPARTMENT (Direct & IN- Direct Manpower)', 'Total Manpower from Daily Entries'].map((label) => (
                    <th key={label} className="px-4 py-2 text-left font-medium">{label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {irrigationDepartmentTotals.length ? [...new Set(irrigationDepartmentTotals.map((row) => row.month))].map((month) => (
                  <React.Fragment key={month}>
                    <tr style={{ background: C.paper, fontWeight: 600, color: C.ink }}>
                      <td colSpan="3" className="px-4 py-2">{new Date(`${month}-01T00:00:00`).toLocaleDateString('en', { month: 'long', year: 'numeric' })}</td>
                    </tr>
                    <tr style={{ background: C.card, fontWeight: 600, color: C.ink2 }}>
                      <td colSpan="3" className="px-4 py-2">Direct Manpower</td>
                    </tr>
                    {irrigationDepartmentTotals.filter((row) => row.month === month).slice(0, IRRIGATION_DIRECT_MANPOWER_DEPARTMENTS.length).map((row) => (
                      <tr key={`${row.month}:${row.department}`} style={{ borderTop: `1px solid ${C.line}`, color: C.ink }}>
                        <td className="px-4 py-2" />
                        <td className="px-4 py-2">{row.department}</td>
                        <td className="px-4 py-2">{row.direct.toLocaleString('en-IN')}</td>
                      </tr>
                    ))}
                    <tr style={{ background: C.card, fontWeight: 600, color: C.ink2 }}>
                      <td colSpan="3" className="px-4 py-2">IN-Direct Manpower</td>
                    </tr>
                    {irrigationDepartmentTotals.filter((row) => row.month === month).slice(IRRIGATION_DIRECT_MANPOWER_DEPARTMENTS.length).map((row) => (
                      <tr key={`${row.month}:${row.department}`} style={{ borderTop: `1px solid ${C.line}`, color: C.ink }}>
                        <td className="px-4 py-2" />
                        <td className="px-4 py-2">{row.department}</td>
                        <td className="px-4 py-2">{row.indirect.toLocaleString('en-IN')}</td>
                      </tr>
                    ))}
                  </React.Fragment>
                )) : (
                  <tr><td colSpan="3" className="px-4 py-4 text-center" style={{ color: C.ink2 }}>Daily Manpower entries for Automat Irrigation will appear here automatically.</td></tr>
                )}
              </tbody>
            </table>
          </section>
        )}
        <section className="overflow-x-auto rounded" style={{ background: C.card, border: `1px solid ${C.line}` }}>
          <div className="px-4 py-3" style={{ borderBottom: `1px solid ${C.line}` }}>
            <h2 className="text-sm font-semibold" style={{ color: C.ink }}>Monthly Sum of Daily Manpower</h2>
          </div>
          <table className="w-full text-sm">
            <thead>
              <tr style={{ color: C.ink2, background: C.paper }}>
                {[
                  'Month', 'Company', 'Recorded Days',
                  companyId === 'Automat Irrigation' ? 'Direct Manpower Monthly Sum' : 'Production Monthly Sum',
                  companyId === 'Automat Irrigation' ? 'IN-Direct Manpower Monthly Sum' : 'Non-Production Monthly Sum',
                  ...(companyId === 'Automat Irrigation' ? [] : ['Monthly Total']),
                ].map((label) => (
                  <th key={label} className="px-4 py-2 text-left font-medium">{label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {monthlySnapshots.length ? monthlySnapshots.map((snapshot) => (
                <tr key={`${snapshot.month}:${snapshot.company}`} style={{ borderTop: `1px solid ${C.line}`, color: C.ink }}>
                  <td className="px-4 py-2">{new Date(`${snapshot.month}-01T00:00:00`).toLocaleDateString('en', { month: 'long', year: 'numeric' })}</td>
                  <td className="px-4 py-2">{COMPANY_OPTIONS.find((company) => company.id === snapshot.company)?.label || snapshot.company}</td>
                  <td className="px-4 py-2">{snapshot.recordedDays}</td>
                  <td className="px-4 py-2">{snapshot.productionTotal.toLocaleString('en-IN')}</td>
                  <td className="px-4 py-2">{snapshot.nonProductionTotal.toLocaleString('en-IN')}</td>
                  {companyId !== 'Automat Irrigation' && <td className="px-4 py-2 font-semibold">{snapshot.total.toLocaleString('en-IN')}</td>}
                </tr>
              )) : (
                <tr><td colSpan={companyId === 'Automat Irrigation' ? 5 : 6} className="px-4 py-4 text-center" style={{ color: C.ink2 }}>No daily manpower records for this company yet.</td></tr>
              )}
            </tbody>
          </table>
        </section>
        </>
      )}
      {active === 'daily' && (
        <section className="overflow-x-auto rounded" style={{ background: C.card, border: `1px solid ${C.line}` }}>
          <div className="px-4 py-3" style={{ borderBottom: `1px solid ${C.line}` }}>
            <h2 className="text-sm font-semibold" style={{ color: C.ink }}>
              {companyId === 'Automat Irrigation' ? 'Daily Direct and IN-Direct Manpower Totals' : 'Daily Production and Non-Production Totals'}
            </h2>
          </div>
          <div style={{ maxHeight: 300, overflowY: 'auto' }}>
            <table className="w-full text-sm">
              <thead style={{ position: 'sticky', top: 0, background: C.paper, zIndex: 1 }}>
                <tr style={{ color: C.ink2 }}>
                  {[
                    selectedDailyDate ? 'Date' : 'Month',
                    companyId === 'Automat Irrigation' ? 'Direct Manpower Total' : 'Production Total',
                    companyId === 'Automat Irrigation' ? 'IN-Direct Manpower Total' : 'Non-Production Total',
                    ...(companyId === 'Automat Irrigation' ? [] : [selectedDailyDate ? 'Daily Manpower Total' : 'Monthly Manpower Total']),
                  ].map((label) => (
                    <th key={label} className="px-4 py-2 text-left font-medium">{label}</th>
                  ))}
                  }
                </tr>
              </thead>
              <tbody>
                {dailyCategoryTotals.length ? dailyCategoryTotals.map((row) => (
                  <tr key={row.period} style={{ borderTop: `1px solid ${C.line}`, color: C.ink }}>
                    <td className="px-4 py-2">{selectedDailyDate ? row.period : new Date(`${row.period}-01T00:00:00`).toLocaleDateString('en', { month: 'long', year: 'numeric' })}</td>
                    <td className="px-4 py-2">{row.production.toLocaleString('en-IN')}</td>
                    <td className="px-4 py-2">{row.nonProduction.toLocaleString('en-IN')}</td>
                    {companyId !== 'Automat Irrigation' && <td className="px-4 py-2 font-semibold">{row.total.toLocaleString('en-IN')}</td>}
                  </tr>
                )) : (
                  <tr><td colSpan={companyId === 'Automat Irrigation' ? 3 : 4} className="px-4 py-4 text-center" style={{ color: C.ink2 }}>No daily manpower records for this company yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}
      <ModuleView
        config={active === 'daily' ? DAILY_MANPOWER_CONFIG : MODULE_MAP.manpower}
        editable={canEditModule('manpower')}
        creatable={canCreateModule('manpower')}
        canDelete={canDelete}
        companyId={companyId}
        onRecordsChange={setDailyRecords}
        onSelectedDateChange={setSelectedDailyDate}
      />

    </div>
  );
}
