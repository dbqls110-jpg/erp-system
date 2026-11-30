import { describe, expect, it } from "vitest";
import { formatRecordNumber, parseRecordNumber } from "@/lib/recordNumber";

describe("ERP 고유번호", () => {
  it("유형별 접두사를 붙이고 네 자리 아래만 채운다", () => {
    expect(formatRecordNumber("customer", 1)).toBe("C-0001");
    expect(formatRecordNumber("partner", 42)).toBe("PT-0042");
    expect(formatRecordNumber("project", 10000)).toBe("PJ-10000");
  });

  it("같은 유형의 전체 번호를 대소문자와 양끝 공백에 관계없이 찾는다", () => {
    expect(parseRecordNumber("partner", " pt-0042 ")).toBe(42);
    expect(parseRecordNumber("project", "PJ-10000")).toBe(10000);
    expect(parseRecordNumber("customer", "C-2147483647")).toBe(2147483647);
  });

  it("다른 유형·일반 키워드·유효하지 않은 숫자는 번호로 취급하지 않는다", () => {
    for (const value of ["", "PT-0001", "거래처 C-0001", "C-1", "C-0000", "C-1e05", "C-2147483648"]) {
      expect(parseRecordNumber("customer", value)).toBeNull();
    }
  });
});
