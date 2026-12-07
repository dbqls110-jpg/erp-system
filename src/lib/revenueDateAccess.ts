import type { Session } from "next-auth";

type RevenueDateActor = Pick<Session["user"], "email" | "role" | "active">
  & Partial<Pick<Session["user"], "partnerId" | "customerId" | "venueId">>;

export function canEditRevenueDates(user: RevenueDateActor | null | undefined): boolean {
  if (user?.active !== true || user.partnerId != null || user.customerId != null || user.venueId != null) return false;
  const email = user.email?.trim().toLowerCase();
  if (email === "dbqls110@gmail.com") return user.role === "admin";
  return email === "qkrtjrdud952@gmail.com" && (user.role === "manager" || user.role === "admin");
}

export function assertCanEditRevenueDates(user: RevenueDateActor) {
  if (!canEditRevenueDates(user)) throw new Error("지정된 계정만 매출 날짜와 실제 입금을 수정할 수 있습니다.");
}
