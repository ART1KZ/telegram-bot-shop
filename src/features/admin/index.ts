import { Router } from '@grammyjs/router';
import { Composer } from 'grammy';

import type { MyContext } from '../../context.js';
import { adminHandlers } from './handlers.js';

export const createAdminFeature = (): Composer<MyContext> => {
  const composer = new Composer<MyContext>();

  const callbackRouter = new Router<MyContext>((ctx) => {
    const data = ctx.callbackQuery?.data;
    if (!data?.startsWith('admin:')) {
      return undefined;
    }

    if (data === 'admin:menu') {
      return 'menu';
    }

    if (data === 'admin:add-product') {
      return 'add-product';
    }

    if (data === 'admin:entity:products') {
      return 'entity-products';
    }

    if (data === 'admin:entity:payments') {
      return 'entity-payments';
    }

    if (data === 'admin:entity:promos') {
      return 'entity-promos';
    }

    if (data === 'admin:edit-product') {
      return 'edit-product';
    }

    if (data.startsWith('admin:edit-product:select:')) {
      return 'edit-product-select';
    }

    if (data === 'admin:delete-product') {
      return 'delete-product';
    }

    if (data.startsWith('admin:delete-product:select:')) {
      return 'delete-product-select';
    }

    if (data.startsWith('admin:delete-product:confirm:')) {
      return 'delete-product-confirm';
    }

    if (data === 'admin:stock') {
      return 'stock';
    }

    if (data.startsWith('admin:stock:select:')) {
      return 'stock-select';
    }

    if (data === 'admin:lots') {
      return 'lots';
    }

    if (/^admin:lots:product:\d+(?::page:\d+)?$/u.test(data)) {
      return 'lots-product';
    }

    if (data.startsWith('admin:lots:item:')) {
      return 'lots-item';
    }

    if (data === 'admin:stats') {
      return 'stats';
    }

    if (data === 'admin:create-promo') {
      return 'create-promo';
    }

    if (data === 'admin:promo:delete') {
      return 'promo-delete';
    }

    if (data.startsWith('admin:promo:delete:select:')) {
      return 'promo-delete-select';
    }

    if (data.startsWith('admin:promo:delete:confirm:')) {
      return 'promo-delete-confirm';
    }

    if (data === 'admin:manual-topup') {
      return 'manual-topup';
    }

    if (data === 'admin:find-order') {
      return 'find-order';
    }

    if (data === 'admin:admins') {
      return 'admins';
    }

    if (data === 'admin:admins:add') {
      return 'admins-add';
    }

    if (data === 'admin:admins:list') {
      return 'admins-list';
    }

    if (data.startsWith('admin:admins:remove:')) {
      return 'admins-remove';
    }

    if (data === 'admin:admins:root-info') {
      return 'admins-root-info';
    }

    if (data.startsWith('admin:sbp:approve:')) {
      return 'approve-sbp';
    }

    if (data.startsWith('admin:sbp:reject:')) {
      return 'reject-sbp';
    }

    if (data === 'admin:sbp:requests') {
      return 'sbp-requests';
    }

    if (data.startsWith('admin:sbp:request:')) {
      return 'sbp-request';
    }

    if (data.startsWith('admin:create-product:category:')) {
      return 'stale-create-category';
    }

    return undefined;
  });

  callbackRouter.route('menu', async (ctx) => adminHandlers.openAdminMenu(ctx));
  callbackRouter.route('entity-products', async (ctx) => adminHandlers.openProductsMenu(ctx));
  callbackRouter.route('entity-payments', async (ctx) => adminHandlers.openPaymentsMenu(ctx));
  callbackRouter.route('entity-promos', async (ctx) => adminHandlers.openPromosMenu(ctx));
  callbackRouter.route('add-product', async (ctx) => adminHandlers.startCreateProduct(ctx));
  callbackRouter.route('edit-product', async (ctx) => adminHandlers.showProductsForEdit(ctx));
  callbackRouter.route('edit-product-select', async (ctx) => adminHandlers.startEditProduct(ctx));
  callbackRouter.route('delete-product', async (ctx) => adminHandlers.showProductsForDelete(ctx));
  callbackRouter.route('delete-product-select', async (ctx) =>
    adminHandlers.showDeleteProductConfirmation(ctx),
  );
  callbackRouter.route('delete-product-confirm', async (ctx) => adminHandlers.deleteProduct(ctx));
  callbackRouter.route('stock', async (ctx) => adminHandlers.showProductsForStock(ctx));
  callbackRouter.route('stock-select', async (ctx) => adminHandlers.startUploadStock(ctx));
  callbackRouter.route('lots', async (ctx) => adminHandlers.showProductsForLotEdit(ctx));
  callbackRouter.route('lots-product', async (ctx) => adminHandlers.showLotsForProduct(ctx));
  callbackRouter.route('lots-item', async (ctx) => adminHandlers.startEditLot(ctx));
  callbackRouter.route('stats', async (ctx) => adminHandlers.showStats(ctx));
  callbackRouter.route('create-promo', async (ctx) => adminHandlers.startCreatePromo(ctx));
  callbackRouter.route('promo-delete', async (ctx) => adminHandlers.showPromoCodesForDelete(ctx));
  callbackRouter.route('promo-delete-select', async (ctx) =>
    adminHandlers.showDeletePromoConfirmation(ctx),
  );
  callbackRouter.route('promo-delete-confirm', async (ctx) => adminHandlers.deletePromoCode(ctx));
  callbackRouter.route('manual-topup', async (ctx) => adminHandlers.startManualTopup(ctx));
  callbackRouter.route('find-order', async (ctx) => adminHandlers.startFindOrder(ctx));
  callbackRouter.route('admins', async (ctx) => adminHandlers.showAdminsMenu(ctx));
  callbackRouter.route('admins-add', async (ctx) => adminHandlers.startAddAdmin(ctx));
  callbackRouter.route('admins-list', async (ctx) => adminHandlers.showAdminsList(ctx));
  callbackRouter.route('admins-remove', async (ctx) => adminHandlers.removeAdmin(ctx));
  callbackRouter.route('admins-root-info', async (ctx) => adminHandlers.showRootInfo(ctx));
  callbackRouter.route('approve-sbp', async (ctx) => adminHandlers.approveSbp(ctx));
  callbackRouter.route('reject-sbp', async (ctx) => adminHandlers.rejectSbp(ctx));
  callbackRouter.route('sbp-requests', async (ctx) => adminHandlers.showPendingSbpRequests(ctx));
  callbackRouter.route('sbp-request', async (ctx) => adminHandlers.showPendingSbpRequest(ctx));
  callbackRouter.route('stale-create-category', async (ctx) =>
    adminHandlers.handleStaleCreateCategoryCallback(ctx),
  );

  composer.command('admin', async (ctx) => adminHandlers.openAdminPanel(ctx));
  composer.callbackQuery(/^admin:/, callbackRouter);

  return composer;
};
