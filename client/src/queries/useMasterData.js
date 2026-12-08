import { useQuery } from '@tanstack/react-query';
import { api } from '../services/api.js';

const MASTER_STALE_TIME = 5 * 60_000;

export const useLocalities = () =>
  useQuery({
    queryKey: ['localities'],
    staleTime: MASTER_STALE_TIME,
    queryFn: async () => (await api.get('/localities')).data.data
  });

export const usePropertyTypes = () =>
  useQuery({
    queryKey: ['master', 'property-types'],
    staleTime: MASTER_STALE_TIME,
    queryFn: async () => (await api.get('/master/property-types')).data.data
  });

export const useSuitableFor = () =>
  useQuery({
    queryKey: ['master', 'suitable-for'],
    staleTime: MASTER_STALE_TIME,
    queryFn: async () => (await api.get('/master/suitable-for')).data.data
  });

export const useAmenities = () =>
  useQuery({
    queryKey: ['master', 'amenities'],
    staleTime: MASTER_STALE_TIME,
    queryFn: async () => (await api.get('/master/amenities')).data.data
  });

export const useOwnerProfessions = () =>
  useQuery({
    queryKey: ['master', 'owner-professions'],
    staleTime: MASTER_STALE_TIME,
    queryFn: async () => (await api.get('/master/owner-professions')).data.data
  });

export const usePublicSettings = () =>
  useQuery({
    queryKey: ['settings', 'public'],
    staleTime: 60_000,
    queryFn: async () => (await api.get('/settings/public')).data.data
  });
