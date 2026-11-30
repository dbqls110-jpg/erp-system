import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, describe, expect, it } from "vitest";

const enabled = process.env.ERP_RECORD_NUMBER_DB_TEST === "1";
const tables = [
  ["customers", "customer_record_numbers"],
  ["partners", "partner_record_numbers"],
  ["projects", "project_record_numbers"],
] as const;

describe.skipIf(!enabled)("ERP 고유번호 PostgreSQL 격리 검증", () => {
  const pool = new Pool({ host: "127.0.0.1", port: 55439, user: "postgres", database: "erp_record_numbers_v2", max: 12 });
  afterAll(() => pool.end());

  it("세 번호표는 RLS가 켜져 있고 공개 역할에 테이블·발급 시퀀스 권한이 없다", async () => {
    const result = await pool.query<{ relname: string; rls: boolean; can_read: boolean; can_allocate: boolean }>(
      `SELECT c.relname, c.relrowsecurity AS rls,
          bool_or(has_table_privilege(r.rolname, c.oid, 'SELECT')) AS can_read,
          bool_or(has_sequence_privilege(r.rolname, pg_get_serial_sequence(format('public.%I', c.relname), 'number'), 'USAGE')) AS can_allocate
       FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       CROSS JOIN pg_roles r
       WHERE n.nspname = 'public' AND c.relname = ANY($1) AND r.rolname IN ('anon', 'authenticated', 'service_role')
       GROUP BY c.relname, c.relrowsecurity ORDER BY c.relname`,
      [tables.map(([, numbers]) => numbers)],
    );
    expect(result.rows).toEqual(tables.map(([, relname]) => ({ relname, rls: true, can_read: false, can_allocate: false })));
    const allocator = await pool.query<{ execute: boolean }>(
      "SELECT has_function_privilege(rolname,'public.allocate_erp_record_number()','EXECUTE') AS execute FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role')",
    );
    expect(allocator.rows).toEqual([{ execute: false }, { execute: false }, { execute: false }]);
  });

  it("기존 세 유형을 등록순으로 채우되 수정일과 기존 연결은 유지한다", async () => {
    for (const [source, numbers] of tables) {
      const seeded = await pool.query<{ id: string; number: number; unchanged: boolean }>(
        `SELECT s.id, n.number, (s."updatedAt" = TIMESTAMP '2025-06-01 11:22:33') AS unchanged
         FROM public."${source}" s JOIN public."${numbers}" n ON n.record_id=s.id
         WHERE s.id IN ('elder','a-tie','z-tie') ORDER BY n.number`,
      );
      expect(seeded.rows).toEqual([
        { id: "elder", number: 1, unchanged: true },
        { id: "a-tie", number: 2, unchanged: true },
        { id: "z-tie", number: 3, unchanged: true },
      ]);
    }
    const links = await pool.query<{ customer: boolean; partner: boolean }>(
      `SELECT EXISTS(SELECT 1 FROM public.project_customers WHERE "projectId"='elder' AND "customerId"='elder') AS customer,
        EXISTS(SELECT 1 FROM public.project_partners WHERE "projectId"='elder' AND "partnerId"='elder') AS partner`,
    );
    expect(links.rows).toEqual([{ customer: true, partner: true }]);
  });

  it("세 유형 모두 동시 등록 시 중복 없이 발급하고 삭제 번호를 재사용하지 않는다", async () => {
    for (const [source, numbers] of tables) {
      const ids = Array.from({ length: 12 }, () => `record-number-qa-${randomUUID()}`);
      const successor = `record-number-qa-${randomUUID()}`;
      const insert = (id: string) => pool.query(
        `INSERT INTO public."${source}" (id,name,"updatedAt") VALUES ($1,'Fixture',now())`,
        [id],
      );
      try {
        await Promise.all(ids.map(insert));
        const initial = await pool.query<{ number: number }>(
          `SELECT number FROM public."${numbers}" WHERE "record_id" = ANY($1)`,
          [ids],
        );
        expect(new Set(initial.rows.map(row => row.number)).size).toBe(ids.length);
        await pool.query(`DELETE FROM public."${source}" WHERE id=$1`, [ids[0]]);
        await insert(successor);
        const latest = await pool.query<{ number: number }>(
          `SELECT number FROM public."${numbers}" WHERE "record_id" = $1`,
          [successor],
        );
        expect(latest.rows[0].number).toBeGreaterThan(Math.max(...initial.rows.map(row => row.number)));
      } finally {
        await pool.query(`DELETE FROM public."${source}" WHERE id = ANY($1)`, [[...ids, successor]]);
      }
    }
  });
});
