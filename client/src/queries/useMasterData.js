import { useQuery } from '@tanstack/react-query';
import { api } from '../services/api.js';

export const useLocalities = () =>
  useQuery({
    queryKey: ['localities'],
    queryFn: async () => (await api.get('/localities')).data.data
  });

export const usePropertyTypes = () =>
  useQuery({
    queryKey: ['master', 'property-types'],
    queryFn: async () => (await api.get('/master/property-types')).data.data
  });

export const useSuitableFor = () =>
  useQuery({
    queryKey: ['master', 'suitable-for'],
    queryFn: async () => (await api.get('/master/suitable-for')).data.data
  });

export const useAmenities = () =>
  useQuery({
    queryKey: ['master', 'amenities'],
    queryFn: async () => (await api.get('/master/amenities')).data.data
  });

export const useOwnerProfessions = () =>
  useQuery({
    queryKey: ['master', 'owner-professions'],
    queryFn: async () => (await api.get('/master/owner-professions')).data.data
  });

export const usePublicSettings = () =>
  useQuery({
    queryKey: ['settings', 'public'],
    staleTime: 0,
    refetchOnMount: 'always',
    queryFn: async () => (await api.get('/settings/public')).data.data
  });
