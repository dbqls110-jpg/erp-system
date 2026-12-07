export interface BudgetMetrics {
  plannedExpense: number;
  remaining: number | null;
  usagePercent: number;
}

/** 사용자 지정 내부 관리 기준: 영업이익에서 19% 차감. 법정 세액 계산이 아니다. */
export const NET_INCOME_RATE = 0.81;

export function calculateOperatingProfit(revenue: number | null, cost: number | null): number | null {
  if (revenue === null || cost === null) return null;
  return revenue - cost;
}

/**
 * 당기순이익은 원 미만을 버린다.
 * 원본 견적서의 과거 세율 수식은 수정하지 않고 ERP 공통 정책을 적용한다.
 */
export function calculateNetIncome(revenue: number | null, cost: number | null): number | null {
  const operatingProfit = calculateOperatingProfit(revenue, cost);
  return operatingProfit === null ? null : Math.trunc(operatingProfit * NET_INCOME_RATE);
}

export function projectCashPosition(rows: readonly {
  kind: string; amount: number; paidDate?: string | null;
  receipt?: { amount: number } | null;
  payments?: readonly { amount: number; paidDate: string | null }[];
}[], today: string) {
  const isRecordedDate = (value: string | null | undefined) => {
    if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value > today) return false;
    const date = new Date(`${value}T00:00:00Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
  };
  let received = 0, disbursed = 0, unconfirmedRevenue = 0, unconfirmedRevenueAmount = 0, undatedDisbursements = 0, hasCashRecord = false;
  for (const row of rows) {
    if (row.kind === "revenue") {
      const receivedAmount = row.receipt?.amount ?? row.amount;
      if (!isRecordedDate(row.paidDate)) { unconfirmedRevenue++; unconfirmedRevenueAmount += receivedAmount; continue; }
      hasCashRecord = true;
      received += receivedAmount;
    } else if (row.kind === "cost") {
      for (const payment of row.payments ?? []) {
        if (payment.paidDate && !isRecordedDate(payment.paidDate)) continue;
        hasCashRecord = true;
        disbursed += payment.amount;
        if (!payment.paidDate) undatedDisbursements++;
      }
    }
  }
  return { received, disbursed, balance: hasCashRecord ? received - disbursed : null, unconfirmedRevenue, unconfirmedRevenueAmount, undatedDisbursements };
}

/** 프로젝트와 같은 19% 관리 차감 후, 카드값은 순이익에서 별도 차감한다. */
export function calculateCompanyNetIncome({ revenue, cost, card }: { revenue: number; cost: number; card: number }): number {
  return Math.trunc((revenue - cost) * NET_INCOME_RATE) - card;
}
/** 카드·차트가 같은 기간과 같은 고정비 포함 기준을 사용하도록 계산을 한 곳에 둔다. */
export function calculateBudgetMetrics(
  budget: number | null,
  fixedExpense: number,
  otherExpense: number,
): BudgetMetrics {
  const plannedExpense = fixedExpense + otherExpense;
  if (budget === null || budget <= 0) {
    return { plannedExpense, remaining: budget === null ? null : budget - plannedExpense, usagePercent: 0 };
  }

  return {
    plannedExpense,
    remaining: budget - plannedExpense,
    usagePercent: Math.round((plannedExpense / budget) * 100),
  };
}
