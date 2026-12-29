import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { CloseError, MATCHES, TOURNAMENTS, closeOctober } from "./close-october-tournaments.mjs";

const migrations = new URL("../cloudflare/migrations/", import.meta.url);
const NOW = new Date("2026-12-29T10:00:00Z");

function fixture() {
  const db = new DatabaseSync(":memory:");
  for (const file of readdirSync(migrations).filter((f) => f.endsWith(".sql")).sort()) db.exec(readFileSync(new URL(file, migrations), "utf8"));
  TOURNAMENTS.forEach((id, i) => {
    db.prepare("INSERT INTO tournaments(id,name,slug,status) VALUES(?,?,?,'live')").run(id, "Giải " + i, id);
    db.prepare("INSERT INTO divisions(id,tournament_id,name) VALUES(?,?,'Đôi')").run("d" + i, id);
  });
  const add = db.prepare("INSERT INTO matches(id,division_id,status,version,started_at,created_at) VALUES(?,?,?,?,?,'2026-10-01 08:00:00')");
  MATCHES.forEach((id, i) => add.run(id, i === 0 ? "d1" : "d0", "live", i + 2, "2026-10-11 08:00:00"));
  add.run("chua-da", "d0", "scheduled", 1, null);
  add.run("da-xong", "d1", "completed", 5, "2026-10-11 09:00:00");
  // Như D1: một lần gọi nhiều câu lệnh chạy trọn gói.
  const query = (sql) => {
    if (/^\s*SELECT/.test(sql)) return db.prepare(sql).all();
    db.exec("BEGIN");
    try { db.exec(sql); db.exec("COMMIT"); } catch (error) { db.exec("ROLLBACK"); throw error; }
    return [];
  };
  const snapshot = () => JSON.stringify([
    db.prepare("SELECT id,status,version,court_state FROM matches ORDER BY id").all(),
    db.prepare("SELECT id,status FROM tournaments ORDER BY id").all(),
    db.prepare("SELECT COUNT(*) AS n FROM audit_logs").get(),
  ]);
  return { db, query, snapshot };
}

test("huỷ đúng 3 trận treo, kết thúc 2 giải, ghi nhật ký, giữ nguyên trận khác", async () => {
  const f = fixture();
  assert.deepEqual(await closeOctober({ query: f.query, now: NOW }), { cancelled: 3, finished: 2 });
  const status = (id) => f.db.prepare("SELECT status FROM matches WHERE id=?").get(id).status;
  for (const id of MATCHES) assert.equal(status(id), "cancelled");
  assert.equal(status("chua-da"), "scheduled");
  assert.equal(status("da-xong"), "completed");
  assert.deepEqual(f.db.prepare("SELECT DISTINCT status FROM tournaments").all().map((r) => r.status), ["completed"]);
  assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM audit_logs WHERE action IN ('CANCEL_MATCH','FINISH_TOURNAMENT')").get().n, 5);
  // Chạy lại không đổi thêm gì.
  const before = f.snapshot();
  assert.deepEqual(await closeOctober({ query: f.query, now: NOW }), { cancelled: 0, finished: 0 });
  assert.equal(f.snapshot(), before);
});

test("có trận đang đá ngoài danh sách thì không đổi gì", async () => {
  const f = fixture();
  f.db.prepare("UPDATE matches SET status='live' WHERE id='chua-da'").run();
  const before = f.snapshot();
  await assert.rejects(closeOctober({ query: f.query, now: NOW }), CloseError);
  assert.equal(f.snapshot(), before);
});

test("trận vừa được chấm điểm thì không đổi gì", async () => {
  const f = fixture();
  f.db.prepare("UPDATE matches SET started_at='2026-12-29 09:30:00' WHERE id=?").run(MATCHES[1]);
  const before = f.snapshot();
  await assert.rejects(closeOctober({ query: f.query, now: NOW }), CloseError);
  assert.equal(f.snapshot(), before);
});

test("trận đổi phiên bản giữa lúc đọc và ghi thì cả gói bị huỷ", async () => {
  const f = fixture();
  const before = () => f.snapshot();
  let changed = "";
  const query = (sql) => {
    if (sql.startsWith("INSERT")) {
      f.db.prepare("UPDATE matches SET version=version+1 WHERE id=?").run(MATCHES[2]);
      changed = before();
    }
    return f.query(sql);
  };
  await assert.rejects(closeOctober({ query, now: NOW }), /VERSION_CONFLICT/);
  assert.equal(f.snapshot(), changed);
});
