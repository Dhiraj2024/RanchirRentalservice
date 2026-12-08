import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

const STORAGE_KEY = 'rrs_visit_cart';
const VisitCartContext = createContext(null);

const readStoredCart = () => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

export function VisitCartProvider({ children }) {
  const [items, setItems] = useState(readStoredCart);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      // ignore storage quota errors
    }
  }, [items]);

  const hasInCart = useCallback(
    (propertyId) => items.some((p) => p._id === propertyId),
    [items]
  );

  const addToCart = useCallback((property) => {
    if (!property?._id) return false;
    let added = false;
    setItems((prev) => {
      if (prev.some((p) => p._id === property._id)) {
        return prev;
      }
      added = true;
      return [
        ...prev,
        {
          _id: property._id,
          name: property.name,
          images: property.images || [],
          locality: property.locality || null,
          propertyType: property.propertyType || null,
          pricePerDay: property.pricePerDay,
          checkInTime: property.checkInTime,
          checkOutTime: property.checkOutTime
        }
      ];
    });
    return added;
  }, []);

  const removeFromCart = useCallback((propertyId) => {
    setItems((prev) => prev.filter((p) => p._id !== propertyId));
  }, []);

  const clearCart = useCallback(() => {
    setItems([]);
  }, []);

  const value = useMemo(
    () => ({
      items,
      count: items.length,
      hasInCart,
      addToCart,
      removeFromCart,
      clearCart
    }),
    [items, hasInCart, addToCart, removeFromCart, clearCart]
  );

  return <VisitCartContext.Provider value={value}>{children}</VisitCartContext.Provider>;
}

export function useVisitCart() {
  const ctx = useContext(VisitCartContext);
  if (!ctx) {
    throw new Error('useVisitCart must be used inside VisitCartProvider');
  }
  return ctx;
}
