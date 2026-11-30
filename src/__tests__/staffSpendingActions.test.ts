import { beforeEach, describe, expect, it, vi } from "vitest";

const effects = vi.hoisted(() => ({ session: vi.fn(), user: vi.fn(), write: vi.fn(), refresh: vi.fn() }));
vi.mock("next-auth", () => ({ getServerSession: effects.session }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findFirst: effects.user }, staffSpendingEstimate: { upsert: effects.write } } }));
vi.mock("@/lib/permissions", () => ({ canAccessMenu: vi.fn().mockResolvedValue(true) }));
vi.mock("next/cache", () => ({ revalidatePath: effects.refresh }));

import * as financeActions from "@/app/actions/finance";

function estimateInput(fields: Record<string, string> = {}) {
  const form = new FormData();
  for (const [key, value] of Object.entries({ month: "2026-11", staff: "seokjun", amount: "12000", ...fields })) form.set(key, value);
  return form;
}

describe("monthly staff spending estimate", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    effects.session.mockResolvedValue({ user: { id: "owner", role: "admin" } });
    effects.user.mockResolvedValue({ id: "owner" });
    effects.write.mockResolvedValue({});
  });

  it("upserts only the named person's month, with the session ID as editor", async () => {
    expect(typeof financeActions.saveStaffSpendingEstimate).toBe("function");
    expect(await financeActions.saveStaffSpendingEstimate({ ok: false, message: "" }, estimateInput({ updatedById: "spoofed", amount: "0" }))).toMatchObject({ ok: true });
    expect(effects.write).toHaveBeenCalledWith({
      where: { month_staffKey: { month: "2026-11", staffKey: "seokjun" } },
      create: { month: "2026-11", staffKey: "seokjun", amount: 0, updatedById: "owner" },
      update: { amount: 0, updatedById: "owner" },
    });
    expect(effects.refresh).toHaveBeenCalledWith("/finance");
  });

  const invalidInputs: Record<string, string>[] = [
    { staff: "other" }, { month: "2026-13" }, { month: "2026-1" },
    { amount: "-1" }, { amount: "1.2" }, { amount: "2147483648" }, { amount: "" },
  ];
  it.each(invalidInputs)("does not store invalid input: %j", async (fields) => {
    expect(await financeActions.saveStaffSpendingEstimate({ ok: false, message: "" }, estimateInput(fields))).toMatchObject({ ok: false });
    expect(effects.write).not.toHaveBeenCalled();
  });

  it("rejects an admin-looking session whose current account is not an eligible admin", async () => {
    effects.user.mockResolvedValueOnce(null);
    expect(await financeActions.saveStaffSpendingEstimate({ ok: false, message: "" }, estimateInput())).toMatchObject({ ok: false });
    expect(effects.user).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "owner", role: "admin", active: true, isAgent: false, partnerId: null, customerId: null, venueId: null } }));
    expect(effects.write).not.toHaveBeenCalled();
  });

  it("rejects signed-out attempts before reading or writing the database", async () => {
    effects.session.mockResolvedValueOnce(null);
    expect(await financeActions.saveStaffSpendingEstimate({ ok: false, message: "" }, estimateInput())).toMatchObject({ ok: false });
    expect(effects.user).not.toHaveBeenCalled();
    expect(effects.write).not.toHaveBeenCalled();
  });
});
