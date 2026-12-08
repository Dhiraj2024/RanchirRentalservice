import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

/**
 * Password field with an integrated show/hide eye icon toggle that preserves the input value.
 */
export function PasswordInput({
  value,
  onChange,
  placeholder = '',
  required = false,
  autoComplete,
  name,
  id,
  leftIcon = null,
  className = 'w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500'
}) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="relative">
      {leftIcon}
      <input
        id={id}
        name={name}
        type={visible ? 'text' : 'password'}
        required={required}
        autoComplete={autoComplete}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        className={`${className} pr-10`}
      />
      <button
        type="button"
        onClick={() => setVisible((prev) => !prev)}
        aria-label={visible ? 'Hide password' : 'Show password'}
        title={visible ? 'Hide password' : 'Show password'}
        className="absolute right-2.5 top-1/2 -translate-y-1/2 z-10 p-1 rounded text-slate-500 hover:text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-500"
      >
        {visible ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
      </button>
    </div>
  );
}
