const RUB_PRECISION = 100;

export const toMinorUnits = (value: number): number => {
  if (!Number.isFinite(value)) {
    throw new Error('Amount must be a finite number.');
  }

  return Math.round((value + Number.EPSILON) * RUB_PRECISION);
};

export const fromMinorUnits = (value: number): number => {
  if (!Number.isFinite(value)) {
    throw new Error('Minor amount must be a finite number.');
  }

  return value / RUB_PRECISION;
};

export const normalizeAmount = (value: number): number => fromMinorUnits(toMinorUnits(value));

export const parsePositiveAmount = (value: string): number | null => {
  const normalized = value.trim().replace(',', '.');
  const amount = Number(normalized);
  if (!Number.isFinite(amount)) {
    return null;
  }

  const minorUnits = toMinorUnits(amount);
  if (minorUnits <= 0) {
    return null;
  }

  return fromMinorUnits(minorUnits);
};
