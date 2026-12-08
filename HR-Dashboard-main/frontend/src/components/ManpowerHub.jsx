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
const IRRIGATION_DIRECT_DEPARTMENT_KEYS = new Set(IRRIGATION_DIRECT_MANPOWER_DEPARTMENTS.map((department) => department.trim().toLowerCase()));
const IRRIGATION_INDIRECT_DEPARTMENT_KEYS = new Set(IRRIGATION_INDIRECT_MANPOWER_DEPARTMENTS.map((department) => department.trim().toLowerCase()));

function irrigationManpowerType(record) {
  const department = String(record.departmentProduction || '').trim().toLowerCase();
  if (IRRIGATION_DIRECT_DEPARTMENT_KEYS.has(department)) return 'direct';
  if (IRRIGATION_INDIRECT_DEPARTMENT_KEYS.has(department)) return 'indirect';
  if (record.departmentType === 'Direct Manpower') return 'direct';
  if (record.departmentType === 'IN-Direct Manpower') return 'indirect';
  return null;
}

export default function ManpowerHub({
  visibleModuleKeys,
  canEditModule,
  canCreateModule,
  canDelete,
  companyId,
  onCompanyChange,
  allowedCompanies,
  initialTab = 'total',
  periodFilter,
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
      params: {
        company: 'Automat Irrigation',
        ...(periodFilter?.month ? { periodMonth: periodFilter.month } : {}),
        ...(periodFilter?.financialYear ? { periodYear: periodFilter.financialYear } : {}),
      },
      signal: controller.signal,
    }).then(({ data }) => {
      setDailyRecords(Array.isArray(data.records) ? data.records : []);
    }).catch((error) => {
      if (error.code !== 'ERR_CANCELED') setDailyRecords([]);
    });
    return () => controller.abort();
  }, [companyId, active, periodFilter]);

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
      const total = record.company === 'Smith'
        ? (Number(record.present) || 0)
        : (Number(record.dayShift) || 0) + (Number(record.nightShift) || 0);
      const department = String(record.departmentProduction || '').trim().toLowerCase();
      const irrigationType = record.company === 'Automat Irrigation' ? irrigationManpowerType(record) : null;
      const group = record.company === 'Automat Irrigation'
        ? irrigationType === 'direct' ? 'productionTotal' : irrigationType === 'indirect' ? 'nonProductionTotal' : null
        : productionDepartments.has(department) || (!nonProductionDepartments.has(department) && record.departmentType === 'Production')
          ? 'productionTotal'
          : 'nonProductionTotal';
      current.total += total;
      if (group) current[group] += total;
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
      const headcount = record.company === 'Smith'
        ? (Number(record.present) || 0)
        : (Number(record.dayShift) || 0) + (Number(record.nightShift) || 0);
      const department = String(record.departmentProduction || '').trim().toLowerCase();
      if (record.company === 'Automat Irrigation') {
        const type = irrigationManpowerType(record);
        if (type === 'direct') totals.production += headcount;
        else if (type === 'indirect') totals.nonProduction += headcount;
      } else {
        const isProduction = productionDepartments.has(department)
          || (!nonProductionDepartments.has(department) && record.departmentType === 'Production');
        if (isProduction) totals.production += headcount;
        else totals.nonProduction += headcount;
      }
      totals.total += headcount;
      totalsByPeriod.set(period, totals);
    });

    return [...totalsByPeriod.values()].sort((a, b) => b.period.localeCompare(a.period));
  }, [dailyRecords, companyId, allowedCompanies, selectedDailyDate]);

  const irrigationDailyTotals = useMemo(() => {
    if (companyId !== 'Automat Irrigation') return [];
    const totals = new Map();
    dailyRecords.forEach((record) => {
      if (record.company !== 'Automat Irrigation') return;
      const date = String(record.date || '').slice(0, 10);
      const department = String(record.departmentProduction || '').trim();
      if (!date || !department) return;
      const key = `${date}:${department}`;
      const row = totals.get(key) || { date, department, direct: 0, indirect: 0 };
      const count = (Number(record.dayShift) || 0) + (Number(record.nightShift) || 0);
      const type = irrigationManpowerType(record);
      if (type === 'direct') row.direct += count;
      else if (type === 'indirect') row.indirect += count;
      totals.set(key, row);
    });
    const order = [...IRRIGATION_DIRECT_MANPOWER_DEPARTMENTS, ...IRRIGATION_INDIRECT_MANPOWER_DEPARTMENTS];
    return [...totals.values()].sort((a, b) => b.date.localeCompare(a.date) || order.indexOf(a.department) - order.indexOf(b.department));
  }, [dailyRecords, companyId]);

  const irrigationDailyByDate = useMemo(() => {
    const byDate = new Map();
    irrigationDailyTotals.forEach((row) => {
      const daily = byDate.get(row.date) || { date: row.date, direct: 0, indirect: 0, departments: [] };
      daily.direct += row.direct;
      daily.indirect += row.indirect;
      daily.departments.push(row);
      byDate.set(row.date, daily);
    });
    return [...byDate.values()].sort((a, b) => b.date.localeCompare(a.date));
  }, [irrigationDailyTotals]);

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
              <h2 className="text-sm font-semibold" style={{ color: C.ink }}>Irrigation Total Manpower by Day and Department</h2>
              <p className="mt-1 text-xs" style={{ color: C.ink2 }}>Daily totals are automatically summed from Daily Manpower entries.</p>
            </div>
            <table className="w-full text-sm">
              <thead>
                <tr style={{ color: C.ink2, background: C.paper }}>
                  {['Date', 'Direct Manpower', 'Indirect Manpower', 'Total Manpower', 'Department Breakdown'].map((label) => (
                    <th key={label} className="px-4 py-2 text-left font-medium">{label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {irrigationDailyByDate.length ? irrigationDailyByDate.map((row) => (
                  <tr key={row.date} style={{ borderTop: `1px solid ${C.line}`, color: C.ink }}>
                    <td className="px-4 py-2">{row.date}</td>
                    <td className="px-4 py-2">{row.direct.toLocaleString('en-IN')}</td>
                    <td className="px-4 py-2">{row.indirect.toLocaleString('en-IN')}</td>
                    <td className="px-4 py-2 font-semibold">{(row.direct + row.indirect).toLocaleString('en-IN')}</td>
                    <td className="px-4 py-2">
                      <details>
                        <summary style={{ cursor: 'pointer', color: C.steel }}>View {row.departments.length} departments</summary>
                        <div className="mt-2 space-y-1" style={{ minWidth: 260 }}>
                          {row.departments.map((department) => (
                            <div key={`${row.date}:${department.department}`} className="flex justify-between gap-4 text-xs">
                              <span>{department.department}</span>
                              <span className="whitespace-nowrap">D {department.direct.toLocaleString('en-IN')} · I {department.indirect.toLocaleString('en-IN')} · Total {(department.direct + department.indirect).toLocaleString('en-IN')}</span>
                            </div>
                          ))}
                        </div>
                      </details>
                    </td>
                  </tr>
                )) : (
                  <tr><td colSpan="5" className="px-4 py-4 text-center" style={{ color: C.ink2 }}>Daily Manpower entries for Automat Irrigation will appear here automatically.</td></tr>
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
                  companyId === 'Automat Irrigation' ? 'Indirect Manpower Monthly Sum' : 'Non-Production Monthly Sum',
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
              {companyId === 'Automat Irrigation' ? 'Daily Direct and Indirect Manpower Totals' : 'Daily Production and Non-Production Totals'}
            </h2>
          </div>
          <div style={{ maxHeight: 300, overflowY: 'auto' }}>
            <table className="w-full text-sm">
              <thead style={{ position: 'sticky', top: 0, background: C.paper, zIndex: 1 }}>
                <tr style={{ color: C.ink2 }}>
                  {[
                    selectedDailyDate ? 'Date' : 'Month',
                    companyId === 'Automat Irrigation' ? 'Direct Manpower Total' : 'Production Total',
                    companyId === 'Automat Irrigation' ? 'Indirect Manpower Total' : 'Non-Production Total',
                    ...(companyId === 'Automat Irrigation' ? [] : [selectedDailyDate ? 'Daily Manpower Total' : 'Monthly Manpower Total']),
                  ].map((label) => (
                    <th key={label} className="px-4 py-2 text-left font-medium">{label}</th>
                  ))}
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
      {active === 'total' && companyId === 'Automat Irrigation' ? (
        <details className="overflow-hidden rounded" style={{ background: C.card, border: `1px solid ${C.line}` }}>
          <summary className="px-4 py-3 text-sm font-semibold" style={{ color: C.ink, cursor: 'pointer' }}>
            Manpower planning records
          </summary>
          <div className="p-2">
            <ModuleView
              config={MODULE_MAP.manpower}
              editable={canEditModule('manpower')}
              creatable={canCreateModule('manpower')}
              canDelete={canDelete}
              companyId={companyId}
              periodFilter={periodFilter}
              onRecordsChange={setDailyRecords}
              onSelectedDateChange={setSelectedDailyDate}
              dailyManpowerRecords={dailyRecords}
            />
          </div>
        </details>
      ) : (
        <ModuleView
          config={active === 'daily' ? DAILY_MANPOWER_CONFIG : MODULE_MAP.manpower}
          editable={canEditModule('manpower')}
          creatable={canCreateModule('manpower')}
          canDelete={canDelete}
          companyId={companyId}
          periodFilter={periodFilter}
          onRecordsChange={setDailyRecords}
          onSelectedDateChange={setSelectedDailyDate}
          dailyManpowerRecords={dailyRecords}
        />
      )}

    </div>
  );
}
