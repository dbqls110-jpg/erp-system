import { describe, expect, it } from "vitest";
import { crmAttention, crmTodayItem, matchesCrmSearch, parseCrmChange, parseCrmRegistration } from "@/lib/crmPolicy";

const today = "2026-11-30";
const call = { leadId: "lead-1", requestId: "request-1", version: 0, kind: "quote_sent", nextContactOn: today, happenedOn: "2026-11-27", note: "검토 결과 확인" };

it("finds phone suffixes, normalized email, notes, assignees and permitted project names", () => {
  const row = { customerName: "고객사", title: "행사", phone: "010-5555-2846", email: "Demo@EXAMPLE.INVALID", ownerName: "석영", lastNote: "재견적 검토", linkedProjectLabel: "PJ-0030 겨울 전시" };
  for (const query of ["2846", "０１０５５５５", "demo@example.invalid", "석영", "재견적", "pj-0030", "겨울 전시"]) {
    expect(matchesCrmSearch(row, query)).toBe(true);
  }
  expect(matchesCrmSearch({ ...row, linkedProjectLabel: null }, "겨울 전시")).toBe(false);
});

describe("sales follow-up attention", () => {
  const quote = { id: "lead-1", title: "행사", stage: "quote_sent" as const, nextContactOn: null,
    lastExchange: { kind: "quote_sent" as const, happenedOn: "2026-11-27" } };
  it("adds an unscheduled new lead to Today without making up a contact date", () => {
    expect(crmTodayItem({ ...quote, stage: "new", lastExchange: null }, today)).toEqual({
      id: "lead-1", title: "행사", nextContactOn: null, label: "신규 미응답",
    });
  });
  it("shows an unresolved quote after three KST calendar days", () => {
    expect(crmTodayItem(quote, "2026-11-29")).toBeNull();
    expect(crmTodayItem(quote, today)?.label).toBe("견적 회신 확인");
  });
  it("prioritizes the next contact date, suppresses completed leads, and distinguishes received replies", () => {
    expect(crmTodayItem({ ...quote, nextContactOn: today }, today)?.label).toBe("오늘 연락");
    expect(crmTodayItem({ ...quote, nextContactOn: "2026-12-01" }, today)).toBeNull();
    expect(crmTodayItem({ ...quote, stage: "won" }, today)).toBeNull();
    expect(crmTodayItem({ ...quote, lastExchange: { kind: "customer_reply", happenedOn: "2026-11-29" } }, today)).toBeNull();
    expect(parseCrmChange({ ...call, kind: "customer_reply" })).toMatchObject({ kind: "customer_reply", happenedOn: "2026-11-27" });
  });
});

describe("CRM 업무·입력", () => {
  it("한국 날짜 기준 오늘·지남·미정·첫 답변을 나눈다", () => {
    expect(crmAttention({ stage: "quote_sent", nextContactOn: today }, today)).toBe("today");
    expect(crmAttention({ stage: "quote_sent", nextContactOn: "2026-11-29" }, today)).toBe("overdue");
    expect(crmAttention({ stage: "quote_sent", nextContactOn: null }, today)).toBe("unscheduled");
    expect(crmAttention({ stage: "new", nextContactOn: null }, today)).toBe("unanswered");
  });
  it("미래와 종료된 연락을 오늘 할 일에 넣지 않는다", () => {
    expect(crmAttention({ stage: "contacted", nextContactOn: "2026-12-01" }, today)).toBeNull();
    for (const stage of ["won", "closed"] as const)
      expect(crmAttention({ stage, nextContactOn: today }, today)).toBeNull();
  });
  it("실제 발송일과 다음 연락일은 구분하고 달력에 없는 날짜를 거부한다", () => {
    expect(parseCrmChange(call)).toMatchObject({ happenedOn: "2026-11-27", nextContactOn: today });
    expect(parseCrmChange({ ...call, nextContactOn: "" })).toMatchObject({ nextContactOn: null });
    expect(() => parseCrmChange({ ...call, nextContactOn: "2026-02-30" })).toThrow();
  });
  it("원본 확인 없이 홈페이지 영업 건을 만들거나 프로젝트 없이 수주할 수 없다", () => {
    expect(() => parseCrmRegistration({ kind: "website", sourceKey: "6" })).toThrow();
    expect(() => parseCrmChange({ ...call, kind: "won" })).toThrow();
    expect(parseCrmChange({ ...call, kind: "won", projectId: "erp-project" })).toMatchObject({ projectId: "erp-project" });
  });
});
