import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  TravelClaim,
  TravelMine,
  TravelRates,
  TravelRequests,
  TravelSend,
  TravelSign,
  TravelTeam,
  TravelTrip,
  TravelTripBody,
} from '@uptimo/shared';
import { downloadFile, http } from '../../../data/index.js';

/** The travel routes (ADR 0420), read and written with the sign-in token. */
const P = '/api/v1/travel';
const KEY = ['travel'] as const;

const json = (method: string, body: unknown): RequestInit => ({
  method,
  body: JSON.stringify(body),
});

/** One person's month: the caller's own, or (`person`) someone a supervisor logs for. */
export function useMine(month: string | null, person: string | null = null) {
  const query = new URLSearchParams({
    ...(month ? { month } : {}),
    ...(person ? { person } : {}),
  }).toString();
  return useQuery({
    queryKey: [...KEY, 'mine', month, person],
    queryFn: () => http<TravelMine>(`${P}/mine${query ? `?${query}` : ''}`),
  });
}

export function useTeam(month: string | null, enabled = true) {
  return useQuery({
    queryKey: [...KEY, 'team', month],
    queryFn: () => http<TravelTeam>(`${P}/team${month ? `?month=${month}` : ''}`),
    enabled,
  });
}

export function useClaim(id: string) {
  return useQuery({
    queryKey: [...KEY, 'claim', id],
    queryFn: () => http<TravelClaim>(`${P}/claims/${encodeURIComponent(id)}`),
  });
}

/** The caller's claims and those waiting for their signature, for "My requests". Off without a travel right. */
export function useTravelRequests(enabled: boolean) {
  return useQuery({
    queryKey: [...KEY, 'requests'],
    queryFn: () => http<TravelRequests>(`${P}/requests`),
    enabled,
    // the Actions board stays open for hours: claims sent meanwhile appear within a minute, as leave's do
    refetchInterval: 60_000,
  });
}

export function useRates(enabled = true) {
  return useQuery({
    queryKey: [...KEY, 'rates'],
    queryFn: () => http<TravelRates>(`${P}/rates`),
    enabled,
  });
}

/** Every travel read again after a write: the month, the team, the claim and the rates move together. */
function useWrite<A, R>(write: (args: A) => Promise<R>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: write,
    onSettled: () => void client.invalidateQueries({ queryKey: KEY }),
  });
}

export const useSaveTrip = () =>
  useWrite(({ id, body }: { id: string | null; body: TravelTripBody }) =>
    id
      ? http<TravelTrip>(`${P}/trips/${encodeURIComponent(id)}`, json('PUT', body))
      : http<TravelTrip>(`${P}/trips`, json('POST', body)),
  );

export const useRemoveTrip = () =>
  useWrite((id: string) =>
    http<{ ok: true }>(`${P}/trips/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  );

export const useSend = () =>
  useWrite((body: TravelSend) => http<TravelClaim>(`${P}/send`, json('POST', body)));

export const useSign = () =>
  useWrite(({ id, body }: { id: string; body: TravelSign }) =>
    http<TravelClaim>(`${P}/claims/${encodeURIComponent(id)}/sign`, json('POST', body)),
  );

export const useSaveRates = () =>
  useWrite((rates: TravelRates) => http<TravelRates>(`${P}/rates`, json('PUT', rates)));

export const downloadClaimPdf = (id: string, file: string) =>
  downloadFile(`${P}/claims/${encodeURIComponent(id)}/pdf`, file);

export const downloadTeamExcel = (month: string) =>
  downloadFile(`${P}/team/xlsx?month=${month}`, `travel-claims-${month}.xlsx`);
