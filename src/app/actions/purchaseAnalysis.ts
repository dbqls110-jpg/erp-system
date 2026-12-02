"use server";

import { revalidatePath } from "next/cache";
import { PurchaseMetadataError, updatePurchaseMeta } from "@/lib/purchaseAnalysisData";

export async function updatePurchaseMetaAction(input: unknown) {
  try {
    await updatePurchaseMeta(input);
    revalidatePath("/company-finance");
    return { ok: true } as const;
  } catch (error) {
    return { ok: false, message: error instanceof PurchaseMetadataError ? error.message : "매입 분류를 저장하지 못했습니다." } as const;
  }
}
