import { describe, expect, it } from "vitest";
import { crmNeedsNextContact, hasUnansweredQuote, isCompletedEventLead } from "@/lib/crmPolicy";
import { projectNeedsBackfill, scopedProjectBackfill } from "@/lib/projectTaskPolicy";
import { projectCashPosition } from "@/lib/financeMetrics";
import { measureCrmFollowThrough } from "@/lib/crmFollowThrough";

const today = "2026-12-02";
const quote = { stage: "quote_sent" as const, nextContactOn: null, lastExchange: { kind: "quote_sent" as const, happenedOn: today } };

describe("ERP 다음 행동", () => {
  it("견적 당일에도 다음 연락일이 비었으면 보완 대상으로 표시한다", () => {
    expect(crmNeedsNextContact(quote)).toBe(true);
    expect(crmNeedsNextContact({ ...quote, nextContactOn: "2026-12-04" })).toBe(false);
    expect(crmNeedsNextContact({ ...quote, stage: "won" })).toBe(false);
  });
  it("다음 날짜와 관계없이 최신 고객 회신 시 견적 미회신에서 빼고 재발송 시 다시 잡는다", () => {
    expect(hasUnansweredQuote({ ...quote, nextContactOn: "2026-12-04" })).toBe(true);
    expect(hasUnansweredQuote({ ...quote, lastExchange: { kind: "customer_reply", happenedOn: today } })).toBe(false);
    expect(hasUnansweredQuote({ ...quote, stage: "closed" })).toBe(false);
  });
  it("수주와 완료만으로 행사 종료를 추정하지 않는다", () => {
    expect(isCompletedEventLead("won", { status: "completed", eventDate: "2026-12-01" }, today)).toBe(true);
    expect(isCompletedEventLead("won", { status: "completed", eventDate: null }, today)).toBe(false);
    expect(isCompletedEventLead("won", { status: "completed", eventDate: "2026-12-03" }, today)).toBe(false);
    expect(isCompletedEventLead("won", { status: "active", eventDate: "2026-12-01" }, today)).toBe(false);
  });
  it("예정일 전에 옮긴 계획을 중복 집계하지 않고, 회신을 발신 연락으로 세지 않는다", () => {
    expect(measureCrmFollowThrough([
      { leadId: "a", kind: "quote_sent", loggedOn: "2026-11-20", happenedOn: "2026-11-20", nextContactOn: "2026-11-23" },
      { leadId: "a", kind: "schedule", loggedOn: "2026-11-21", happenedOn: null, nextContactOn: "2026-11-24" },
      { leadId: "a", kind: "called", loggedOn: "2026-11-25", happenedOn: "2026-11-24", nextContactOn: null },
      { leadId: "b", kind: "schedule", loggedOn: "2026-11-21", happenedOn: null, nextContactOn: "2026-11-24" },
      { leadId: "b", kind: "customer_reply", loggedOn: "2026-11-25", happenedOn: "2026-11-25", nextContactOn: null },
      { leadId: "c", kind: "schedule", loggedOn: "2026-11-29", happenedOn: null, nextContactOn: today },
    ], "2026-11-02", today)).toEqual({ total: 2, onTime: 1 });
  });
  it("활성 프로젝트의 빈 범위와 임박한 미배정 과업을 찾고 자동 리마인드는 제외한다", () => {
    const task = { id: "task-1", isDone: false, assigneeId: null };
    const project = { status: "active", workScope: " ", eventDate: "2026-12-09" };
    expect(projectNeedsBackfill(project, [task, { ...task, id: "reminder-event" }, { ...task, id: "done", isDone: true }], today))
      .toEqual({ scopeMissing: true, unassigned: [task] });
    expect(projectNeedsBackfill({ ...project, eventDate: "2026-12-10" }, [task], today))
      .toEqual({ scopeMissing: true, unassigned: [] });
    expect(projectNeedsBackfill({ ...project, status: "completed" }, [task], today))
      .toEqual({ scopeMissing: false, unassigned: [] });
  });
  it("내 업무에서도 팀 공용 미배정 과업을 숨기지 않고 다른 담당자의 범위 누락만 구분한다", () => {
    const task = { id: "task", isDone: false, assigneeId: null };
    const project = { status: "active", workScope: null, eventDate: "2026-12-07" };
    expect(scopedProjectBackfill(project, [task], today, { projectOwnerId: "other", viewerId: "mine", showAll: false }))
      .toEqual({ scopeMissing: false, unassigned: [task] });
    expect(scopedProjectBackfill(project, [task], today, { projectOwnerId: "", viewerId: "mine", showAll: false }))
      .toEqual({ scopeMissing: true, unassigned: [task] });
  });
});

describe("프로젝트 확인 입출금", () => {
  it("수수료 차감 후 실입금액을 사용하고 장부 매출액은 그대로 둔다", () => {
    const revenue = { kind: "revenue", amount: 1_000_000, paidDate: "2026-12-01", receipt: { amount: 900_000 } };
    expect(projectCashPosition([revenue, { kind: "cost", amount: 300_000, payments: [{ amount: 300_000, paidDate: "2026-12-01" }] }], today))
      .toMatchObject({ received: 900_000, disbursed: 300_000, balance: 600_000 });
    expect(revenue.amount).toBe(1_000_000);
  });
  it("입금일이 비거나 미래면 지정된 입금액도 확인된 합계에 넣지 않는다", () => {
    const undated = { kind: "revenue", amount: 1_000_000, paidDate: null, receipt: { amount: 900_000 } };
    expect(projectCashPosition([undated, { ...undated, paidDate: "2026-12-21" }], today))
      .toMatchObject({ received: 0, balance: null, unconfirmedRevenue: 2, unconfirmedRevenueAmount: 1_800_000 });
  });
  it("계산서만 발행한 매출은 제외하고 날짜 미정이지만 확인된 지급은 포함한다", () => {
    expect(projectCashPosition([
      { kind: "revenue", amount: 2000, paidDate: "2026-12-01" },
      { kind: "revenue", amount: 9000, paidDate: null },
      { kind: "cost", amount: 3500, payments: [{ amount: 700, paidDate: null }, { amount: 400, paidDate: "2026-12-01" }] },
    ], today)).toEqual({ received: 2000, disbursed: 1100, balance: 900, unconfirmedRevenue: 1, unconfirmedRevenueAmount: 9000, undatedDisbursements: 1 });
  });
  it("입출금이 확인되지 않으면 0원 잔액을 확정하지 않는다", () => {
    expect(projectCashPosition([{ kind: "revenue", amount: 4000, paidDate: "2026-12-03" }], today).balance).toBeNull();
  });
});
