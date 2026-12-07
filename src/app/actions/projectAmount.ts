"use server";

import { revalidatePath } from "next/cache";
import { requireEditAccess } from "@/lib/actionGuards";
import { prisma } from "@/lib/prisma";
import { currentKoreanDateKey } from "@/lib/dateFormat";
import { hasRevenueDateInput, parseRevenueDates, type RevenueDates } from "@/lib/revenueDates";
import { assertCanEditRevenueDates } from "@/lib/revenueDateAccess";
import {
  recalculateProjectTotals,
  type ProjectAmountKind,
} from "@/lib/projectAmounts";

export interface ProjectAmountInput extends Partial<RevenueDates> {
  kind: ProjectAmountKind;
  amount: number;
  label?: string;
  memo?: string;
}

class AmountDeletionBlocked extends Error {
  constructor(readonly reason: "payment_records" | "revenue_receipt" | "not_found", message: string) {
    super(message);
  }
}

function parseKind(value: unknown): ProjectAmountKind {
  if (value !== "revenue" && value !== "cost") {
    throw new Error("매출 또는 매입을 선택해 주세요.");
  }
  return value;
}

function parseAmount(value: unknown): number {
  if (typeof value !== "number") {
    throw new Error("금액은 숫자로 보내야 합니다.");
  }
  const amount = value;
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    throw new Error("금액은 0보다 큰 원 단위 정수로 입력해 주세요.");
  }
  return amount;
}

function normalizeText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text || null;
}

function normalizeInput(input: ProjectAmountInput) {
  const hasDates = hasRevenueDateInput(input);
  return {
    kind: parseKind(input.kind),
    amount: parseAmount(input.amount),
    label: normalizeText(input.label),
    memo: normalizeText(input.memo),
    ...(hasDates ? parseRevenueDates(input) : {}),
  };
}

function revalidateProject(projectId: string) {
  revalidatePath(`/projects/${projectId}`);
  revalidatePath("/projects");
  revalidatePath("/finance");
  revalidatePath("/projects/stats");
  revalidatePath("/company-finance");
}

export async function createProjectAmount(projectId: string, input: ProjectAmountInput) {
  const session = await requireEditAccess("projects");
  if (hasRevenueDateInput(input)) assertCanEditRevenueDates(session.user);
  const data = normalizeInput(input);

  const amount = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${projectId}))`;
    const project = await tx.project.findUnique({ where: { id: projectId }, select: { id: true } });
    if (!project) throw new Error("프로젝트를 찾을 수 없습니다.");

    const created = await tx.projectAmount.create({ data: { projectId, ...data } });
    await recalculateProjectTotals(projectId, tx);
    return created;
  });

  revalidateProject(projectId);
  return amount;
}

export async function updateProjectAmount(
  amountId: string,
  projectId: string,
  input: ProjectAmountInput,
) {
  const session = await requireEditAccess("projects");
  if (hasRevenueDateInput(input)) assertCanEditRevenueDates(session.user);
  const data = normalizeInput(input);

  const amount = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${projectId}))`;
    const existing = await tx.projectAmount.findUnique({ where: { id: amountId }, include: { payments: { select: { id: true }, take: 1 }, receipt: { select: { amount: true } } } });
    if (!existing || existing.projectId !== projectId) {
      throw new Error("매출·매입 건을 찾을 수 없습니다.");
    }

    if (existing.payments?.length && data.kind !== "cost") throw new Error("지급 기록이 있는 매입은 매출로 바꿀 수 없습니다.");
    if (existing.receipt && data.kind !== "revenue") throw new Error("실제 입금이 기록된 매출은 매입으로 바꿀 수 없습니다.");
    if (existing.quoteContentSha256 && existing.kind !== data.kind) throw new Error("연결된 견적서의 매출·매입 구분은 변경할 수 없습니다.");
    const updated = await tx.projectAmount.update({ where: { id: amountId }, data });
    await recalculateProjectTotals(projectId, tx);
    return updated;
  });

  revalidateProject(projectId);
  return amount;
}

export async function saveProjectRevenueReceipt(projectId: string, amountId: string, form: FormData): Promise<{ ok: true } | { ok: false; message: string }> {
  const session = await requireEditAccess("projects");
  assertCanEditRevenueDates(session.user);
  const validId = (value: unknown) => typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(value);
  if (!validId(projectId) || !validId(amountId) || !(form instanceof FormData)) return { ok: false, message: "매출 항목을 확인해 주세요." };
  const entered = form.get("actualReceivedAmount");
  const text = typeof entered === "string" ? entered.trim() : "";
  if (text.length > 22 || !/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(text)) return { ok: false, message: "실제 입금액을 원 단위로 입력해 주세요." };
  const amount = Number(text.replaceAll(",", ""));
  if (!Number.isSafeInteger(amount) || amount < 1) return { ok: false, message: "실제 입금액은 1원 이상이어야 합니다." };
  let paidDate: string | null;
  try { ({ paidDate } = parseRevenueDates({ paidDate: form.get("paidDate") })); }
  catch { return { ok: false, message: "실제로 존재하는 입금일을 선택해 주세요." }; }
  if (!paidDate || paidDate > currentKoreanDateKey()) return { ok: false, message: "실제 입금일을 입력해 주세요. 미래 날짜는 입금 예정일에 남겨 주세요." };

  const saved = await prisma.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${projectId}))`;
    const existing = await tx.projectAmount.findUnique({ where: { id: amountId }, select: { projectId: true, kind: true } });
    if (!existing || existing.projectId !== projectId || existing.kind !== "revenue") return false;
    await tx.projectAmount.update({ where: { id: amountId }, data: { paidDate } });
    const audit = { amount, updatedById: session.user.id };
    await tx.projectRevenueReceipt.upsert({ where: { projectAmountId: amountId }, create: { projectAmountId: amountId, ...audit }, update: audit });
    return true;
  });
  if (!saved) return { ok: false, message: "이 프로젝트에서 매출 항목을 찾을 수 없습니다." };
  revalidateProject(projectId);
  return { ok: true };
}

export async function deleteProjectAmount(amountId: string, projectId: string) {
  await requireEditAccess("projects");

  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${projectId}))`;
    const existing = await tx.projectAmount.findUnique({ where: { id: amountId }, include: { payments: { select: { id: true }, take: 1 }, receipt: { select: { amount: true } } } });
    if (!existing || existing.projectId !== projectId) {
      throw new AmountDeletionBlocked("not_found", "매출·매입 건을 찾을 수 없습니다.");
    }

    if (existing.payments?.length) throw new AmountDeletionBlocked("payment_records", "지급 기록이 있는 매입은 삭제할 수 없습니다. 지급 기록을 먼저 확인해 주세요.");
    if (existing.receipt) throw new AmountDeletionBlocked("revenue_receipt", "실제 입금이 기록된 매출은 삭제할 수 없습니다.");
    await tx.projectAmount.delete({ where: { id: amountId } });
    await recalculateProjectTotals(projectId, tx);
  });

  revalidateProject(projectId);
}

export async function requestProjectAmountDeletion(amountId: string, projectId: string) {
  try {
    await deleteProjectAmount(amountId, projectId);
    return { ok: true } as const;
  } catch (error) {
    if (error instanceof AmountDeletionBlocked) return { ok: false, reason: error.reason } as const;
    throw error;
  }
}
