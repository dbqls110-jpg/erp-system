import { describe, expect, it } from "vitest";
import { assertCanEditRevenueDates, canEditRevenueDates } from "@/lib/revenueDateAccess";

describe("두 지정 계정의 매출 날짜·입금 수정 권한", () => {
  it.each([
    ["dbqls110@gmail.com", "admin"], [" DBQLS110@gmail.com ", "admin"],
    ["qkrtjrdud952@gmail.com", "manager"], [" QKRTJRDUD952@gmail.com ", "admin"],
  ])("활성 본인·박석영 계정만 허용한다: %s", (email, role) => {
    const user = { email, role, active: true };
    expect(canEditRevenueDates(user)).toBe(true);
    expect(() => assertCanEditRevenueDates(user)).not.toThrow();
  });
  it.each([
    { email: "another@example.com", role: "admin", active: true },
    { email: "another@example.com", role: "manager", active: true },
    { email: "qkrtjrdud952@gmail.com", role: "manager", active: false },
    { email: "qkrtjrdud952@gmail.com", role: "staff", active: true },
    { email: "qkrtjrdud952@gmail.com", role: "partner", active: true },
    { email: "qkrtjrdud952@gmail.com", role: "manager", active: true, partnerId: "external" },
    { email: "dbqls110@gmail.com", role: "admin", active: true, customerId: "external" },
    { email: "dbqls110+alias@gmail.com", role: "admin", active: true },
    { email: "dbqls110@gmail.com", role: "admin", active: false },
    { email: "dbqls110@gmail.com", role: "staff", active: true },
    { email: "dbqls110@gmail.com", role: "dot", active: true },
    { email: null, role: "admin", active: true },
  ])("역할·이메일·활성 여부가 맞지 않으면 버튼과 저장을 모두 거부한다: %j", user => {
    expect(canEditRevenueDates(user)).toBe(false);
    expect(() => assertCanEditRevenueDates(user)).toThrow("지정된 계정");
  });
  it("세션이 없으면 노출하지 않는다", () => {
    expect(canEditRevenueDates(null)).toBe(false);
    expect(canEditRevenueDates(undefined)).toBe(false);
  });
});
