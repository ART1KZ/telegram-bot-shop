import { Prisma } from '@prisma/client';

import { config } from '../../config.js';
import { prisma } from '../../db/prisma.js';
import { normalizeAmount } from '../../common/utils/amount.js';

type SbpStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

const SBP_PENDING: SbpStatus = 'PENDING';
const SBP_APPROVED: SbpStatus = 'APPROVED';
const SBP_REJECTED: SbpStatus = 'REJECTED';
type TransactionClient = Prisma.TransactionClient;

export interface ProductWithStock {
  id: number;
  name: string;
  categoryId: number;
  categoryName: string;
  price: number;
  description: string;
  stockCount: number;
}

export interface ProductForAdmin {
  id: number;
  name: string;
  categoryId: number;
  categoryName: string;
  price: number;
  description: string;
  stockCount: number;
  purchasesCount: number;
}

export interface CategoryForAdmin {
  id: number;
  name: string;
  productsCount: number;
}

export interface StockItemForAdmin {
  id: number;
  productId: number;
  productName: string;
  categoryName: string;
  content: string;
  createdAt: Date;
}

export interface AdminStats {
  usersTotal: number;
  categoriesTotal: number;
  productsTotal: number;
  stockLotsTotal: number;
  purchasesTotal: number;
  purchasesToday: number;
  revenueTotal: number;
  revenueToday: number;
  pendingSbpRequests: number;
}

export interface PendingSbpRequestForAdmin {
  id: number;
  userId: bigint;
  username: string | null;
  screenshotFileId: string;
  createdAt: Date;
}

export interface AdminUserLookup {
  id: bigint;
  username: string | null;
  balance: number;
}

export interface AdminOrderLookup {
  id: number;
  userId: bigint;
  username: string | null;
  productId: number;
  productName: string;
  price: number;
  content: string;
  createdAt: Date;
}

export interface PromoCodeForAdmin {
  id: number;
  code: string;
  amount: number;
  activationsLeft: number;
  createdAt: Date;
}

export interface AdminListItem {
  telegramId: bigint;
  username: string | null;
  isRoot: boolean;
  createdAt: Date | null;
}

const normalizeBigInt = (value: unknown): bigint => {
  if (typeof value === 'bigint') {
    return value;
  }

  if (typeof value === 'number') {
    return BigInt(value);
  }

  return BigInt(String(value));
};

const normalizeDate = (value: unknown): Date => {
  if (value instanceof Date) {
    return value;
  }

  return new Date(String(value));
};

const ensureAdminsTable = async (): Promise<void> => {
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS admins (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      telegram_id BIGINT NOT NULL UNIQUE,
      added_by BIGINT NOT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);
};

