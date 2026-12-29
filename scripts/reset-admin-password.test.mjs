import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { hashPassword, verifyPassword } from "../cloudflare/src/auth.js";
import { ResetError, resetAdminPassword } from "./reset-admin-password.mjs";

const PREFERRED = "admin@pickleup.vn";
const NEW = "mat-khau-thu-moi-456";
const OLD = "mat-khau-thu-cu-123";

async function fixture(admins) {
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE app_users(id TEXT PRIMARY KEY,email TEXT,role TEXT,active INTEGER,password_hash TEXT,auth_version INTEGER,updated_at TEXT)");
  const old = await hashPassword(OLD);
  const add = db.prepare("INSERT INTO app_users VALUES(?,?,?,1,?,0,'2026-01-01')");
  admins.forEach((email, i) => add.run("a" + i, email, "super_admin", old));
  add.run("ref", "ref@pickle.test", "referee", old);
  const query = (sql) => (/^SELECT/.test(sql) ? db.prepare(sql).all() : (db.exec(sql), []));
  const row = (id) => db.prepare("SELECT * FROM app_users WHERE id=?").get(id);
  return { query, row, old };
}

test("đổi đúng tài khoản mặc định, giữ nguyên tài khoản khác, thoát phiên cũ", async () => {
  const f = await fixture(["khac@pickle.test", PREFERRED]);
  const result = await resetAdminPassword({ query: f.query, password: NEW, preferredEmail: PREFERRED });
  assert.equal(result.loginIsPreferred, true);
  assert.equal(await verifyPassword(NEW, f.row("a1").password_hash), true);
  assert.equal(await verifyPassword(OLD, f.row("a1").password_hash), false);
  assert.equal(f.row("a1").auth_version, 1);
  for (const id of ["a0", "ref"]) assert.deepEqual([f.row(id).password_hash, f.row(id).auth_version], [f.old, 0]);
});

test("chỉ có một quản trị cao nhất với email khác thì đổi tài khoản đó", async () => {
  const f = await fixture(["chu@pickle.test"]);
  const result = await resetAdminPassword({ query: f.query, password: NEW, preferredEmail: PREFERRED });
  assert.equal(result.loginIsPreferred, false);
  assert.equal(await verifyPassword(NEW, f.row("a0").password_hash), true);
});

test("nhiều tài khoản mà không biết chọn ai thì không đổi gì", async () => {
  const f = await fixture(["mot@pickle.test", "hai@pickle.test"]);
  await assert.rejects(resetAdminPassword({ query: f.query, password: NEW, preferredEmail: PREFERRED }), ResetError);
  assert.deepEqual([f.row("a0").password_hash, f.row("a1").password_hash], [f.old, f.old]);
});

test("mật khẩu thiếu, ngắn hoặc thừa dấu cách bị từ chối trước khi đọc cơ sở dữ liệu", async () => {
  const query = () => assert.fail("không được đụng cơ sở dữ liệu");
  for (const password of ["", "ngan", "  mat-khau-co-dau-cach ", undefined]) {
    await assert.rejects(resetAdminPassword({ query, password, preferredEmail: PREFERRED }), ResetError);
  }
});

test("chạy không có secret thì dừng, nhật ký không lộ gì", () => {
  const run = spawnSync(process.execPath, [fileURLToPath(new URL("reset-admin-password.mjs", import.meta.url))], { encoding: "utf8", env: { ...process.env, NEW_ADMIN_PASSWORD: "" } });
  assert.equal(run.status, 1);
  assert.match(run.stderr, /MAT_KHAU_MOI/);
  assert.doesNotMatch(run.stdout + run.stderr, /SELECT|UPDATE|pbkdf2/);
});

test("workflow chỉ chạy tay, trên main, có xác nhận và không in secret", () => {
  const yml = readFileSync(new URL("../.github/workflows/reset-admin-password.yml", import.meta.url), "utf8");
  assert.match(yml, /^on:\r?\n\s+workflow_dispatch:/m);
  assert.doesNotMatch(yml, /^\s+(push|pull_request|pull_request_target|schedule|workflow_run):/m);
  assert.match(yml, /github\.ref == 'refs\/heads\/main' && inputs\.confirmation == 'RESET_ADMIN_PASSWORD'/);
  assert.equal(yml.match(/secrets\.MAT_KHAU_MOI/g).length, 1);
  assert.doesNotMatch(yml, /(echo|printf|cat)[^\n]*NEW_ADMIN_PASSWORD/);
});
