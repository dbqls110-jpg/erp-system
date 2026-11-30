import { after } from "next/server";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { requireMenuAccess } from "@/lib/permissions";
import { syncMissingMonthSheets } from "@/lib/financeSheet";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { toneBadgeClass } from "@/lib/badge-tone";
import { ReceiptText } from "lucide-react";
import { FinanceCharts } from "./FinanceChartsWrapper";
import { ExpenseAddButton } from "./ExpenseAddButton";
import { BudgetSetButton } from "./BudgetSetButton";
import { ExpenseDeleteButton } from "./ExpenseDeleteButton";
import { FinanceMonthNav } from "./FinanceMonthNav";
import { FixedExpensePanel } from "./FixedExpensePanel";
import { calculateBudgetMetrics } from "@/lib/financeMetrics";
import { FinanceTabs } from "./FinanceTabs";
import { NetIncomeTable } from "./NetIncomeTable";
import { fixedExpenseMonthWhere, monthKey, previousMonthKey } from "@/lib/fixedExpenseMonths";
import { koreanCalendarParts, koreanDateKey } from "@/lib/dateFormat";
import { financeHref, type FinanceView } from "@/lib/financeView";
import { canManageStaffSpending } from "@/lib/staffSpending";
import { StaffSpendingPanel } from "./StaffSpendingPanel";

const categoryLabel: Record<string, string> = {
  rent: "임차료", salary: "인건비", telecom: "통신비",
  supplies: "비품", food: "식대", software: "소프트웨어",
  insurance: "4대보험", other: "기타",
};
const categoryColors: Record<string, string> = {
  rent: "#7b68ee", salary: "#0091ff", telecom: "#6647f0",
  supplies: "#514b81", food: "#ff5b36", software: "#22c55e",
  insurance: "#f59e0b", other: "#b3b3b3",
};

