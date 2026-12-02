import { getServerSession } from "next-auth";
import Link from "next/link";
import { authOptions } from "@/lib/auth";
import { canEditMenu, requireMenuAccess } from "@/lib/permissions";
import { Building2, Download, RefreshCw } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { RecordNumber } from "@/components/ui/record-number";
import { customerListHref, customerListQuery, parseCustomerListFilters } from "@/lib/customerList";
import { RESPONSIVE_CONTENT_SELECT_CLASS } from "@/lib/selectStyles";
import { PageIntro } from "@/components/ui/page-intro";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toneBadgeClass } from "@/lib/badge-tone";
import { prisma } from "@/lib/prisma";
import { CustomerCreateButton } from "./CustomerCreateButton";
import { CustomerEditButton } from "./CustomerEditButton";
import { PartyQuotesDialog } from "@/components/PartyQuotesDialog";
import { isExternal } from "@/lib/calendarVisibility";
import { redirect } from "next/navigation";

type CustomerSearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function CustomersPage({ searchParams }: { searchParams?: CustomerSearchParams }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id || session.user.active === false) redirect("/login");
  if (isExternal(session.user)) redirect("/dashboard");
  await requireMenuAccess(session.user.id, "customers", session.user.role);

  const filters = parseCustomerListFilters(await searchParams);
  const { category: categoryParam, status: statusParam, industry: industryParam, q: keyword, sort, size, page } = filters;
  const query = customerListQuery(filters);

  // 권한 확인 후 독립적인 목록·수정 권한 조회만 병렬로 실행한다.
  const [canEdit, rows, industryRows, count] = await Promise.all([
    canEditMenu(session.user.id, "customers", session.user.role),
    prisma.customer.findMany({
      ...query,
      include: { recordNumber: { select: { number: true } }, _count: { select: { quotes: true } }, projects: { include: { project: { select: { id: true, name: true } } } } },
    }),
    prisma.customer.findMany({
      where: { industry: { not: null }, NOT: { industry: "" } },
      orderBy: { industry: "asc" },
      distinct: ["industry"],
      select: { industry: true },
    }),
    prisma.customer.count({ where: query.where }),
  ]);
  const lastPage = Math.max(1, Math.ceil(count / size));
  if (page > lastPage) redirect(customerListHref("/customers", filters, lastPage));
  const industries = industryRows.flatMap((row) => (row.industry ? [row.industry] : []));
  const hasFilters = Boolean(keyword || categoryParam !== "all" || statusParam !== "all" || industryParam);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <PageIntro>고객 정보와 연결된 프로젝트를 확인합니다.</PageIntro>
        <div className="flex gap-2">
          <a href={customerListHref("/customers", filters)} className="inline-flex h-9 items-center gap-2 rounded-[10px] border border-border bg-background px-3.5 text-[13px] font-semibold hover:bg-muted hover:text-foreground">
            <RefreshCw className="size-3.5" /> 새로고침
          </a>
          {canEdit && <CustomerCreateButton industries={industries} />}
        </div>
      </div>

      <Card>
        <CardContent>
          {/* 필터는 한 줄로. 세로로 쌓으면 넓은 화면에서 카드 80% 가 빈다.
              라벨은 칸 위에 — 공간 DB 검색과 같은 결. 셀렉트는 입력칸과 같은 흰 배경·1px 선. */}
          <form id="customer-filters" method="get" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[10rem_12rem_10rem_minmax(0,1fr)_auto] lg:items-end">
            <label className="space-y-1.5 text-[12px]">
              <span className="block text-muted-foreground">분류</span>
              <select id="customer-category" name="category" defaultValue={categoryParam} className="h-9 w-full rounded-[10px] border border-border bg-background px-3 text-[13px] text-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/30">
                <option value="all">전체</option><option value="customer">고객사</option><option value="partner">협력사</option><option value="supplier">공급사</option>
              </select>
            </label>
            <label className="space-y-1.5 text-[12px]">
              <span className="block text-muted-foreground">업종</span>
              <select id="customer-industry" name="industry" defaultValue={industryParam} className="h-9 w-full rounded-[10px] border border-border bg-background px-3 text-[13px] text-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/30">
                <option value="">전체</option>
                {industries.map((industry) => <option key={industry} value={industry}>{industry}</option>)}
              </select>
            </label>
            <label className="space-y-1.5 text-[12px]">
              <span className="block text-muted-foreground">상태</span>
              <select id="customer-status" name="status" defaultValue={statusParam} className="h-9 w-full rounded-[10px] border border-border bg-background px-3 text-[13px] text-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/30">
                <option value="all">전체</option><option value="active">거래중</option><option value="pending">보류</option><option value="closed">종료</option>
              </select>
            </label>
            <label className="space-y-1.5 text-[12px]">
              <span className="block text-muted-foreground">검색 키워드</span>
              <Input id="customer-keyword" name="q" defaultValue={keyword} placeholder="회사명, 고유번호, 담당자, 업종 검색" />
            </label>
            <div className="flex gap-2 sm:col-span-2 lg:col-span-1">
              <a href="/customers" className="inline-flex h-9 items-center rounded-[10px] border border-border bg-background px-3.5 text-[13px] font-semibold hover:bg-muted">초기화</a>
              <Button type="submit">조회</Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm">총 <span className="font-semibold text-primary">{count}</span>건 · {page}/{lastPage} 페이지</p>
        <div className="flex w-full min-w-0 flex-col gap-1.5 sm:w-auto sm:flex-row sm:items-center">
          <a href={customerListHref("/api/customers/export", filters, 1)} className="inline-flex h-9 items-center gap-2 rounded-lg border border-border px-3 text-sm hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"><Download className="size-3.5" aria-hidden="true" /> 엑셀 다운로드</a>
          <select form="customer-filters" name="sort" defaultValue={sort} aria-label="정렬" className={`h-9 ${RESPONSIVE_CONTENT_SELECT_CLASS} rounded-[10px] border border-border bg-background px-3 text-[13px] text-foreground`}><option value="updated">최종수정일순</option><option value="name">회사명순</option></select>
          <select form="customer-filters" name="size" defaultValue={String(size)} aria-label="페이지 크기" className={`h-9 ${RESPONSIVE_CONTENT_SELECT_CLASS} rounded-[10px] border border-border bg-background px-3 text-[13px] text-foreground`}><option value="10">10개씩 보기</option><option value="20">20개씩 보기</option><option value="50">50개씩 보기</option></select>
          <Button form="customer-filters" type="submit" variant="outline">적용</Button>
        </div>
      </div>

      <Card>
        <CardContent className="p-0">
          <div className="space-y-2 p-3 md:hidden">
            {rows.length === 0 ? (
              <EmptyState icon={<Building2 className="size-5" />}>
                {hasFilters ? "검색 결과가 없습니다." : "아직 등록된 고객이 없습니다."}
                {hasFilters && <a href="/customers" className="text-xs text-primary underline underline-offset-2">검색 조건 초기화</a>}
              </EmptyState>
            ) : rows.map((customer) => (
              <article key={customer.id} className="rounded-[12px] border border-border p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1"><h3 className="min-w-0 break-words font-medium">{customer.name}</h3><RecordNumber kind="customer" value={customer.recordNumber?.number} /></div>
                    <p className="mt-1 text-xs text-muted-foreground">담당자 {customer.manager ?? "-"} · {customer.phone ?? "-"}</p>
                  </div>
                  <Badge variant="outline" className="shrink-0" >{customer.status}</Badge>
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-muted-foreground">
                  <div><dt className="inline">업종 </dt><dd className="inline text-foreground">{customer.industry ?? "-"}</dd></div>
                  <div><dt className="inline">분류 </dt><dd className="inline text-foreground">{customer.category ?? "-"}</dd></div>
                  <div><dt className="inline">프로젝트 </dt><dd className="inline text-foreground">{customer.projects.length === 0 ? "-" : `${customer.projects.length}건`}</dd></div>
                  <div className="col-span-2 truncate"><dt className="inline">이메일 </dt><dd className="inline text-foreground">{customer.email ?? "-"}</dd></div>
                </dl>
                <div className="mt-3 flex justify-end gap-2 border-t border-border pt-2"><PartyQuotesDialog target={{ kind: "customer", id: customer.id }} name={customer.name} count={customer._count.quotes} canEdit={canEdit} />{canEdit && <CustomerEditButton customer={customer} industries={industries} />}</div>
              </article>
            ))}
          </div>
          <div className="hidden overflow-x-auto md:block">
            <p className="mb-2 text-xs text-muted-foreground md:hidden">표를 좌우로 밀어 더 많은 열을 볼 수 있습니다.</p>
              <Table className="w-full min-w-[820px] table-auto">
              <TableHeader><TableRow className="bg-muted/40 hover:bg-muted/40"><TableHead className="whitespace-nowrap">회사명</TableHead><TableHead className="whitespace-nowrap">업종</TableHead><TableHead className="whitespace-nowrap">담당자</TableHead><TableHead className="whitespace-nowrap">연락처</TableHead><TableHead className="whitespace-nowrap">이메일</TableHead><TableHead className="whitespace-nowrap">분류</TableHead><TableHead className="whitespace-nowrap">상태</TableHead><TableHead className="whitespace-nowrap text-right">프로젝트</TableHead>{canEdit && <TableHead className="whitespace-nowrap">관리</TableHead>}</TableRow></TableHeader>
              <TableBody>
                {rows.length === 0 ? (
                   <TableRow><TableCell colSpan={canEdit ? 9 : 8} className="text-center"><EmptyState icon={<Building2 className="size-5" />}>{hasFilters ? "검색 결과가 없습니다." : "아직 등록된 고객이 없습니다."}{hasFilters && <a href="/customers" className="mt-1 block text-xs text-primary underline underline-offset-2">검색 조건 초기화</a>}</EmptyState></TableCell></TableRow>
                ) : rows.map((customer) => (
                  <TableRow key={customer.id} className="group transition-colors hover:bg-muted/30"><TableCell className="font-medium"><div className="flex flex-col items-start gap-2"><div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">{customer.name}<RecordNumber kind="customer" value={customer.recordNumber?.number} /></div><PartyQuotesDialog target={{ kind: "customer", id: customer.id }} name={customer.name} count={customer._count.quotes} canEdit={canEdit} /></div></TableCell><TableCell className="text-muted-foreground">{customer.industry ?? "-"}</TableCell><TableCell className="text-muted-foreground">{customer.manager ?? "-"}</TableCell><TableCell className="text-muted-foreground">{customer.phone ?? "-"}</TableCell><TableCell className="text-muted-foreground">{customer.email ?? "-"}</TableCell><TableCell className="text-muted-foreground">{customer.category ?? "-"}</TableCell><TableCell><Badge variant="outline" className={toneBadgeClass(customer.status === "거래중" ? "green" : customer.status === "보류" ? "amber" : "gray")}>{customer.status}</Badge></TableCell><TableCell className="text-right tabular-nums text-muted-foreground">{customer.projects.length === 0 ? "-" : `프로젝트 ${customer.projects.length}건`}</TableCell>{canEdit && <TableCell><CustomerEditButton customer={customer} industries={industries} iconOnly /></TableCell>}</TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
      {lastPage > 1 && <nav aria-label="고객 목록 페이지" className="flex items-center justify-end gap-3 text-sm">
        {page > 1 && <Link className="rounded-md border border-border px-3 py-2 hover:bg-muted" href={customerListHref("/customers", filters, page - 1)}>이전</Link>}
        {page < lastPage && <Link className="rounded-md border border-border px-3 py-2 hover:bg-muted" href={customerListHref("/customers", filters, page + 1)}>다음</Link>}
      </nav>}
    </div>
  );
}
