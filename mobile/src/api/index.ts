import type { CartQuantities } from '@shared/cart';
import type {
  AuthResponse,
  DocumentCode,
  LookupResponse,
  PaymentCode,
  SyncResponse,
  TicketDto,
  UserDto,
} from '@shared/types';
import { request } from './client';

export interface ReportPayload {
  title: string;
  body: string;
  meta: Record<string, string>;
}

export interface OrderPayload {
  quantities: CartQuantities;
  documents: { type: DocumentCode; key: string }[];
  visitDate: string;
  paymentMethod: PaymentCode;
  expectedTotal: number;
}

function uploadPhoto<T>(url: string, uri: string): Promise<T> {
  const form = new FormData();
  // React Native принимает описание файла вместо Blob.
  const file = { uri, name: 'photo.jpg', type: 'image/jpeg' };
  form.append('file', file as unknown as Blob);
  return request<T>({
    method: 'POST',
    url,
    data: form,
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 60_000,
  });
}

export const api = {
  register: (data: { name: string; phone: string; password: string }) =>
    request<AuthResponse>({ method: 'POST', url: '/auth/register', data }),
  login: (data: { phone: string; password: string }) =>
    request<AuthResponse>({ method: 'POST', url: '/auth/login', data }),
  logout: (refreshToken: string) => request<void>({ method: 'POST', url: '/auth/logout', data: { refreshToken } }),

  sync: (since: string | null) =>
    request<SyncResponse>({ url: '/sync', params: since === null ? {} : { since } }),

  uploadDocument: (uri: string) => uploadPhoto<{ key: string }>('/uploads/document', uri),

  updateProfile: (data: { name: string; phone: string; password?: string }) =>
    request<UserDto>({ method: 'PATCH', url: '/me', data }),
  uploadAvatar: (uri: string) => uploadPhoto<UserDto>('/me/avatar', uri),
  removeAvatar: () => request<UserDto>({ method: 'DELETE', url: '/me/avatar' }),

  changePassword: (data: { current: string; password: string }) =>
    request<AuthResponse>({ method: 'POST', url: '/me/password', data }),
  resetPassword: (data: { phone: string; code: string; password: string }) =>
    request<AuthResponse>({ method: 'POST', url: '/auth/reset', data }),
  addPushToken: (token: string) => request<void>({ method: 'POST', url: '/me/push-token', data: { token } }),
  removePushToken: (token: string) => request<void>({ method: 'POST', url: '/push-token/remove', data: { token } }),
  deleteAccount: (password: string) => request<void>({ method: 'DELETE', url: '/me', data: { password } }),

  createOrder: ({ quantities, ...rest }: OrderPayload) =>
    request<TicketDto>({
      method: 'POST',
      url: '/orders',
      data: {
        ...rest,
        items: Object.entries(quantities).map(([code, qty]) => ({ code, qty })),
        rulesAccepted: true,
      },
    }),
  myTickets: () => request<TicketDto[]>({ url: '/me/tickets' }),

  rescheduleTicket: (id: string, visitDate: string) =>
    request<TicketDto>({ method: 'POST', url: `/me/tickets/${id}/reschedule`, data: { visitDate } }),
  cancelTicket: (id: string) => request<TicketDto>({ method: 'POST', url: `/me/tickets/${id}/cancel` }),

  lookup: (query: { qrToken: string } | { code: string }) =>
    request<LookupResponse>({ method: 'POST', url: '/admin/tickets/lookup', data: query }),
  confirmDocument: (id: number) => request<void>({ method: 'POST', url: `/admin/documents/${id}/confirm` }),
  markPaid: (id: string) => request<void>({ method: 'POST', url: `/admin/tickets/${id}/pay` }),
  redeem: (id: string, method: 'qr' | 'code') =>
    request<{ redeemedAt: string }>({ method: 'POST', url: `/admin/tickets/${id}/redeem`, data: { method } }),

  report: (data: ReportPayload) => request<void>({ method: 'POST', url: '/reports', data }),
};
