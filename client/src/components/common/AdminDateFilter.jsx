import { Calendar, X } from 'lucide-react';

export const getTodayDateString = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());

/**
 * Reusable Admin date filter offering "All Dates", "Today" (IST), and a Custom Date Picker.
 */
export function AdminDateFilter({ value, onChange }) {
  const today = getTodayDateString();
  const isToday = value === today;

  return (
    <div className="inline-flex flex-wrap items-center gap-1.5 bg-white border border-slate-300 rounded-lg px-2 py-1">
      <Calendar className="w-4 h-4 text-slate-500 ml-0.5 shrink-0" />
      <button
        type="button"
        onClick={() => onChange('')}
        className={`px-2.5 py-1 rounded-md text-xs font-semibold transition ${
          !value
            ? 'bg-slate-900 text-white'
            : 'text-slate-600 hover:bg-slate-100'
        }`}
      >
        All Dates
      </button>
      <button
        type="button"
        onClick={() => onChange(isToday ? '' : today)}
        className={`px-2.5 py-1 rounded-md text-xs font-semibold transition ${
          isToday
            ? 'bg-brand-600 text-white'
            : 'text-slate-700 hover:bg-slate-100'
        }`}
      >
        Today
      </button>
      <div className="flex items-center gap-1 pl-1 border-l border-slate-200">
        <input
          type="date"
          aria-label="Filter by custom date"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="text-xs text-slate-800 bg-transparent focus:outline-none py-0.5"
        />
        {value && (
          <button
            type="button"
            onClick={() => onChange('')}
            title="Clear date filter"
            aria-label="Clear date filter"
            className="p-0.5 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}
