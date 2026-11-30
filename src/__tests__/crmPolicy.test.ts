import { describe, expect, it } from "vitest";
import { crmAttention, parseCrmChange, parseCrmRegistration } from "@/lib/crmPolicy";

const today = "2026-11-30";
const call = { leadId: "lead-1", requestId: "request-1", version: 0, kind: "quote_sent", nextContactOn: today, happenedOn: "2026-11-27", note: "검토 결과 확인" };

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
