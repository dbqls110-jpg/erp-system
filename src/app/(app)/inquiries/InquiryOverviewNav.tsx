import { Globe, Mail } from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

export function InquiryOverviewNav({ mail }: { mail: boolean }) {
  return (
    <nav aria-label="문의 현황 보기" className="flex flex-wrap gap-2 border-b border-border pb-3">
      <Link href="/inquiries?view=unified" prefetch={false} aria-current={!mail ? "page" : undefined}
        className={buttonVariants({ variant: !mail ? "secondary" : "outline", className: "min-h-11" })}>
        <Globe aria-hidden="true" />홈페이지·프로젝트
      </Link>
      <Link href="/inquiries?view=mail" prefetch={false} aria-current={mail ? "page" : undefined}
        className={buttonVariants({ variant: mail ? "secondary" : "outline", className: "min-h-11" })}>
        <Mail aria-hidden="true" />내 메일
      </Link>
    </nav>
  );
}
