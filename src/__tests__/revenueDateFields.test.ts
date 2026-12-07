import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { RevenueDateFields } from "@/components/RevenueDateFields";

describe("매출 집계 날짜 입력창", () => {
  it("실제 입금일과 계산서 발행일만 입력받는다", () => {
    const html = renderToStaticMarkup(createElement(RevenueDateFields, { prefix: "test-revenue" }));
    expect(html).toContain('name="paidDate"');
    expect(html).toContain('name="invoiceDate"');
    expect(html).not.toContain('name="expectedPaymentDate"');
    expect(html).not.toContain("입금 예정일");
  });
});
