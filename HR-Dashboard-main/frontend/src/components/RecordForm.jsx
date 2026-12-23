import React from 'react';
import { X, FileText, Paperclip } from 'lucide-react';
import { C, FONT_HEAD, FONT_MONO, COMPUTED } from '../config';

export default function RecordForm({ config, values, setValues, onCancel, onSubmit, onSubmitAndNew, isEdit, pendingDoc, onPendingDoc, docSupport, docBusy, docAccept = 'application/pdf,.pdf', docLabel = 'Legal document (PDF)', docButtonLabel = 'Attach PDF' }) {
  const set = (name, val, resetOnChange = []) => setValues((prev) => {
    const next = { ...prev, [name]: val };
    resetOnChange.forEach((fieldName) => { next[fieldName] = ''; });
    return next;
  });
  const computedFields = config.key === 'dailyManpower' && values.company === 'Smith'
    ? []
    : config.key === 'attendance' && values.company === 'Smith'
      ? (COMPUTED.attendance || []).filter((computed) => !['totalManDays', 'presentManDays'].includes(computed.name))
      : COMPUTED[config.key] || [];

  // The usersmgmt Designation field is a combobox — a text input with a
  // datalist, so the user can pick a listed designation OR type their own.

  return (
    <div style={{ background: C.card, border: `1px solid ${C.line}` }} className="record-entry-form p-4 rounded">
      <div className="flex items-center justify-between mb-3">
        <div style={{ fontFamily: FONT_HEAD, fontSize: 15, color: C.ink }}>
          {isEdit ? 'Edit record' : `New ${config.label.toLowerCase()} record`}
        </div>
        <button onClick={onCancel}><X size={16} style={{ color: C.ink2 }} /></button>
      </div>
      <div className="record-entry-grid grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))' }}>
        {config.fields
          .filter((field) => {
            if (config.key !== 'dailyManpower') return true;
            if (values.company === 'Smith') return field.name !== 'nightShift';
            return !['present', 'totalManpower'].includes(field.name);
          })
          .map((originalField) => {
            const f = config.key === 'dailyManpower' && values.company === 'Smith' && originalField.name === 'dayShift'
              ? { ...originalField, label: 'Shift' }
              : originalField;
            const fieldIdentity = `${f.name || ''} ${f.label || ''}`.toLowerCase();
            const isDepartmentField = /department/.test(fieldIdentity) && !/department\s*type/.test(fieldIdentity);
            const isDesignationField = /designation/.test(fieldIdentity);
            const isIrrigationLocationField = f.name === 'location'
              && values.company === 'Automat Irrigation';
            const fieldOptions = isIrrigationLocationField
              ? ['Irrigation/Haridwar']
              : f.optionsFor ? f.optionsFor(values) : (f.options || []);
            return (
              <React.Fragment key={f.name}>
              <div className="record-entry-field">
                <label className="record-entry-label" style={{ color: C.ink2, fontSize: 11.5 }}>{f.label}</label>
                {isIrrigationLocationField ? (
                  <>
                  <input
                    type="text"
                    value={values[f.name] || ''}
                    onChange={(e) => set(f.name, e.target.value)}
                    list={`custom-options-${config.key}-${f.name}`}
                    className="record-entry-control w-full mt-1 px-2.5 py-1.5 text-sm rounded"
                    style={{ border: `1px solid ${C.line}` }}
                    placeholder="Choose or type a location"
                  />
                  <datalist id={`custom-options-${config.key}-${f.name}`}>
                    {fieldOptions.map((option) => <option key={option} value={option} />)}
                  </datalist>
                  </>
                ) : (isDepartmentField && f.type === 'select') || isDesignationField ? (
                  <>
                    <input
                      type="text"
                      value={values[f.name] || ''}
                      onChange={(e) => set(f.name, e.target.value)}
                      list={`custom-options-${config.key}-${f.name}`}
                      className="record-entry-control w-full mt-1 px-2.5 py-1.5 text-sm rounded"
                      style={{ border: `1px solid ${C.line}` }}
                      placeholder={`Choose or type a ${isDesignationField ? 'designation' : 'department'}`}
                    />
                    <datalist id={`custom-options-${config.key}-${f.name}`}>
                      {fieldOptions.map((option) => {
                        const optionValue = typeof option === 'object' ? option.value : option;
                        return <option key={optionValue} value={optionValue} />;
                      })}
                    </datalist>
                  </>
                ) : f.type === 'select' ? (
                  <select
                    value={values[f.name] || ''}
                    onChange={(e) => set(
                      f.name,
                      e.target.value,
                      config.key === 'dailyManpower' && f.name === 'company'
                        ? ['departmentType', 'departmentProduction', 'nightShift', 'present', 'totalManpower']
                        : f.resetOnChange,
                    )}
                    className="record-entry-control w-full mt-1 px-2.5 py-1.5 text-sm rounded"
                    style={{ border: `1px solid ${C.line}` }}
                  >
                    <option value="">Select…</option>
                    {(f.optionsFor ? f.optionsFor(values) : f.options).map((option) => {
                      const optionValue = typeof option === 'object' ? option.value : option;
                      const optionLabel = typeof option === 'object' ? option.label : option;
                      return <option key={optionValue} value={optionValue}>{optionLabel}</option>;
                    })}
                  </select>
                ) : f.type === 'multiselect' ? (
                  <div className="mt-1 space-y-1 rounded px-2.5 py-2" style={{ border: `1px solid ${C.line}` }}>
                    {(f.optionsFor ? f.optionsFor(values) : f.options).map((option) => {
                      const optionValue = typeof option === 'object' ? option.value : option;
                      const optionLabel = typeof option === 'object' ? option.label : option;
                      const selected = Array.isArray(values[f.name]) && values[f.name].includes(optionValue);
                      return (
                        <label key={optionValue} className="flex items-center gap-2 text-xs">
                          <input
                            type="checkbox"
                            checked={selected}
                            onChange={() => set(f.name, selected
                              ? values[f.name].filter((value) => value !== optionValue)
                              : [...(values[f.name] || []), optionValue])}
                          />
                          {optionLabel}
                        </label>
                      );
                    })}
                  </div>
                ) : f.type === 'month' ? (
                  <input
                    type="month"
                    value={values[f.name] || ''}
                    onChange={(e) => set(f.name, e.target.value)}
                    className="record-entry-control w-full mt-1 px-2.5 py-1.5 text-sm rounded"
                    style={{ border: `1px solid ${C.line}` }}
                  />
                ) : f.type === 'designation' ? (
                  <>
                    <input
                      type="text"
                      value={values[f.name] || ''}
                      onChange={(e) => set(f.name, e.target.value)}
                      list={`designation-options-${f.name}`}
                      className="record-entry-control w-full mt-1 px-2.5 py-1.5 text-sm rounded"
                      style={{ border: `1px solid ${C.line}` }}
                      placeholder="Choose or type a designation"
                    />
                    <datalist id={`designation-options-${f.name}`}>
                      {(f.optionsFor ? f.optionsFor(values) : f.options).map((option) => (
                        <option key={typeof option === 'object' ? option.value : option} value={typeof option === 'object' ? option.value : option} />
                      ))}
                    </datalist>
                    <span className="mt-1 block text-xs" style={{ color: C.ink2 }}>
                      Choose a suggested title or type a custom designation.
                    </span>
                  </>
                ) : (
                  <input
                    type={f.type === 'number' ? 'text' : f.type === 'date' ? 'date' : f.type === 'password' ? 'password' : 'text'}
                    inputMode={f.type === 'number' ? 'decimal' : undefined}
                    step={f.step}
                    required={f.type === 'password' && !isEdit}
                    value={values[f.name] ?? ''}
                    onChange={(e) => set(f.name, e.target.value)}
                    placeholder={f.type === 'number' ? (f.currency ? 'e.g. 1.2 lakh or 120000' : 'Up to 2 decimal places') : undefined}
                    autoComplete={f.type === 'password' ? 'new-password' : 'off'}
                    className="record-entry-control w-full mt-1 px-2.5 py-1.5 text-sm rounded"
                    style={{ border: `1px solid ${C.line}` }}
                  />
                )}
              </div>
              {config.key === 'attendance' && values.company === 'Smith' && f.name === 'employeeStrength' && (
                (COMPUTED.attendance || []).filter((computed) => computed.name === 'totalManDays').map((computed) => (
                  <div key={computed.name} className="record-entry-field">
                    <label className="record-entry-label" style={{ color: C.ink2, fontSize: 11.5 }}>{computed.label}</label>
                    <div className="record-entry-control w-full mt-1 px-2.5 py-1.5 text-sm rounded" style={{ border: `1px solid ${C.line}`, color: C.steel, fontFamily: FONT_MONO }}>
                      {computed.compute(values)}
                    </div>
                  </div>
                ))
              )}
              </React.Fragment>
            );
          })}
      </div>

      {computedFields.length > 0 && (
        <div className="mt-4 pt-4" style={{ borderTop: `1px dashed ${C.line}` }}>
          <div style={{ color: C.ink2, fontSize: 10.5, letterSpacing: 0.5 }} className="mb-2 uppercase">
            Auto-calculated — updates as you type, nothing to fill in
          </div>
          <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))' }}>
            {computedFields.map((c) => (
              <div key={c.name}>
                <div style={{ color: C.ink2, fontSize: 11.5 }}>{c.label}</div>
                <div style={{ fontFamily: FONT_MONO, fontSize: 17, color: C.steel, marginTop: 2 }}>{c.compute(values)}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ====================================================
          PDF ATTACHMENT (Legal Documents / Separation, new record)
          The file is picked here and uploaded to the record
          automatically the moment the record is saved.
      ==================================================== */}

      {docSupport && (
        <div className="mt-4 pt-4 flex items-center gap-2 flex-wrap" style={{ borderTop: `1px dashed ${C.line}` }}>
          <div style={{ color: C.ink2, fontSize: 11.5 }}>{docLabel}:</div>
          <label
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs rounded"
            style={{
              border: `1px solid ${C.steel}`,
              color: C.steel,
              cursor: 'pointer',
            }}
          >
            <Paperclip size={13} />
            {pendingDoc ? 'Choose different file' : docButtonLabel}
            <input
              type="file"
              accept={docAccept}
              hidden
              disabled={docBusy}
              onChange={(event) => {
                onPendingDoc(event.target.files?.[0] || null);
                event.target.value = '';
              }}
            />
          </label>
          {pendingDoc && (
            <span className="flex items-center gap-1.5 text-xs" style={{ color: C.ink }}>
              <FileText size={13} style={{ color: C.steel }} />
              {pendingDoc.file.name}
              <button
                type="button"
                title="Remove"
                onClick={() => onPendingDoc(null)}
                style={{ color: C.rust, cursor: 'pointer', display: 'inline-flex' }}
              >
                <X size={12} />
              </button>
            </span>
          )}
          <span style={{ color: C.ink2, fontSize: 10.5 }}>
            Uploaded automatically when you save{config.key === 'license' ? ' — max 10 MB' : ' — max 5 MB'}
          </span>
        </div>
      )}

      <div className="flex gap-2 mt-4">
        <button onClick={onSubmit} className="px-4 py-2 text-sm rounded" style={{ background: C.steel, color: '#fff' }}>
          {isEdit ? 'Save changes' : 'Add record'}
        </button>
        {!isEdit && onSubmitAndNew && (
          <button onClick={onSubmitAndNew} className="px-4 py-2 text-sm rounded" style={{ border: `1px solid ${C.steel}`, color: C.steel }}>
            Save &amp; add another
          </button>
        )}
        <button onClick={onCancel} className="px-4 py-2 text-sm rounded" style={{ border: `1px solid ${C.line}`, color: C.ink2 }}>
          Cancel
        </button>
      </div>
    </div>
  );
}
