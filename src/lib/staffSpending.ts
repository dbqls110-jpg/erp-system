import { canAccessMenu } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

export async function canManageStaffSpending(sessionUser: { id: string; role?: string } | null | undefined) {
  if (!sessionUser?.id || sessionUser.role !== "admin") return false;
  const admin = await prisma.user.findFirst({
    where: { id: sessionUser.id, role: "admin", active: true, isAgent: false, partnerId: null, customerId: null, venueId: null },
    select: { id: true },
  });
  return admin !== null && await canAccessMenu(sessionUser.id, "finance");
}
