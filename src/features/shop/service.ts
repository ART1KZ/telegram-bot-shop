import type { Prisma } from '@prisma/client';

import { prisma } from '../../db/prisma.js';
import { fromMinorUnits, normalizeAmount, toMinorUnits } from '../../common/utils/amount.js';

export interface CategoryListItem {
  id: number;
  name: string;
  stockCount: number;
}

export interface ProductListItem {
  id: number;
  categoryId: number;
  name: string;
  description: string;
  price: number;
  stockCount: number;
}

interface PurchaseSuccess {
  ok: true;
  orderIds: number[];
  quantity: number;
  productName: string;
  contents: string[];
  unitPrice: number;
  totalPrice: number;
  newBalance: number;
}

interface PurchaseFailure {
  ok: false;
  reason: 'NOT_FOUND' | 'OUT_OF_STOCK' | 'INSUFFICIENT_FUNDS' | 'INVALID_QUANTITY';
}

export type PurchaseResult = PurchaseSuccess | PurchaseFailure;

class PurchaseError extends Error {
  public constructor(public readonly reason: PurchaseFailure['reason']) {
    super(reason);
  }
}

type TransactionClient = Prisma.TransactionClient;

export const shopService = {
  async listCategories(): Promise<CategoryListItem[]> {
    const categories = (await prisma.category.findMany({
      include: {
        products: {
          select: {
            _count: {
              select: { stock: true },
            },
          },
        },
      },
      orderBy: { id: 'asc' },
    })) as { id: number; name: string; products: { _count: { stock: number } }[] }[];

    return categories.map((category) => ({
      id: category.id,
      name: category.name,
      stockCount: category.products.reduce((sum, product) => sum + product._count.stock, 0),
    }));
  },

  async listProducts(categoryId: number): Promise<ProductListItem[]> {
    const products = (await prisma.product.findMany({
      where: { categoryId },
      include: {
        _count: {
          select: { stock: true },
        },
      },
      orderBy: { id: 'asc' },
    })) as {
      id: number;
      categoryId: number;
      name: string;
      description: string;
      price: number;
      _count: { stock: number };
    }[];

    return products.map((product) => ({
      id: product.id,
      categoryId: product.categoryId,
      name: product.name,
      description: product.description,
      price: normalizeAmount(product.price),
      stockCount: product._count.stock,
    }));
  },

  async getProduct(productId: number): Promise<ProductListItem | null> {
    const product = (await prisma.product.findUnique({
      where: { id: productId },
      include: {
        _count: {
          select: { stock: true },
        },
      },
    })) as {
      id: number;
      categoryId: number;
      name: string;
      description: string;
      price: number;
      _count: { stock: number };
    } | null;

    if (!product) {
      return null;
    }

    return {
      id: product.id,
      categoryId: product.categoryId,
      name: product.name,
      description: product.description,
      price: normalizeAmount(product.price),
      stockCount: product._count.stock,
    };
  },

  async buyProduct(userId: bigint, productId: number, quantity = 1): Promise<PurchaseResult> {
    try {
      const result: PurchaseSuccess = await prisma.$transaction(async (tx: TransactionClient) => {
        if (!Number.isInteger(quantity) || quantity <= 0) {
          throw new PurchaseError('INVALID_QUANTITY');
        }

        const [user, product] = await Promise.all([
          tx.user.findUnique({ where: { id: userId } }),
          tx.product.findUnique({ where: { id: productId } }),
        ]);

        if (!user || !product) {
          throw new PurchaseError('NOT_FOUND');
        }

        const unitPriceMinor = toMinorUnits(product.price);
        const totalPriceMinor = unitPriceMinor * quantity;
        const userBalanceMinor = toMinorUnits(user.balance);
        if (userBalanceMinor < totalPriceMinor) {
          throw new PurchaseError('INSUFFICIENT_FUNDS');
        }

        const stockItems = await tx.$queryRaw<{ id: number; content: string }[]>`
          SELECT id, content
          FROM stock
          WHERE product_id = ${productId}
          ORDER BY RANDOM()
          LIMIT ${quantity}
        `;

        if (stockItems.length < quantity) {
          throw new PurchaseError('OUT_OF_STOCK');
        }

        for (const stockItem of stockItems) {
          await tx.stock.delete({ where: { id: stockItem.id } });
        }

        const updatedUser = await tx.user.update({
          where: { id: userId },
          data: { balance: { decrement: fromMinorUnits(totalPriceMinor) } },
          select: { balance: true },
        });

        const orderIds: number[] = [];
        for (const stockItem of stockItems) {
          const purchase = await tx.purchase.create({
            data: {
              userId,
              productId: product.id,
              price: fromMinorUnits(unitPriceMinor),
              content: stockItem.content,
            },
            select: {
              id: true,
            },
          });
          orderIds.push(purchase.id);
        }

        return {
          ok: true as const,
          orderIds,
          quantity,
          productName: product.name,
          contents: stockItems.map((stockItem) => stockItem.content),
          unitPrice: fromMinorUnits(unitPriceMinor),
          totalPrice: fromMinorUnits(totalPriceMinor),
          newBalance: fromMinorUnits(toMinorUnits(updatedUser.balance)),
        };
      });

      return result;
    } catch (error: unknown) {
      if (error instanceof PurchaseError) {
        return { ok: false, reason: error.reason };
      }

      if (error instanceof Error && error.message.includes('P2025')) {
        return { ok: false, reason: 'OUT_OF_STOCK' };
      }

      throw error;
    }
  },
};
