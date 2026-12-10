export const STOCK_CONFIRMATION_MAX_AGE_MS = 2 * 60 * 60 * 1000;

export function isStockConfirmationFresh(item, now = Date.now()) {
  const confirmedAt = new Date(item?.confirmedAt || 0).getTime();
  const nowTime = new Date(now).getTime();
  return Number.isFinite(confirmedAt)
    && confirmedAt > 0
    && confirmedAt <= nowTime
    && nowTime - confirmedAt <= STOCK_CONFIRMATION_MAX_AGE_MS;
}