export const adminService = {
  async isAdmin(userId: number): Promise<boolean> {
    if (userId === config.ADMIN_TELEGRAM_ID) {
      return true;
    }

    await ensureAdminsTable();
    const admin = await prisma.$queryRaw<{ id: number }[]>`
      SELECT id
      FROM admins
      WHERE telegram_id = ${BigInt(userId)}
      LIMIT 1
    `;

    return admin.length > 0;
  },

  async listCategories(): Promise<CategoryForAdmin[]> {
    const categories = await prisma.category.findMany({
      include: {
        _count: {
          select: { products: true },
        },
      },
      orderBy: { name: 'asc' },
    });

    return categories.map((category) => ({
      id: category.id,
      name: category.name,
      productsCount: category._count.products,
    }));
  },

  async listProducts(): Promise<ProductWithStock[]> {
    const products = (await prisma.product.findMany({
      include: {
        category: { select: { name: true } },
        _count: { select: { stock: true } },
      },
      orderBy: [{ categoryId: 'asc' }, { id: 'asc' }],
    })) as {
      id: number;
      name: string;
      categoryId: number;
      category: { name: string };
      price: number;
      description: string;
      _count: { stock: number };
    }[];

    return products.map((product) => ({
      id: product.id,
      name: product.name,
      categoryId: product.categoryId,
      categoryName: product.category.name,
      price: normalizeAmount(product.price),
      description: product.description,
      stockCount: product._count.stock,
    }));
  },

  async createProduct(input: {
    categoryName: string;
    name: string;
    price: number;
    description?: string;
  }): Promise<{ id: number; name: string; created: boolean }> {
    return prisma.$transaction(async (tx: TransactionClient) => {
      const normalizedPrice = normalizeAmount(input.price);
      const category = await tx.category.upsert({
        where: { name: input.categoryName },
        update: {},
        create: { name: input.categoryName },
      });

      const existing = await tx.product.findFirst({
        where: {
          categoryId: category.id,
          name: input.name,
        },
        select: { id: true, name: true },
      });

      if (existing) {
        const updated = await tx.product.update({
          where: { id: existing.id },
          data: {
            price: normalizedPrice,
            description: input.description ?? '',
          },
          select: { id: true, name: true },
        });

        return { ...updated, created: false };
      }

      try {
        const created = await tx.product.create({
          data: {
            categoryId: category.id,
            name: input.name,
            price: normalizedPrice,
            description: input.description ?? '',
          },
          select: { id: true, name: true },
        });

        return { ...created, created: true };
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          const duplicate = await tx.product.findFirst({
            where: {
              categoryId: category.id,
              name: input.name,
            },
            select: { id: true, name: true },
          });

          if (duplicate) {
            const updated = await tx.product.update({
              where: { id: duplicate.id },
              data: {
                price: normalizedPrice,
                description: input.description ?? '',
              },
              select: { id: true, name: true },
            });

            return { ...updated, created: false };
          }
        }

        throw error;
      }
    });
  },

  async updateProduct(
    productId: number,
    patch: {
      categoryName?: string;
      name?: string;
      price?: number;
      description?: string;
    },
  ): Promise<void> {
    await prisma.$transaction(async (tx: TransactionClient) => {
      let categoryId: number | undefined;
      if (patch.categoryName) {
        const category = await tx.category.upsert({
          where: { name: patch.categoryName },
          update: {},
          create: { name: patch.categoryName },
        });
        categoryId = category.id;
      }

      const data: {
        categoryId?: number;
        name?: string;
        price?: number;
        description?: string;
      } = {};

      if (categoryId !== undefined) {
        data.categoryId = categoryId;
      }
      if (patch.name !== undefined) {
        data.name = patch.name;
      }
      if (patch.price !== undefined) {
        data.price = normalizeAmount(patch.price);
      }
      if (patch.description !== undefined) {
        data.description = patch.description;
      }

      await tx.product.update({
        where: { id: productId },
        data,
      });
    });
  },

  async getProduct(productId: number): Promise<ProductForAdmin | null> {
    const product = (await prisma.product.findUnique({
      where: { id: productId },
      include: {
        category: { select: { name: true } },
        _count: {
          select: {
            stock: true,
            purchases: true,
          },
        },
      },
    })) as {
      id: number;
      name: string;
      categoryId: number;
      category: { name: string };
      price: number;
      description: string;
      _count: {
        stock: number;
        purchases: number;
      };
    } | null;

    if (!product) {
      return null;
    }

    return {
      id: product.id,
      name: product.name,
      categoryId: product.categoryId,
      categoryName: product.category.name,
      price: normalizeAmount(product.price),
      description: product.description,
      stockCount: product._count.stock,
      purchasesCount: product._count.purchases,
    };
  },

  async deleteProduct(productId: number): Promise<
    | {
        status: 'DELETED';
        name: string;
        deletedStockCount: number;
      }
    | {
        status: 'NOT_FOUND';
      }
    | {
        status: 'HAS_PURCHASES';
        purchasesCount: number;
      }
  > {
    return prisma.$transaction(async (tx: TransactionClient) => {
      const product = await tx.product.findUnique({
        where: { id: productId },
        include: {
          _count: {
            select: {
              stock: true,
              purchases: true,
            },
          },
        },
      });

      if (!product) {
        return { status: 'NOT_FOUND' } as const;
      }

      if (product._count.purchases > 0) {
        return {
          status: 'HAS_PURCHASES',
          purchasesCount: product._count.purchases,
        } as const;
      }

      await tx.stock.deleteMany({
        where: { productId },
      });

      await tx.product.delete({
        where: { id: productId },
      });

      return {
        status: 'DELETED',
        name: product.name,
        deletedStockCount: product._count.stock,
      } as const;
    });
  },

  async addStock(productId: number, lines: string[]): Promise<number> {
    const cleaned = lines.map((line) => line.trim()).filter((line) => line.length > 0);
    if (cleaned.length === 0) {
      return 0;
    }

    const result = await prisma.stock.createMany({
      data: cleaned.map((content) => ({ productId, content })),
    });

    return result.count;
  },

  async listStockItems(
    productId: number,
    page: number,
    pageSize: number,
  ): Promise<{ productName: string; total: number; items: StockItemForAdmin[] }> {
    const safePage = Number.isInteger(page) && page > 0 ? page : 1;
    const safePageSize = Number.isInteger(pageSize) && pageSize > 0 ? pageSize : 10;
    const skip = (safePage - 1) * safePageSize;

    const [product, total, items] = await prisma.$transaction([
      prisma.product.findUnique({
        where: { id: productId },
        select: { name: true },
      }),
      prisma.stock.count({
        where: { productId },
      }),
      prisma.stock.findMany({
        where: { productId },
        include: {
          product: {
            select: {
              id: true,
              name: true,
              category: {
                select: { name: true },
              },
            },
          },
        },
        orderBy: { id: 'asc' },
        skip,
        take: safePageSize,
      }),
    ]);

    if (!product) {
      throw new Error('РўРѕРІР°СЂ РЅРµ РЅР°Р№РґРµРЅ.');
    }

    return {
      productName: product.name,
      total,
      items: items.map((item) => ({
        id: item.id,
        productId: item.product.id,
        productName: item.product.name,
        categoryName: item.product.category.name,
        content: item.content,
        createdAt: item.createdAt,
      })),
    };
  },

  async getStockItem(stockId: number): Promise<StockItemForAdmin | null> {
    const item = await prisma.stock.findUnique({
      where: { id: stockId },
      include: {
        product: {
          select: {
            id: true,
            name: true,
            category: {
              select: { name: true },
            },
          },
        },
      },
    });

    if (!item) {
      return null;
    }

    return {
      id: item.id,
      productId: item.product.id,
      productName: item.product.name,
      categoryName: item.product.category.name,
      content: item.content,
      createdAt: item.createdAt,
    };
  },

  async updateStockItem(stockId: number, content: string): Promise<void> {
    await prisma.stock.update({
      where: { id: stockId },
      data: { content },
    });
  },

  async deleteStockItem(stockId: number): Promise<void> {
    await prisma.stock.delete({
      where: { id: stockId },
    });
  },

  async createPromoCode(code: string, amount: number, activationsLeft: number): Promise<void> {
    await prisma.promoCode.create({
      data: {
        code: code.trim().toUpperCase(),
        amount: normalizeAmount(amount),
        activationsLeft,
      },
    });
  },

  async listAdmins(): Promise<AdminListItem[]> {
    await ensureAdminsTable();
    const dynamicAdmins = await prisma.$queryRaw<{ telegram_id: unknown; created_at: unknown }[]>`
      SELECT telegram_id, created_at
      FROM admins
      ORDER BY created_at ASC
    `;

    const allAdminIds = [
      BigInt(config.ADMIN_TELEGRAM_ID),
      ...dynamicAdmins.map((admin) => normalizeBigInt(admin.telegram_id)),
    ];
    const uniqueAdminIds = [...new Set(allAdminIds.map((id) => id.toString()))].map((id) =>
      BigInt(id),
    );

    const users = await prisma.user.findMany({
      where: { id: { in: uniqueAdminIds } },
      select: { id: true, username: true },
    });
    const usernameById = new Map(users.map((user) => [user.id.toString(), user.username]));

    const rootAdmin: AdminListItem = {
      telegramId: BigInt(config.ADMIN_TELEGRAM_ID),
      username: usernameById.get(String(config.ADMIN_TELEGRAM_ID)) ?? null,
      isRoot: true,
      createdAt: null,
    };

    const rest: AdminListItem[] = dynamicAdmins.map((admin) => {
      const telegramId = normalizeBigInt(admin.telegram_id);
      return {
        telegramId,
        username: usernameById.get(telegramId.toString()) ?? null,
        isRoot: false,
        createdAt: normalizeDate(admin.created_at),
      };
    });

    return [rootAdmin, ...rest];
  },

  async addAdmin(
    telegramId: bigint,
    addedBy: bigint,
  ): Promise<'ADDED' | 'ALREADY_EXISTS' | 'ROOT'> {
    if (telegramId === BigInt(config.ADMIN_TELEGRAM_ID)) {
      return 'ROOT';
    }

    await ensureAdminsTable();
    const inserted = await prisma.$executeRaw`
      INSERT OR IGNORE INTO admins (telegram_id, added_by)
      VALUES (${telegramId}, ${addedBy})
    `;

    return inserted > 0 ? 'ADDED' : 'ALREADY_EXISTS';
  },

  async removeAdmin(telegramId: bigint): Promise<'REMOVED' | 'NOT_FOUND' | 'ROOT'> {
    if (telegramId === BigInt(config.ADMIN_TELEGRAM_ID)) {
      return 'ROOT';
    }

    await ensureAdminsTable();
    const deleted = await prisma.$executeRaw`
      DELETE FROM admins
      WHERE telegram_id = ${telegramId}
    `;

    return deleted > 0 ? 'REMOVED' : 'NOT_FOUND';
  },

  async listPromoCodes(limit = 40): Promise<PromoCodeForAdmin[]> {
    const safeLimit = Number.isInteger(limit) && limit > 0 ? limit : 40;

    const promoCodes = await prisma.promoCode.findMany({
      orderBy: { createdAt: 'desc' },
      take: safeLimit,
    });

    return promoCodes.map((promo) => ({
      id: promo.id,
      code: promo.code,
      amount: normalizeAmount(promo.amount),
      activationsLeft: promo.activationsLeft,
      createdAt: promo.createdAt,
    }));
  },

  async getPromoCodeById(promoId: number): Promise<PromoCodeForAdmin | null> {
    const promo = await prisma.promoCode.findUnique({
      where: { id: promoId },
    });

    if (!promo) {
      return null;
    }

    return {
      id: promo.id,
      code: promo.code,
      amount: normalizeAmount(promo.amount),
      activationsLeft: promo.activationsLeft,
      createdAt: promo.createdAt,
    };
  },

  async deletePromoCode(promoId: number): Promise<{ code: string } | null> {
    const promo = await prisma.promoCode.findUnique({
      where: { id: promoId },
      select: { code: true },
    });

    if (!promo) {
      return null;
    }

    await prisma.promoCode.delete({
      where: { id: promoId },
    });

    return { code: promo.code };
  },

  async approveSbpRequest(requestId: number, amount: number, adminId: bigint): Promise<bigint> {
    return prisma.$transaction(async (tx: TransactionClient) => {
      const normalizedAmount = normalizeAmount(amount);
      const request = (await tx.sbpTopUpRequest.findUnique({
        where: { id: requestId },
      })) as { userId: bigint; status: SbpStatus } | null;

      if (request?.status !== SBP_PENDING) {
        throw new Error('Request not found or already handled.');
      }

      await tx.user.update({
        where: { id: request.userId },
        data: { balance: { increment: normalizedAmount } },
      });

      await tx.sbpTopUpRequest.update({
        where: { id: requestId },
        data: {
          status: SBP_APPROVED,
          amount: normalizedAmount,
          approvedBy: adminId,
        },
      });

      return request.userId;
    });
  },

  async rejectSbpRequest(requestId: number, adminId: bigint): Promise<bigint> {
    const request = (await prisma.sbpTopUpRequest.findUnique({
      where: { id: requestId },
    })) as { userId: bigint; status: SbpStatus } | null;

    if (request?.status !== SBP_PENDING) {
      throw new Error('Request not found or already handled.');
    }

    await prisma.sbpTopUpRequest.update({
      where: { id: requestId },
      data: {
        status: SBP_REJECTED,
        rejectedBy: adminId,
      },
    });

    return request.userId;
  },

  async listPendingSbpRequests(limit = 20): Promise<PendingSbpRequestForAdmin[]> {
    const safeLimit = Number.isInteger(limit) && limit > 0 ? limit : 20;

    const requests = await prisma.sbpTopUpRequest.findMany({
      where: { status: SBP_PENDING },
      include: {
        user: {
          select: { username: true },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: safeLimit,
    });

    return requests.map((request) => ({
      id: request.id,
      userId: request.userId,
      username: request.user.username,
      screenshotFileId: request.screenshotFileId,
      createdAt: request.createdAt,
    }));
  },

  async getPendingSbpRequest(requestId: number): Promise<PendingSbpRequestForAdmin | null> {
    const request = await prisma.sbpTopUpRequest.findFirst({
      where: {
        id: requestId,
        status: SBP_PENDING,
      },
      include: {
        user: {
          select: { username: true },
        },
      },
    });

    if (!request) {
      return null;
    }

    return {
      id: request.id,
      userId: request.userId,
      username: request.user.username,
      screenshotFileId: request.screenshotFileId,
      createdAt: request.createdAt,
    };
  },

  async findUserByTelegramId(telegramId: bigint): Promise<AdminUserLookup | null> {
    const user = await prisma.user.findUnique({
      where: { id: telegramId },
      select: {
        id: true,
        username: true,
        balance: true,
      },
    });

    if (!user) {
      return null;
    }

    return {
      id: user.id,
      username: user.username,
      balance: normalizeAmount(user.balance),
    };
  },

  async grantBalanceManually(userId: bigint, amount: number): Promise<{ newBalance: number }> {
    const normalizedAmount = normalizeAmount(amount);
    const updated = await prisma.user.update({
      where: { id: userId },
      data: {
        balance: {
          increment: normalizedAmount,
        },
      },
      select: {
        balance: true,
      },
    });

    return { newBalance: normalizeAmount(updated.balance) };
  },

  async findOrderById(orderId: number): Promise<AdminOrderLookup | null> {
    const order = await prisma.purchase.findUnique({
      where: { id: orderId },
      include: {
        user: {
          select: {
            id: true,
            username: true,
          },
        },
        product: {
          select: {
            id: true,
            name: true,
          },
        },
      },
    });

    if (!order) {
      return null;
    }

    return {
      id: order.id,
      userId: order.user.id,
      username: order.user.username,
      productId: order.product.id,
      productName: order.product.name,
      price: normalizeAmount(order.price),
      content: order.content,
      createdAt: order.createdAt,
    };
  },

  async getStats(): Promise<AdminStats> {
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    const [
      usersTotal,
      categoriesTotal,
      productsTotal,
      stockLotsTotal,
      purchasesTotal,
      purchasesToday,
      revenueTotalAggregate,
      revenueTodayAggregate,
      pendingSbpRequests,
    ] = await prisma.$transaction([
      prisma.user.count(),
      prisma.category.count(),
      prisma.product.count(),
      prisma.stock.count(),
      prisma.purchase.count(),
      prisma.purchase.count({
        where: {
          createdAt: {
            gte: todayStart,
          },
        },
      }),
      prisma.purchase.aggregate({
        _sum: {
          price: true,
        },
      }),
      prisma.purchase.aggregate({
        where: {
          createdAt: {
            gte: todayStart,
          },
        },
        _sum: {
          price: true,
        },
      }),
      prisma.sbpTopUpRequest.count({
        where: {
          status: SBP_PENDING,
        },
      }),
    ]);

    return {
      usersTotal,
      categoriesTotal,
      productsTotal,
      stockLotsTotal,
      purchasesTotal,
      purchasesToday,
      revenueTotal: normalizeAmount(revenueTotalAggregate._sum.price ?? 0),
      revenueToday: normalizeAmount(revenueTodayAggregate._sum.price ?? 0),
      pendingSbpRequests,
    };
  },
};
