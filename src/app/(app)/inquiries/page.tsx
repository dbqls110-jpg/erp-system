import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { canEditMenu, requireMenuAccess } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { getInquiryNotificationSnapshot } from "@/lib/inquiryNotifications";
import { InquiriesWorkspace } from "./InquiriesWorkspace";
import { Suspense } from "react";
import { InquiryEmailSettings } from "@/components/InquiryEmailSettings";
import { isInquiryEmailOwner } from "@/lib/inquiryEmailPolicy";
import { inquiryKey } from "@/lib/inquiryNotificationKeys";
import { getCrmView } from "@/lib/crm";
import { currentKoreanDateKey } from "@/lib/dateFormat";
import { CrmWorkspace } from "./CrmWorkspace";
import Link from "next/link";

export default async function InquiriesPage({ searchParams }: { searchParams: Promise<{ mail?: string; inbox?: string; view?: string; lead?: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect("/login");
  await requireMenuAccess(session.user.id, "inquiries", session.user.role);
  const { mail: mailResult, inbox: inboxResult, view, lead } = await searchParams;
  if (view === "crm") {
    const focusLead = typeof lead === "string" && /^[a-zA-Z0-9_-]{1,100}$/.test(lead) ? lead : undefined;
    const state = await getCrmView().catch(() => null);
    return <div className="space-y-4">
      <nav aria-label="문의 보기 선택" className="inline-flex flex-wrap gap-0.5 rounded-[10px] bg-muted p-[3px]">
        {([["unified", "문의 현황"], ["customer", "고객 문의"], ["mail", "내 메일"], ["space-registration", "공간 등록"], ["space-rental", "공간대관"]] as const).map(([key, label]) =>
          <Link key={key} href={`/inquiries?view=${key}`} className="inline-flex min-h-10 items-center rounded-lg px-3.5 py-1.5 text-[13px] text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">{label}</Link>)}
        <span aria-current="page" className="inline-flex min-h-10 items-center rounded-lg bg-background px-3.5 py-1.5 text-[13px] font-semibold shadow-xs">영업 관리</span>
      </nav>
      {state ? <CrmWorkspace key={focusLead ?? "crm"} {...state} today={currentKoreanDateKey()} initialLead={focusLead} />
        : <p role="alert" className="rounded-lg border border-border px-4 py-3 text-sm text-destructive">영업 목록을 불러오지 못했습니다. 권한을 확인하거나 다시 열어 주세요.</p>}
    </div>;
  }
  const initialView = view === "customer" || view === "mail" || view === "space-registration" || view === "space-rental" ? view
    : inboxResult ? "mail" : "unified";
  if (initialView === "mail") {
    return <div className="space-y-5">
      {inboxResult === "connection-failed" && <p role="alert" className="text-sm text-destructive">내 메일 연결을 완료하지 못했습니다. Google 승인·Gmail API 설정을 확인하고 ‘내 메일 연결’에서 다시 시도해 주세요.</p>}
      <InquiriesWorkspace key="mail" initialView="mail" initialInquiries={[]} initialSpaceRegistrations={[]} initialSpaceRentals={[]} canEdit={false}
        notificationKeys={{ customer: [], "space-registration": [], "space-rental": [] }} />
    </div>;
  }

  const [snapshot, canEdit] = await Promise.all([
    getInquiryNotificationSnapshot(),
    canEditMenu(session.user.id, "inquiries", session.user.role),
  ]);
  const { inquiries, registrations: spaceRegistrations, rentals: spaceRentals, keys } = snapshot;
  const projectNames = [...new Set([
    ...inquiries.map((inquiry) => inquiry.projectName),
    ...spaceRentals.map((rental) => rental.projectName),
  ].filter(Boolean))];
  const projects = projectNames.length === 0
    ? []
    : await prisma.project.findMany({
      where: { name: { in: projectNames } },
      select: { id: true, name: true },
      orderBy: { createdAt: "asc" },
    });
  const projectIdsByName = new Map<string, string>();
  for (const project of projects) {
    // 같은 이름의 프로젝트가 있으면 먼저 만들어진 링크를 유지해 임의의 프로젝트로 바뀌지 않게 한다.
    if (!projectIdsByName.has(project.name)) projectIdsByName.set(project.name, project.id);
  }
  const inquiriesWithProjectIds = inquiries.map((inquiry) => ({
    ...inquiry,
    inboxKey: inquiryKey("customer", inquiry.identity),
    projectId: inquiry.projectName ? projectIdsByName.get(inquiry.projectName) : undefined,
  }));
  const spaceRentalsWithProjectIds = spaceRentals.map((rental) => ({
    ...rental,
    inboxKey: inquiryKey("space-rental", rental.identity),
    projectId: rental.projectName ? projectIdsByName.get(rental.projectName) : undefined,
  }));

  return (
    <div className="space-y-5">
      <div className="sr-only">
        <h1 className="text-xl font-semibold tracking-tight">문의</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          홈페이지로 들어온 문의를 연락 단계별로 관리합니다. 카드의 제목을 누르면 상세 내용을 볼 수 있습니다.
        </p>
      </div>
      <InquiriesWorkspace
        key={initialView}
        initialView={initialView}
        initialInquiries={inquiriesWithProjectIds}
        initialSpaceRegistrations={spaceRegistrations.map(row => ({ ...row, inboxKey: inquiryKey("space-registration", row.identity) }))}
        initialSpaceRentals={spaceRentalsWithProjectIds}
        canEdit={canEdit}
        notificationKeys={keys}
      />
      {isInquiryEmailOwner(session.user) && <details className="rounded-xl border border-border p-4"><summary className="cursor-pointer text-sm font-medium">홈페이지 새 문의 이메일 알림 설정</summary><div className="mt-4"><Suspense fallback={<p className="text-sm text-muted-foreground">이메일 알림 설정 확인 중…</p>}><InquiryEmailSettings connectionFailed={mailResult === "connection-failed"} /></Suspense></div></details>}
    </div>
  );
}
