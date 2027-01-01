import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { CloseError, closeHidden } from "./close-hidden-tournament.mjs";

const migrations = new URL("../cloudflare/migrations/", import.meta.url);

function fixture() {
  const db = new DatabaseSync(":memory:");
  for (const file of readdirSync(migrations).filter((f) => f.endsWith(".sql")).sort()) db.exec(readFileSync(new URL(file, migrations), "utf8"));
  const add = db.prepare("INSERT INTO tournaments(id,name,slug,status,public_visible) VALUES(?,?,?,?,?)");
  add.run("an", "367 thử", "an", "registration", 0);
  add.run("cong-khai", "367 công khai", "cong-khai", "registration", 1);
  add.run("khac", "Giải khác", "khac", "draft", 0);
  const query = (sql) => {
    if (/^\s*SELECT/.test(sql)) return db.prepare(sql).all();
    db.exec("BEGIN");
    try { db.exec(sql); db.exec("COMMIT"); } catch (error) { db.exec("ROLLBACK"); throw error; }
    return [];
  };
  const statuses = () => Object.fromEntries(db.prepare("SELECT id,status FROM tournaments").all().map((r) => [r.id, r.status]));
  return { db, query, statuses };
}

test("chỉ kết thúc đúng giải ẩn, có ghi nhật ký; chạy lại không đổi gì", async () => {
  const f = fixture();
  assert.deepEqual(await closeHidden({ query: f.query }), { finished: 1 });
  assert.deepEqual(f.statuses(), { an: "completed", "cong-khai": "registration", khac: "draft" });
  assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM audit_logs WHERE action='FINISH_TOURNAMENT'").get().n, 1);
  await assert.rejects(closeHidden({ query: f.query }), CloseError);
});

test("giải đã có đội thì không đụng", async () => {
  const f = fixture();
  f.db.exec("INSERT INTO divisions(id,tournament_id,name) VALUES('d','an','Đôi'); INSERT INTO teams(id,division_id,name) VALUES('t','d','Đội A')");
  await assert.rejects(closeHidden({ query: f.query }), CloseError);
  assert.equal(f.statuses().an, "registration");
});

test("hai giải cùng khớp thì không đổi gì", async () => {
  const f = fixture();
  f.db.exec("INSERT INTO tournaments(id,name,slug,status,public_visible) VALUES('an2','367 nữa','an2','draft',0)");
  await assert.rejects(closeHidden({ query: f.query }), CloseError);
  assert.equal(f.statuses().an, "registration");
});
