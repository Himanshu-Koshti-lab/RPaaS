import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { http, HttpError } from '../api/http';
import type { User } from '../api/types';

export const useMe = () =>
  useQuery({
    queryKey: ['me'],
    queryFn: () => http<User>('/api/auth/me').catch((e) => (e instanceof HttpError && e.status === 401 ? null : Promise.reject(e))),
    staleTime: Infinity,
  });

export const useLogin = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (email: string) => http<User>('/api/auth/login', { method: 'POST', body: JSON.stringify({ email }) }),
    onSuccess: (u) => qc.setQueryData(['me'], u),
  });
};

export const useLogout = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => http('/api/auth/logout', { method: 'POST' }),
    onSuccess: () => {
      qc.clear();
      qc.setQueryData(['me'], null);
    },
  });
};