export default async function FinancePage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string; month?: string; tab?: string }>;
}) {
  const params = await searchParams;
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect("/login");
  await requireMenuAccess(session.user.id, "finance", session.user.role);

  const now = new Date();
  const current = koreanCalendarParts(now);
  const year = typeof params.year === "string" && /^(20[0-9]{2}|2100)$/.test(params.year) ? Number(params.year) : current.year;
  const month = typeof params.month === "string" && /^(0?[1-9]|1[0-2])$/.test(params.month) ? Number(params.month) : current.month;
  const viewMonth = monthKey(year, month);
  const period = { year, month };
  const view: FinanceView = params.tab === "staff-spending" || params.tab === "net-income" ? params.tab : "budget";
  const showStaff = await canManageStaffSpending(session.user);
  const monthNav = <FinanceMonthNav year={year} month={month} currentYear={current.year} currentMonth={current.month} view={view} />;
  const tabs = <FinanceTabs period={period} view={view} showStaff={showStaff} />;
  if (view === "staff-spending") {
    if (!showStaff) redirect(financeHref(period, "budget"));
    const estimates = await prisma.staffSpendingEstimate.findMany({
      where: { month: { gte: monthKey(year, 1), lte: monthKey(year, 12) } },
      select: { staffKey: true, month: true, amount: true, updatedAt: true },
    });
    return <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">연간 사용액을 확인하고 선택한 달의 추정액을 수정합니다.</p>
        {monthNav}
      </div>
      {tabs}
      <StaffSpendingPanel key={viewMonth} month={viewMonth} estimates={estimates} />
    </div>;
  }

  // 끝난 달의 재무를 시트로 옮긴다. 예전에는 관리자가 API 를 직접 호출해야만 그 달
  // 탭이 생겨서 7월과 8월이 통째로 비어 있었다. 사람이 기억해서 눌러야 하는
  // 자동화는 자동화가 아니다.
  //
  // 달 단위로 판단한다. 달이 바뀌고 처음 이 화면을 열 때 지난 달이 마감되고,
  // 그 뒤로는 같은 달 안에서 몇 번을 열어도 구글을 두드리지 않는다.
  //
  // after() 로 응답을 보낸 뒤에 돌린다. 여기서 기다리면 구글 왕복만큼 화면이 늦게 뜬다.
  if (session.user.role !== "dot") after(async () => {
    try {
      await syncMissingMonthSheets();
    } catch (err) {
      console.error("[재무 시트 자동 생성 실패]", err);
    }
  });
  const isAdmin = session.user.role === "admin";
  const monthStr = String(month).padStart(2, "0");
  const previousViewMonth = previousMonthKey(viewMonth);
  const [previousYearText, previousMonthText] = previousViewMonth.split("-");
  const previousYear = Number(previousYearText);
  const previousMonth = Number(previousMonthText);

  const daysInMonth = new Date(year, month, 0).getDate();
  const monthEnd = `${year}-${monthStr}-${String(daysInMonth).padStart(2, "0")}`;
  const previousDaysInMonth = new Date(previousYear, previousMonth, 0).getDate();
  const previousMonthEnd = `${previousViewMonth}-${String(previousDaysInMonth).padStart(2, "0")}`;

  const [budget, expenses, fixedExpenses, projects, previousBudget, previousExpenses, previousFixedExpenses] = await Promise.all([
    prisma.budget.findUnique({ where: { year_month: { year, month } } }),
    prisma.expense.findMany({
      where: { date: { gte: `${year}-${monthStr}-01`, lte: monthEnd } },
      orderBy: { date: "desc" },
    }),
    prisma.fixedExpense.findMany({
      where: fixedExpenseMonthWhere(viewMonth),
      orderBy: { order: "asc" },
    }),
    prisma.project.findMany({
      select: { id: true, name: true, revenue: true, cost: true },
      orderBy: { createdAt: "desc" },
    }),
    prisma.budget.findUnique({ where: { year_month: { year: previousYear, month: previousMonth } }, select: { amount: true } }),
    prisma.expense.findMany({
      where: { date: { gte: `${previousViewMonth}-01`, lte: previousMonthEnd } },
      select: { amount: true, fixedExpenseId: true },
    }),
    prisma.fixedExpense.findMany({
      where: fixedExpenseMonthWhere(previousViewMonth),
      select: { amount: true },
    }),
  ]);

  // 이번 달 납부 완료된 고정비 ID 목록
  const checkedFixedIds = new Set(
    expenses
      .filter((e) => e.fixedExpenseId !== null)
      .map((e) => e.fixedExpenseId as string)
  );

  // 고정비 전체 합계 (납부 여부 무관)
  const totalFixed = fixedExpenses.reduce((sum, f) => sum + f.amount, 0);
  const paidFixedCount = fixedExpenses.filter(f => checkedFixedIds.has(f.id)).length;

  // 기타 지출 (고정비 외)
  const otherExpenses = expenses.filter(e => !e.fixedExpenseId);
  const totalOther = otherExpenses.reduce((sum, e) => sum + e.amount, 0);

  // 카드·차트 공통 기준: 납부 여부와 관계없이 해당 월 고정비 전체 + 기타 지출.
  const budgetMetrics = calculateBudgetMetrics(budget?.amount ?? null, totalFixed, totalOther);
  const previousFixedTotal = previousFixedExpenses.reduce((sum, expense) => sum + expense.amount, 0);
  const previousOtherTotal = previousExpenses
    .filter((expense) => expense.fixedExpenseId === null)
    .reduce((sum, expense) => sum + expense.amount, 0);
  const previousBudgetMetrics = calculateBudgetMetrics(previousBudget?.amount ?? null, previousFixedTotal, previousOtherTotal);

  // 카테고리별 집계 (실지출 + 미납부 고정비 포함)
  const byCategory = expenses.reduce((acc, e) => {
    acc[e.category] = (acc[e.category] ?? 0) + e.amount;
    return acc;
  }, {} as Record<string, number>);
  // 미납부 고정비도 카테고리에 포함
  fixedExpenses.filter(f => !checkedFixedIds.has(f.id)).forEach(f => {
    byCategory[f.category] = (byCategory[f.category] ?? 0) + f.amount;
  });

  const categoryData = Object.entries(byCategory).map(([name, value]) => ({
    name: categoryLabel[name] ?? name, value, color: categoryColors[name] ?? "#b3b3b3",
  }));

  // 일별 집계
  const byDate = expenses.reduce((acc, e) => {
    acc[e.date] = (acc[e.date] ?? 0) + e.amount;
    return acc;
  }, {} as Record<string, number>);
  const dailyData = Object.entries(byDate).sort(([a], [b]) => a.localeCompare(b))
    .map(([date, amount]) => ({ date: date.slice(5), amount }));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><p className="mt-1 text-sm text-muted-foreground">월별 예산과 지출 내역을 관리합니다.</p></div>
        <div className="flex items-center gap-3 flex-wrap">
          {monthNav}
          {isAdmin && <BudgetSetButton year={year} month={month} currentAmount={budget?.amount} />}
          <ExpenseAddButton initialDate={koreanDateKey(now)} />
        </div>
      </div>

      {tabs}
      {view === "net-income" ? <NetIncomeTable projects={projects} /> : (
          <div className="space-y-4">
      {/* 요약 카드 */}
      <div className="grid grid-cols-1 gap-[14px] @xl/main:grid-cols-2 @5xl/main:grid-cols-4">
        <Card className="@container/card h-full rounded-[12px] border border-border py-0 shadow-none dark:bg-card">
          <CardHeader className="gap-[6px] px-[18px] py-4">
            <CardDescription className="text-[12px]">이번 달 예산</CardDescription>
            <CardTitle className="text-[26px] font-bold leading-tight tracking-[-0.01em] tabular-nums" style={{ fontFamily: "var(--font-plus-jakarta-sans)" }}>{budget ? `${budget.amount.toLocaleString()}원` : "미설정"}</CardTitle>
          </CardHeader>
        </Card>
        <Card className="@container/card h-full rounded-[12px] border border-border py-0 shadow-none dark:bg-card">
          <CardHeader className="gap-[6px] px-[18px] py-4">
            <CardDescription className="text-[12px]">고정비</CardDescription>
            <CardTitle className="text-[26px] font-bold leading-tight tracking-[-0.01em] tabular-nums" style={{ fontFamily: "var(--font-plus-jakarta-sans)" }}>{totalFixed.toLocaleString()}원</CardTitle>
          </CardHeader>
          <CardContent className="px-[18px] pb-4 pt-0">
            <p className="text-[12px] leading-4 text-muted-foreground">{paidFixedCount}/{fixedExpenses.length}건 납부</p>
          </CardContent>
        </Card>
        <Card className="@container/card h-full rounded-[12px] border border-border py-0 shadow-none dark:bg-card">
          <CardHeader className="gap-[6px] px-[18px] py-4">
            <CardDescription className="text-[12px]">기타 지출</CardDescription>
            <CardTitle className={`text-[26px] font-bold leading-tight tracking-[-0.01em] tabular-nums ${totalOther > 0 ? "text-destructive" : "text-foreground"}`} style={{ fontFamily: "var(--font-plus-jakarta-sans)" }}>{totalOther.toLocaleString()}원</CardTitle>
          </CardHeader>
          <CardContent className="px-[18px] pb-4 pt-0">
            {budget && <p className="text-[12px] leading-4 text-muted-foreground">예산의 {budgetMetrics.usagePercent}% 소진 (고정비 포함)</p>}
          </CardContent>
        </Card>
        <Card className="@container/card h-full rounded-[12px] border border-border py-0 shadow-none dark:bg-card">
          <CardHeader className="gap-[6px] px-[18px] py-4">
            <CardDescription className="text-[12px]">잔여 예산</CardDescription>
            <CardTitle className={`text-[26px] font-bold leading-tight tracking-[-0.01em] tabular-nums ${budgetMetrics.remaining !== null && budgetMetrics.remaining < 0 ? "text-destructive" : "text-primary"}`} style={{ fontFamily: "var(--font-plus-jakarta-sans)" }}>
              {budgetMetrics.remaining !== null ? `${budgetMetrics.remaining.toLocaleString()}원` : "미설정"}
            </CardTitle>
          </CardHeader>
          <CardContent className="px-[18px] pb-4 pt-0">
            {budgetMetrics.remaining !== null && <p className="text-[12px] leading-4 text-muted-foreground">고정비 포함 차감</p>}
          </CardContent>
        </Card>
      </div>

      <p className="text-[11.5px] text-muted-foreground">
        <span className="mr-2 font-medium text-foreground">{previousMonth}월 마감</span>
        예산 {previousBudget?.amount.toLocaleString() ?? "미설정"} · 고정비 {previousFixedTotal.toLocaleString()} · 지출 {previousOtherTotal.toLocaleString()} · 잔액 {previousBudgetMetrics.remaining?.toLocaleString() ?? "미설정"}
      </p>

      {/* 고정비 */}
      <Card className="rounded-[12px] border border-border py-0 shadow-none">
        <CardHeader className="border-b border-[#f0f0f0] px-4 py-3.5 dark:border-border">
          <CardTitle className="text-[14px] font-semibold text-foreground">
            고정비 ({fixedExpenses.filter(f => checkedFixedIds.has(f.id)).length}/{fixedExpenses.length} 납부)
          </CardTitle>
        </CardHeader>
        <CardContent className="px-4 py-4">
          <FixedExpensePanel
            items={fixedExpenses}
            checkedIds={checkedFixedIds}
            year={year}
            month={month}
            isAdmin={isAdmin}
          />
        </CardContent>
      </Card>

      {/* 차트 */}
      {(categoryData.length > 0 || dailyData.length > 0) && (
        <FinanceCharts
          categoryData={categoryData}
          dailyData={dailyData}
          budget={budget?.amount}
          plannedExpense={budgetMetrics.plannedExpense}
          usagePercent={budgetMetrics.usagePercent}
        />
      )}

      {/* 지출 내역 */}
      <Card className="rounded-[12px] border border-border py-0 shadow-none">
        <CardHeader className="border-b border-[#f0f0f0] px-4 py-3.5 dark:border-border">
          <CardTitle className="text-[14px] font-semibold text-foreground">
            지출 내역
          </CardTitle>
        </CardHeader>
        <CardContent className="px-4 py-4">
          {expenses.length === 0 ? (
            <div className="flex flex-col items-center gap-3 py-12 text-center">
              <ReceiptText className="size-6 text-muted-foreground" aria-hidden="true" />
              <p className="text-sm text-muted-foreground">이번 달 지출 내역이 없습니다.</p>
            </div>
          ) : (
            <div className="space-y-1">
              {expenses.map((e) => (
                <div key={e.id} className="flex items-center justify-between gap-3 border-b border-[#f0f0f0] py-3 text-[12px] last:border-0 dark:border-border">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="w-16 shrink-0 text-muted-foreground">{e.date.slice(5)}</span>
                    <span className="truncate font-medium text-foreground">{e.title}</span>
                    <Badge variant="outline" className={toneBadgeClass("blue")}>{categoryLabel[e.category]}</Badge>
                    {e.memo && <span className="max-w-xs truncate text-[11.5px] text-muted-foreground">{e.memo}</span>}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{e.amount.toLocaleString()}원</span>
                    {isAdmin && <ExpenseDeleteButton id={e.id} title={e.title} />}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
          </div>
      )}
    </div>
  );
}
