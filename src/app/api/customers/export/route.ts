import { getServerSession } from "next-auth";
import * as XLSX from "xlsx";
import { authOptions } from "@/lib/auth";
import { isExternal } from "@/lib/calendarVisibility";
import { customerListQuery, parseCustomerListFilters } from "@/lib/customerList";
import { currentKoreanDateKey } from "@/lib/dateFormat";
import { canAccessMenu } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { formatRecordNumber } from "@/lib/recordNumber";

export async function GET(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return new Response("로그인이 필요합니다.", { status: 401 });
  const viewer = await prisma.user.findUnique({
    where: { id: session.user.id }, select: { id: true, active: true, role: true, partnerId: true, customerId: true, venueId: true, isAgent: true },
  });
  if (!viewer?.active || viewer.isAgent || isExternal(viewer) || !await canAccessMenu(viewer.id, "customers")) {
    return new Response("고객 조회 권한이 없습니다.", { status: 403 });
  }
  const filters = parseCustomerListFilters(Object.fromEntries(new URL(request.url).searchParams));
  const { where, orderBy } = customerListQuery(filters);
  const customers = await prisma.customer.findMany({
    where, orderBy, take: 5001, select: { name: true, category: true, industry: true, manager: true, phone: true, email: true, status: true, recordNumber: { select: { number: true } } },
  });
  if (customers.length > 5000) return new Response("5,000건 이내로 검색 조건을 좁혀 주세요.", { status: 413 });
  const worksheet = XLSX.utils.aoa_to_sheet([
    ["고객 번호", "회사명", "업종", "담당자", "연락처", "이메일", "분류", "상태"],
    ...customers.map(row => [
      row.recordNumber ? formatRecordNumber("customer", row.recordNumber.number) : "", row.name, row.industry ?? "",
      row.manager ?? "", row.phone ?? "", row.email ?? "", row.category ?? "", row.status ?? "",
    ]),
  ]);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "고객");
  const file = XLSX.write(workbook, { bookType: "xlsx", type: "array" }) as ArrayBuffer;
  return new Response(file, { headers: {
    "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "Content-Disposition": `attachment; filename="erp-customers-${currentKoreanDateKey()}.xlsx"`,
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
  } });
}
