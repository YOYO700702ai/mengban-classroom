export const TASK_REWARD_MIN = 5;
export const TASK_REWARD_MAX = 20;
export const TASK_REWARD_DEFAULT = 20;

export function isValidTaskReward(value: number): boolean {
  return Number.isFinite(value) && Number.isInteger(value) && value >= TASK_REWARD_MIN && value <= TASK_REWARD_MAX;
}

export const BANK_DEPOSIT_COST = 100;
export const BANK_DEPOSIT_PAYOUT = 200;
export const BANK_DEPOSIT_DAYS = 14;
export const BANK_DEPOSIT_PROFIT = BANK_DEPOSIT_PAYOUT - BANK_DEPOSIT_COST;

export const BANK_FRUIT_LIMIT = 5;
export const BANK_FRUIT_MAX_PROFIT = BANK_FRUIT_LIMIT * 5;
export const BANK_WEEKLY_PROFIT_LIMIT = BANK_DEPOSIT_PROFIT + BANK_FRUIT_MAX_PROFIT;
