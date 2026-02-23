import type { Prisma } from '@prisma/client';

import { prisma } from '../../db/prisma.js';
import { CryptoPayClient } from '../../clients/crypto-pay.client.js';
import { fromMinorUnits, normalizeAmount, toMinorUnits } from '../../common/utils/amount.js';

const cryptoPayClient = CryptoPayClient.fromConfig();

type CryptoInvoiceStatus = 'PENDING' | 'PAID' | 'EXPIRED';
type TransactionClient = Prisma.TransactionClient;

type PromoRedeemResult =
  | { ok: true; amount: number; newBalance: number }
  | { ok: false; reason: 'NOT_FOUND' | 'NO_ACTIVATIONS' | 'ALREADY_ACTIVATED' };

export type CryptoInvoiceCheckResult =
  | { status: 'PAID'; credited: boolean; amount: number }
  | { status: 'PENDING' }
  | { status: 'EXPIRED' }
  | { status: 'NOT_FOUND' };

export interface PurchaseHistoryItem {
  id: number;
  productName: string;
  price: number;
  createdAt: Date;
}

export interface PurchaseHistoryDetails extends PurchaseHistoryItem {
  content: string;
}

export const profileService = {
  async getUserProfile(userId: bigint): Promise<{ balance: number; username: string | null }> {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { balance: true, username: true },
    });

    if (!user) {
      throw new Error('User not found.');
    }

    return {
      balance: normalizeAmount(user.balance),
      username: user.username,
    };
  },

  async createCryptoInvoice(
    userId: bigint,
    amount: number,
  ): Promise<{ invoiceId: number; payUrl: string }> {
    const normalizedAmount = normalizeAmount(amount);
    const createdInvoice = await cryptoPayClient.createInvoice(
      normalizedAmount,
      `Topup in Telegram bot. User: ${userId.toString()}`,
    );

    await prisma.cryptoInvoice.create({
      data: {
        userId,
        invoiceId: createdInvoice.invoiceId,
        amount: normalizedAmount,
      },
    });

    return {
      invoiceId: createdInvoice.invoiceId,
      payUrl: createdInvoice.payUrl,
    };
  },

  async checkCryptoInvoice(userId: bigint, invoiceId: number): Promise<CryptoInvoiceCheckResult> {
    const invoice = (await prisma.cryptoInvoice.findFirst({
      where: { userId, invoiceId },
      select: { amount: true, status: true },
    })) as { amount: number; status: CryptoInvoiceStatus } | null;

    if (!invoice) {
      return { status: 'NOT_FOUND' };
    }

    if (invoice.status === 'PAID') {
      return { status: 'PAID', credited: false, amount: normalizeAmount(invoice.amount) };
    }

    const externalStatus = await cryptoPayClient.getInvoiceStatus(invoiceId);
    if (externalStatus === null) {
      return { status: 'NOT_FOUND' };
    }

    if (externalStatus === 'paid') {
      const credited = await prisma.$transaction(async (tx: TransactionClient) => {
        const current = (await tx.cryptoInvoice.findUnique({
          where: { invoiceId },
          select: { status: true, amount: true },
        })) as { status: CryptoInvoiceStatus; amount: number } | null;

        if (!current || current.status === 'PAID') {
          return false;
        }

        await tx.cryptoInvoice.update({
          where: { invoiceId },
          data: { status: 'PAID', paidAt: new Date() },
        });

        await tx.user.update({
          where: { id: userId },
          data: { balance: { increment: fromMinorUnits(toMinorUnits(current.amount)) } },
        });

        return true;
      });

      return { status: 'PAID', credited, amount: normalizeAmount(invoice.amount) };
    }

    if (externalStatus === 'expired') {
      await prisma.cryptoInvoice.update({
        where: { invoiceId },
        data: { status: 'EXPIRED' },
      });
      return { status: 'EXPIRED' };
    }

    return { status: 'PENDING' };
  },

  async createSbpTopupRequest(userId: bigint, screenshotFileId: string): Promise<number> {
    const request = await prisma.sbpTopUpRequest.create({
      data: {
        userId,
        screenshotFileId,
      },
      select: { id: true },
    });

    return request.id;
  },

  async redeemPromoCode(userId: bigint, rawCode: string): Promise<PromoRedeemResult> {
    const code = rawCode.trim().toUpperCase();
    if (code.length === 0) {
      return { ok: false, reason: 'NOT_FOUND' };
    }

    const result: PromoRedeemResult = await prisma.$transaction(async (tx: TransactionClient) => {
      const promo = await tx.promoCode.findUnique({
        where: { code },
      });

      if (!promo) {
        return { ok: false as const, reason: 'NOT_FOUND' as const };
      }

      if (promo.activationsLeft <= 0) {
        return { ok: false as const, reason: 'NO_ACTIVATIONS' as const };
      }

      const existingActivation = await tx.promoCodeActivation.findFirst({
        where: { promoCodeId: promo.id, userId },
        select: { id: true },
      });

      if (existingActivation) {
        return { ok: false as const, reason: 'ALREADY_ACTIVATED' as const };
      }

      const updatedUser = await tx.user.update({
        where: { id: userId },
        data: { balance: { increment: fromMinorUnits(toMinorUnits(promo.amount)) } },
        select: { balance: true },
      });

      await tx.promoCode.update({
        where: { id: promo.id },
        data: { activationsLeft: { decrement: 1 } },
      });

      await tx.promoCodeActivation.create({
        data: {
          promoCodeId: promo.id,
          userId,
        },
      });

      return {
        ok: true as const,
        amount: normalizeAmount(promo.amount),
        newBalance: normalizeAmount(updatedUser.balance),
      };
    });

    return result;
  },

  async listPurchases(userId: bigint, limit = 15): Promise<PurchaseHistoryItem[]> {
    const safeLimit = Number.isInteger(limit) && limit > 0 ? limit : 15;

    const purchases = await prisma.purchase.findMany({
      where: { userId },
      include: {
        product: {
          select: { name: true },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: safeLimit,
    });

    return purchases.map((purchase) => ({
      id: purchase.id,
      productName: purchase.product.name,
      price: normalizeAmount(purchase.price),
      createdAt: purchase.createdAt,
    }));
  },

  async getPurchaseDetails(
    userId: bigint,
    purchaseId: number,
  ): Promise<PurchaseHistoryDetails | null> {
    const purchase = await prisma.purchase.findFirst({
      where: {
        id: purchaseId,
        userId,
      },
      include: {
        product: {
          select: { name: true },
        },
      },
    });

    if (!purchase) {
      return null;
    }

    return {
      id: purchase.id,
      productName: purchase.product.name,
      price: normalizeAmount(purchase.price),
      createdAt: purchase.createdAt,
      content: purchase.content,
    };
  },

  isCryptoConfigured(): boolean {
    return cryptoPayClient.isConfigured;
  },
};
