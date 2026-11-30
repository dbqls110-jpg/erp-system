import { Pool } from "pg";
import { afterAll, describe, expect, it } from "vitest";

const tables = ["customers", "partners", "projects"];

describe.skipIf(process.env.ERP_CORE_ACCESS_DB_TEST !== "1")("ERP 운영 원본 테이블 접근 제어", () => {
  const pool = new Pool({ host: "127.0.0.1", port: 55439, user: "postgres", database: "erp_record_numbers_v2" });
  afterAll(() => pool.end());

  it("공개 사용자 역할의 테이블과 열 권한은 없고 RLS가 활성화된 상태다", async () => {
    const checks = await pool.query<{ name: string; enabled: boolean; public_access: boolean }>(
      `SELECT c.relname AS name, c.relrowsecurity AS enabled,
          bool_or(
            has_table_privilege(r.rolname, c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
            OR has_any_column_privilege(r.rolname, c.oid, 'SELECT,INSERT,UPDATE,REFERENCES')
          ) AS public_access
        FROM pg_class c
        JOIN pg_namespace n ON n.oid=c.relnamespace
        CROSS JOIN pg_roles r
        WHERE n.nspname='public' AND c.relname=ANY($1) AND r.rolname IN ('anon','authenticated')
        GROUP BY c.relname,c.relrowsecurity ORDER BY c.relname`,
      [tables],
    );
    expect(checks.rows).toEqual(tables.map(name => ({ name, enabled: true, public_access: false })));
  });

  it("ERP 접속 역할은 기존 자료·프로젝트 연결을 계속 조회할 수 있다", async () => {
    const access = await pool.query<{ name: string; owner_acl: boolean; forced: boolean }>(
      `SELECT c.relname AS name,
          has_table_privilege(current_user, c.oid, 'SELECT') AND has_table_privilege(current_user, c.oid, 'INSERT')
          AND c.relowner=(SELECT oid FROM pg_roles WHERE rolname=current_user) AS owner_acl,
          c.relforcerowsecurity AS forced
        FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
        WHERE n.nspname='public' AND c.relname=ANY($1) ORDER BY c.relname`,
      [tables],
    );
    expect(access.rows).toEqual(tables.map(name => ({ name, owner_acl: true, forced: false })));
    const linked = await pool.query<{ preserved: boolean }>(
      `SELECT EXISTS (
        SELECT 1 FROM public.projects p
        JOIN public.project_customers pc ON pc."projectId"=p.id
        JOIN public.customers c ON c.id=pc."customerId"
        JOIN public.project_partners pp ON pp."projectId"=p.id
        JOIN public.partners f ON f.id=pp."partnerId"
        JOIN public.project_record_numbers n ON n.record_id=p.id
        WHERE p.id='elder' AND n.number=1
      ) AS preserved`,
    );
    expect(linked.rows).toEqual([{ preserved: true }]);
  });
});
