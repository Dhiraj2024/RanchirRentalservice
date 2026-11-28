import { useQuery } from '@tanstack/react-query';
import { api } from '../services/api.js';

export const usePublicProperties = (filters = {}) =>
  useQuery({
    queryKey: ['properties', 'public', filters],
    queryFn: async () => {
      const params = {};
      Object.entries(filters).forEach(([k, v]) => {
        if (v !== '' && v !== null && v !== undefined && !(Array.isArray(v) && v.length === 0)) {
          params[k] = Array.isArray(v) ? v.join(',') : v;
        }
      });
      const res = await api.get('/properties', { params });
      return res.data;
    }
  });

export const usePublicProperty = (id) =>
  useQuery({
    queryKey: ['properties', 'public', id],
    enabled: Boolean(id),
    queryFn: async () => (await api.get(`/properties/${id}`)).data.data
  });

export const usePropertyAvailability = (id) =>
  useQuery({
    queryKey: ['properties', 'availability', id],
    enabled: Boolean(id),
    queryFn: async () => (await api.get(`/properties/${id}/availability`)).data.data
  });
