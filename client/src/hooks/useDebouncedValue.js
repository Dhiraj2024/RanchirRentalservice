import { useEffect, useState } from 'react';

/**
 * Delays updating the returned value until `delayMs` ms after the last change,
 * preventing redundant API calls on every keystroke on low-end devices.
 */
export function useDebouncedValue(value, delayMs = 300) {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);

  return debounced;
}
