import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/lib/inquiry-notifications-store", () => ({ useInquiryNotifications: () => ({ enabled: false, failed: false, counts: {} }) }));
vi.mock("@/app/(app)/inquiries/UnifiedInquiryInbox", () => ({ UnifiedInquiryInbox: () => null }));
vi.mock("@/app/(app)/inquiries/InquiriesKanban", () => ({ InquiriesKanban: () => null }));
vi.mock("@/app/(app)/inquiries/SpaceRegistrationKanban", () => ({ SpaceRegistrationKanban: () => null }));
vi.mock("@/app/(app)/inquiries/SpaceRentalKanban", () => ({ SpaceRentalKanban: () => null }));

import { InquiriesWorkspace } from "@/app/(app)/inquiries/InquiriesWorkspace";

function render(view: "unified" | "mail" | "customer") {
  return renderToStaticMarkup(createElement(InquiriesWorkspace, {
    initialView: view, initialInquiries: [], initialSpaceRegistrations: [], initialSpaceRentals: [], canEdit: false,
    notificationKeys: { customer: [], "space-registration": [], "space-rental": [] },
  }));
}

describe("문의 현황의 내 메일 이동", () => {
  it("문의 현황 안에서 기존 개인 메일 주소를 바로 연다", () => {
    const nav = render("unified").match(/<nav\b[^>]*aria-label="문의 현황 보기"[\s\S]*?<\/nav>/)?.[0];
    expect(nav).toContain('href="/inquiries?view=mail"');
    expect(nav).toMatch(/<a[^>]*aria-current="page"[^>]*>[\s\S]*?홈페이지·프로젝트<\/a>/);
    expect(render("customer")).not.toContain('aria-label="문의 현황 보기"');
  });

  it("기존 메일 주소를 직접 열어도 문의 현황이 선택되고 두 보기를 전환할 수 있다", () => {
    const html = render("mail");
    expect(html).toMatch(/<button[^>]*aria-pressed="true"[^>]*>문의 현황<\/button>/);
    const nav = html.match(/<nav\b[^>]*aria-label="문의 현황 보기"[\s\S]*?<\/nav>/)?.[0];
    expect(nav).toContain('href="/inquiries?view=unified"');
    expect(nav).toMatch(/<a[^>]*aria-current="page"[^>]*>[\s\S]*?내 메일<\/a>/);
  });
});
