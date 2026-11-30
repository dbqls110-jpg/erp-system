"use server";

import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { requireEditAccess } from "@/lib/actionGuards";
import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { canManageStaffSpending } from "@/lib/staffSpending";
import { parseStaffSpendingEstimate } from "@/lib/staffSpendingPolicy";

export async function setBudget(formData: FormData) {
  const session = await getServerSession(authOptions);
  if (session?.user?.role !== "admin") throw new Error("Unauthorized");

  const year = parseInt(formData.get("year") as string);
  const month = parseInt(formData.get("month") as string);
  const amount = parseFloat(formData.get("amount") as string);

  await prisma.budget.upsert({
    where: { year_month: { year, month } },
    update: { amount },
    create: { year, month, amount },
  });
  revalidatePath("/finance");
}

export async function addExpense(formData: FormData) {
  const session = await requireEditAccess("finance");

  await prisma.expense.create({
    data: {
      userId: session.user.id,
      date: formData.get("date") as string,
      title: formData.get("title") as string,
      category: formData.get("category") as string,
      amount: parseFloat(formData.get("amount") as string),
      memo: (formData.get("memo") as string) || null,
    },
  });
  revalidatePath("/finance");
}

export async function deleteExpense(id: string) {
  const session = await getServerSession(authOptions);
  if (session?.user?.role !== "admin") throw new Error("Unauthorized");
  await prisma.expense.delete({ where: { id } });
  revalidatePath("/finance");
}

export async function saveStaffSpendingEstimate(_previous: { ok: boolean; message: string }, form: FormData) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user || !await canManageStaffSpending(session.user)) {
      return { ok: false, message: "인원별 추정액을 수정할 권한이 없습니다." };
    }
    const draft = parseStaffSpendingEstimate(form);
    if (!draft) return { ok: false, message: "대상 월·이름과 0 이상의 원 단위 금액을 확인해 주세요." };
    const { month, staffKey, amount } = draft;
    const updatedById = session.user.id;
    await prisma.staffSpendingEstimate.upsert({
      where: { month_staffKey: { month, staffKey } },
      create: { month, staffKey, amount, updatedById },
      update: { amount, updatedById },
    });
    revalidatePath("/finance");
    return { ok: true, message: "추정 금액을 저장했습니다." };
  } catch {
    return { ok: false, message: "추정 금액을 저장하지 못했습니다. 새로고침 후 다시 시도해 주세요." };
  }
}
