import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DashboardTodayTasks } from "@/components/projects/DashboardTodayTasks";
import type { ProjectTask } from "@/lib/projectTaskPolicy";

describe("dashboard today work preview", () => {
  it("renders five of six tasks and a single link to the dedicated Today view", () => {
    const due: (ProjectTask & { projectName: string })[] = Array.from({ length: 6 }, (_, i) => ({
      id: `task-${i}`, content: `대시보드 할 일 ${i}`, projectId: "test-project", projectName: "테스트 행사",
      order: i, isDone: false, completedAt: null, assigneeId: "test-worker", assigneeName: "담당자",
      taskStatus: "todo", nextCheckDate: null, dueDate: "2026-11-23", waitingOn: null, version: 0,
    }));
    const html = renderToStaticMarkup(createElement(DashboardTodayTasks, { tasks: due, backfill: { scopeMissing: 1, unassigned: 2, nextContactMissing: 1 }, today: "2026-11-23" }));
    expect(html).toContain("오늘 처리 6건");
    expect(html).toContain("보완 필요 4건");
    expect(html).toContain("업무 범위 미등록 1건");
    expect(html).toContain("담당자 미지정 2건");
    expect(html).toContain("견적 다음 연락일 미정 1건");
    expect(html).toContain("전체 6건 보기");
    expect(html.match(/href="\/projects\?view=today"/g)).toHaveLength(1);
    expect(html).toContain("대시보드 할 일 4");
    expect(html).not.toContain("대시보드 할 일 5");
  });
  it("does not represent a backfill-only day as urgent work", () => {
    const html = renderToStaticMarkup(createElement(DashboardTodayTasks, { tasks: [], backfill: { scopeMissing: 9, unassigned: 0, nextContactMissing: 0 }, today: "2026-11-23" }));
    expect(html).toContain("오늘 처리 0건");
    expect(html).toContain("보완 필요 9건");
    expect(html).toContain("업무 범위 미등록 9건");
    expect(html).not.toContain("담당자 미지정");
    expect(html).not.toContain("다음 연락일 미정");
    expect(html).toContain("오늘 할 일 보기");
    expect(html).not.toContain("<li>");
  });
});
