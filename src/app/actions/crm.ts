"use server";

import { revalidatePath } from "next/cache";
import { changeCrmLead, getCrmHistory, registerCrmLead, searchCrmProjects } from "@/lib/crm";
import { currentKoreanDateKey } from "@/lib/dateFormat";
import { CrmInputError } from "@/lib/crmPolicy";

function actionError(error: unknown) {
  return { ok: false, message: error instanceof CrmInputError ? error.message : "영업 기록을 처리하지 못했습니다. 다시 시도해 주세요." } as const;
}

export async function registerCrmLeadAction(value: unknown) {
  try {
    const data = await registerCrmLead(value);
    revalidatePath("/inquiries");
    revalidatePath("/dashboard");
    revalidatePath("/projects");
    return { ok: true, ...data } as const;
  } catch (error) { return actionError(error); }
}

export async function changeCrmLeadAction(value: unknown) {
  try {
    await changeCrmLead(value, currentKoreanDateKey());
    revalidatePath("/inquiries");
    revalidatePath("/dashboard");
    revalidatePath("/projects");
    return { ok: true } as const;
  } catch (error) { return actionError(error); }
}

export async function searchCrmProjectsAction(query: unknown) {
  try {
    return { ok: true, items: await searchCrmProjects(query) } as const;
  } catch (error) { return actionError(error); }
}

export async function getCrmHistoryAction(leadId: unknown, page: unknown) {
  try { return { ok: true, ...await getCrmHistory(leadId, page) } as const; }
  catch (error) { return actionError(error); }
}
