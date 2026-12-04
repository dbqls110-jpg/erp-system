import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/app/actions/crm", () => ({ registerCrmLeadAction: vi.fn(), changeCrmLeadAction: vi.fn(), searchCrmProjectsAction: vi.fn() }));

import { CrmWorkspace } from "@/app/(app)/inquiries/CrmWorkspace";
import { DashboardTodayTasks } from "@/components/projects/DashboardTodayTasks";
import type { CrmLeadView } from "@/lib/crm";
const today = "2026-11-30";
const lead = { id: "crm-demo", title: "가상 행사", customerName: "가상 회사", phone: "010-0000-0000", email: "", source: "phone", sourceKey: null, ownerId: "me", ownerName: "가상 담당자", stage: "quote_sent", version: 1, nextContactOn: today, lastContactOn: "2026-11-26", quoteSentOn: "2026-11-26", lastNote: "견적 확인", projectId: null } satisfies CrmLeadView;

describe("CRM 업무 화면", () => {
  it("연락이 필요한 건이 날짜 및 실제 기록 작업과 함께 기본 화면에 표시된다", () => {
    const html = renderToStaticMarkup(createElement(CrmWorkspace, { items: [lead, { ...lead, id: "future", title: "미래 행사", nextContactOn: "2026-12-04" }], canEdit: true, canLink: true, viewerId: "me", today }));
    expect(html).toContain("가상 행사");
    expect(html).toContain("견적 확인");
    expect(html).toContain("연락 기록");
    expect(html).toContain("고객명·영업 건 검색");
    expect(html).toContain(">전화함<");
    expect(html).toContain(">견적 보냄<");
    expect(html).toContain(">다음 연락 잡기<");
    expect(html).toContain("연락 분류 더 보기");
    expect(html).not.toContain("미래 행사");
  });
  it("대시보드에 영업 업무가 표시되고 전체 다섯 건 상한을 지킨다", () => {
    const sales = Array.from({ length: 6 }, (_, i) => ({ id: `crm-${i}`, title: `영업 후속 ${i}`, nextContactOn: today, label: "오늘 연락" as const }));
    const html = renderToStaticMarkup(createElement(DashboardTodayTasks, { tasks: [], sales, today }));
    expect(html.match(/aria-hidden="true">→/g)).toHaveLength(1);
    expect(html).toContain("전체 6건 보기");
    expect(html).toContain("영업 후속 0");
    expect(html).not.toContain("영업 후속 5");
  });
});
