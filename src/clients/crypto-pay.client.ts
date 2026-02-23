import { z } from 'zod';

import { config } from '../config.js';

const createInvoiceResponseSchema = z.object({
  ok: z.literal(true),
  result: z.object({
    invoice_id: z.number().int(),
    bot_invoice_url: z.string().url(),
    status: z.string(),
  }),
});

const getInvoicesResponseSchema = z.object({
  ok: z.literal(true),
  result: z.object({
    items: z.array(
      z.object({
        invoice_id: z.number().int(),
        status: z.string(),
      }),
    ),
  }),
});

export interface CreatedInvoice {
  invoiceId: number;
  payUrl: string;
  status: string;
}

export class CryptoPayClient {
  public readonly isConfigured: boolean;

  public constructor(
    private readonly apiUrl: string,
    private readonly token?: string,
  ) {
    this.isConfigured = Boolean(token);
  }

  public static fromConfig(): CryptoPayClient {
    return new CryptoPayClient(config.CRYPTO_PAY_API_URL, config.CRYPTO_PAY_TOKEN);
  }

  public async createInvoice(amount: number, description: string): Promise<CreatedInvoice> {
    if (!this.token) {
      throw new Error('CRYPTO_PAY_TOKEN is not configured.');
    }

    const payload = {
      currency_type: 'fiat',
      fiat: 'RUB',
      amount: amount.toFixed(2),
      description,
    };

    const data = await this.request('createInvoice', 'POST', payload);
    const parsed = createInvoiceResponseSchema.parse(data);

    return {
      invoiceId: parsed.result.invoice_id,
      payUrl: parsed.result.bot_invoice_url,
      status: parsed.result.status,
    };
  }

  public async getInvoiceStatus(invoiceId: number): Promise<string | null> {
    if (!this.token) {
      throw new Error('CRYPTO_PAY_TOKEN is not configured.');
    }

    const data = await this.request(`getInvoices?invoice_ids=${invoiceId}`, 'GET');
    const parsed = getInvoicesResponseSchema.parse(data);
    const invoice = parsed.result.items.find((item) => item.invoice_id === invoiceId);

    return invoice?.status ?? null;
  }

  private async request(path: string, method: 'GET' | 'POST', body?: object): Promise<unknown> {
    const requestInit: RequestInit = {
      method,
      headers: {
        'Crypto-Pay-API-Token': this.token ?? '',
        'Content-Type': 'application/json',
      },
    };

    if (body) {
      requestInit.body = JSON.stringify(body);
    }

    const response = await fetch(`${this.apiUrl}/${path}`, requestInit);

    const data: unknown = await response.json();
    if (!response.ok) {
      throw new Error(`Crypto Pay API request failed with status ${response.status}.`);
    }

    return data;
  }
}
