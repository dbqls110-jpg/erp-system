import Link from "next/link";
import Form from "next/form";
import { COMPANY_NAMES } from "@/lib/companyFinance";
import { companyFinanceHref, type CompanyFinanceFilters } from "@/lib/companyFinanceFilters";
import { PURCHASE_BASES, PURCHASE_CATEGORIES, buildPurchaseReport, parsePurchaseFilters, type PurchaseRecord } from "@/lib/purchaseAnalysis";
import { loadPurchaseRecords, loadSettlementReview, purchaseViewer } from "@/lib/purchaseAnalysisData";
import { currentKoreanDateKey } from "@/lib/dateFormat";
import { redirect } from "next/navigation";
import { PurchaseMetadataEditor } from "@/components/finance/PurchaseMetadataEditor";

const control = "h-10 w-full rounded-lg border border-input bg-background px-2 text-sm focus-visible:outline-2 focus-visible:outline-ring";
const won = (value: number) => `${value.toLocaleString("ko-KR")}원`;
const summaryClass = "cursor-pointer rounded-lg px-4 py-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring";

export async function PurchaseAnalysisPanel({ filters, category, basis }: { filters: CompanyFinanceFilters; category: unknown; basis: unknown }) {
  const viewer = await purchaseViewer();
  if (!viewer) redirect("/dashboard");
  const purchase = parsePurchaseFilters({ category, basis });
  const today = currentKoreanDateKey();
  const [{ records, canEdit, canEditProjects }, settlement] = await Promise.all([
    loadPurchaseRecords(viewer, filters, purchase.basis), loadSettlementReview(viewer, filters, today),
  ]);
  const report = buildPurchaseReport(records, { ...filters, ...purchase });
  const categoryLabel = purchase.category === "all" ? "전체 매입" : purchase.category === "unclassified" ? "미분류 매입" : PURCHASE_CATEGORIES[purchase.category];
  const editor = (record: PurchaseRecord) => canEdit && (record.source === "entry" || canEditProjects && record.project) &&
    <PurchaseMetadataEditor key={`${record.id}:${record.category ?? ""}:${record.usedOn ?? ""}`} id={record.id} source={record.source} category={record.category} usedOn={record.usedOn} today={today} />;

  function recordContext(record: PurchaseRecord) {
    return <div className="mt-1 space-y-1 text-xs text-muted-foreground">
      <p>{record.company ?? "회사 미배정"} · {record.category ? PURCHASE_CATEGORIES[record.category] : "미분류"}</p>
      <p>사용일 {record.usedOn ?? "미정"}{record.project?.eventDate && ` · 행사일 ${record.project.eventDate} (참고)`}</p>
      {record.project && <Link href={`/projects/${record.project.id}`} className="inline-block break-words text-sm text-primary underline underline-offset-2">{record.project.name} →</Link>}
      {!!record.memo && <p className="break-words">{record.memo}</p>}
    </div>;
  }

  return <div className="space-y-4">
    <header className="flex flex-wrap items-baseline justify-between gap-2">
      <div><h2 className="text-xl font-semibold">매입 분석</h2><p className="mt-1 text-sm text-muted-foreground">분류별 합계에서 사용일과 연결 프로젝트를 확인합니다.</p></div>
      <Link className="text-sm font-medium text-primary underline underline-offset-2" href={companyFinanceHref(filters)}>회사 장부로 돌아가기</Link>
    </header>
    <Form action="/company-finance" scroll={false} prefetch={false} className="grid gap-3 rounded-xl border border-border p-4 sm:grid-cols-3 xl:grid-cols-7" aria-label="매입 분석 필터">
      <input type="hidden" name="view" value="purchases" />
      <label className="grid gap-1 text-xs">연도<input className={control} name="year" type="number" min={2000} max={2100} defaultValue={filters.year} required /></label>
      <label className="grid gap-1 text-xs">월<select className={control} name="month" defaultValue={filters.month ?? ""}><option value="">전체 월</option>{Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{i + 1}월</option>)}</select></label>
      <label className="grid gap-1 text-xs">회사<select className={control} name="company" defaultValue={filters.company}><option value="all">전체 회사</option>{COMPANY_NAMES.map(name => <option key={name}>{name}</option>)}<option value="unassigned">미배정</option></select></label>
      <label className="grid gap-1 text-xs">매입 분류<select className={control} name="category" defaultValue={purchase.category}><option value="all">전체 매입</option>{Object.entries(PURCHASE_CATEGORIES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}<option value="unclassified">미분류</option></select></label>
      <label className="grid gap-1 text-xs">날짜 기준<select className={control} name="basis" defaultValue={purchase.basis}>{Object.entries(PURCHASE_BASES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label className="grid gap-1 text-xs">검색<input className={control} name="q" type="search" maxLength={80} defaultValue={filters.q ?? ""} placeholder="항목·프로젝트" /></label>
      <button type="submit" className="h-10 self-end rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground hover:opacity-90 focus-visible:outline-2 focus-visible:outline-ring">조회</button>
    </Form>
    <section aria-label="매입 분석 합계" className="rounded-xl border border-border bg-card px-4 py-3">
      <p className="text-sm text-muted-foreground">{filters.year}년 {filters.month ? `${filters.month}월` : "전체 월"} · {categoryLabel} · {PURCHASE_BASES[purchase.basis]}</p>
      <p className="mt-1 text-xl font-semibold tabular-nums">{won(report.total)} <span className="text-sm font-normal text-muted-foreground">{report.items.length}건</span></p>
      <p className="mt-1 text-xs text-muted-foreground">{purchase.basis === "paid" ? "프로젝트 지급 기록을 지급 건별로 합산합니다. 별도 지급 기록이 없는 회사 직접 등록분은 포함하지 않습니다." : purchase.basis === "used" ? "확인해서 입력한 실제 사용일만 집계합니다. 날짜 미정은 아래에 따로 표시합니다." : "회사 직접 분은 발생일, 프로젝트 매입은 등록일 기준입니다. 미지급이어도 기존 장부의 매입 금액에는 포함됩니다."}</p>
      {purchase.category !== "all" && purchase.category !== "unclassified" && <p className="mt-1 text-xs text-muted-foreground">확정 분류만 합산합니다. 분류하지 않은 비용은 미분류로 남습니다.</p>}
    </section>
    <section aria-label="선택 기간의 매입 목록" className="rounded-xl border border-border">
      {report.items.length ? <ul className="divide-y divide-border">{report.items.map(({ record, key, date, amount }) =>
        <li key={key} className="grid gap-2 px-4 py-3 sm:grid-cols-[9rem_minmax(0,1fr)_auto]">
          <div className="text-sm font-medium tabular-nums">{date}</div>
          <div className="min-w-0"><p className="break-words text-sm font-medium">{record.label || "매입 항목"}</p>{recordContext(record)}</div>
          <div className="space-y-2 sm:text-right"><p className="text-sm font-semibold tabular-nums">{won(amount)}</p>{editor(record)}</div>
        </li>)}</ul> : <p className="px-4 py-5 text-sm text-muted-foreground">조건에 맞는 확정 내역이 없습니다. 분류를 확인하거나 날짜 기준을 바꿔 보세요.</p>}
    </section>
    {report.candidates.length > 0 && <details className="rounded-xl border border-border">
      <summary className={summaryClass}>미분류 후보 {report.candidates.length}건 · 합계에 미포함</summary>
      <p className="border-t border-border px-4 py-2 text-xs text-muted-foreground">같은 기간에 장부 등록된 내역의 제목·메모 기준입니다. 확인 후 직접 분류하세요.</p>
      <ul className="divide-y divide-border">{report.candidates.map(record => <li key={`${record.source}:${record.id}`} className="flex flex-wrap justify-between gap-3 px-4 py-3">
        <div><p className="text-sm font-medium">{record.label} · {won(record.amount)}</p>{recordContext(record)}</div>{editor(record)}
      </li>)}</ul>
    </details>}
    {report.undated.length > 0 && <details className="rounded-xl border border-border">
      <summary className={summaryClass}>날짜 미정 {report.undated.length}건 · {won(report.undatedAmount)} · 기간 합계 제외</summary>
      <ul className="divide-y divide-border">{report.undated.map(({ record, amount, key }) => <li key={key} className="flex flex-wrap justify-between gap-3 px-4 py-3">
        <div><p className="text-sm font-medium">{record.label} · {won(amount)}</p>{recordContext(record)}</div>{editor(record)}
      </li>)}</ul>
    </details>}
    <details className="rounded-xl border border-border">
      <summary className={summaryClass}>정산 확인 · 입금 예정일 경과 / 행사 후 미지급</summary>
      <div className="space-y-4 border-t border-border p-4 text-sm">
        <p className="text-xs text-muted-foreground">선택한 회사의 날짜가 확인된 항목만 보여줍니다. 과거 미정산 내역도 놓치지 않도록 조회 월은 적용하지 않습니다.</p>
        <section><h3 className="font-semibold">입금 예정일 경과</h3>{settlement.revenue.length ? <ul className="mt-2 space-y-2">{settlement.revenue.map(row => <li key={row.id}>{row.project ? <Link className="text-primary underline underline-offset-2" href={`/projects/${row.project.id}`}>{row.project.name}</Link> : row.title} · {row.expectedPaymentDate} · {won(row.amount)}</li>)}</ul> : <p className="mt-1 text-muted-foreground">해당 내역 없음</p>}</section>
        <section><h3 className="font-semibold">행사일이 지난 미지급 항목 <span className="text-xs font-normal text-muted-foreground">최대 12건</span></h3>{settlement.cost.length ? <ul className="mt-2 space-y-2">{settlement.cost.map(row => <li key={row.id}><Link className="text-primary underline underline-offset-2" href={`/projects/${row.project.id}`}>{row.project.name}</Link> · {row.title || "매입"} · {row.project.eventDate} · 잔액 {won(row.amount)}</li>)}</ul> : <p className="mt-1 text-muted-foreground">해당 내역 없음</p>}</section>
      </div>
    </details>
  </div>;
}
