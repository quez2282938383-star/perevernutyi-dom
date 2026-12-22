import { ApiError } from '../errors';
import type { AppConfig } from '../config';
import type { PaymentCode } from '../../../shared/types';

export type PaymentState = 'pending' | 'paid' | 'failed';

export interface PaymentRequest {
  orderId: string;
  orderNumber: number;
  amountKzt: number;
}

export interface PaymentResult {
  state: PaymentState;
  externalId: string;
}

export interface PaymentProvider {
  createPayment(request: PaymentRequest): Promise<PaymentResult>;
  getStatus(externalId: string): Promise<PaymentState>;
  handleWebhook(payload: unknown): Promise<PaymentResult>;
}

/** Оплата на кассе: билет выдаётся сразу, деньги кассир принимает на входе. */
class DeskProvider implements PaymentProvider {
  async createPayment(request: PaymentRequest): Promise<PaymentResult> {
    return { state: 'pending', externalId: `desk-${request.orderId}` };
  }
  async getStatus(): Promise<PaymentState> {
    return 'pending';
  }
  async handleWebhook(): Promise<PaymentResult> {
    throw new ApiError('PAYMENT_NOT_CONFIGURED');
  }
}

/** Основа для адаптеров банков. Реальные запросы к API банка подключаются в наследниках. */
abstract class UnconfiguredBank implements PaymentProvider {
  async createPayment(): Promise<PaymentResult> {
    throw new ApiError('PAYMENT_NOT_CONFIGURED');
  }
  async getStatus(): Promise<PaymentState> {
    throw new ApiError('PAYMENT_NOT_CONFIGURED');
  }
  async handleWebhook(): Promise<PaymentResult> {
    throw new ApiError('PAYMENT_NOT_CONFIGURED');
  }
}

export class KaspiQr extends UnconfiguredBank {}
export class HalykQr extends UnconfiguredBank {}
export class CardForte extends UnconfiguredBank {}

export function paymentProvider(mode: AppConfig['paymentMode'], method: PaymentCode): PaymentProvider {
  if (mode === 'desk') return new DeskProvider();
  switch (method) {
    case 'KASPI_QR':
      return new KaspiQr();
    case 'HALYK_QR':
      return new HalykQr();
    case 'CARD_FORTE':
      return new CardForte();
  }
}
