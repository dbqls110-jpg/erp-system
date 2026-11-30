import { describe, expect, it } from "vitest";
import { readProjectDisplay, writeProjectDisplay } from "@/lib/projectDisplayPreferences";

function createStorage() {
  const items = new Map<string, string>();
  return { getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => { items.set(key, value); } };
}

describe("프로젝트 목록 표시 설정", () => {
  it("다시 읽을 때 검색과 정렬을 복원하되 다른 계정의 값은 읽지 않는다", () => {
    const tab = createStorage();
    writeProjectDisplay(tab, "staff-a", { query: "고객 행사 PJ-0002", sort: "deadline" });
    expect(readProjectDisplay(tab, "staff-a")).toEqual({ query: "고객 행사 PJ-0002", sort: "deadline" });
    expect(readProjectDisplay(tab, "staff-b")).toEqual({ query: "", sort: "recent" });
    expect(readProjectDisplay(createStorage(), "staff-a")).toEqual({ query: "", sort: "recent" });
  });

  it("깨지거나 지원하지 않는 세션 저장값은 기본값으로 처리한다", () => {
    expect(readProjectDisplay({ getItem: () => "not-json" }, "staff")).toEqual({ query: "", sort: "recent" });
    expect(readProjectDisplay({ getItem: () => '{"query":3,"sort":"wrong"}' }, "staff")).toEqual({ query: "", sort: "recent" });
  });
});
