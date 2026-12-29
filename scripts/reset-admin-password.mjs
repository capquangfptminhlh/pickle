// Đặt lại mật khẩu quản trị cao nhất. Chạy bởi workflow "Reset admin password"; mật khẩu lấy từ
// secret MAT_KHAU_MOI do chủ site tự nhập. Nhật ký GitHub của repo này là công khai: không in mật khẩu,
// mã băm, email tài khoản khác hay nội dung lỗi có thể chứa câu SQL.
//
// Thử trên cơ sở dữ liệu giả: NEW_ADMIN_PASSWORD=... node scripts/reset-admin-password.mjs --local --persist-to <dir>
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { hashPassword } from "../cloudflare/src/auth.js";

const WORKER_DIR = fileURLToPath(new URL("../cloudflare/", import.meta.url));
const quote = (value) => "'" + String(value).replaceAll("'", "''") + "'";

export class ResetError extends Error {}

export function checkPassword(password) {
  if (!password) throw new ResetError("Chưa có secret MAT_KHAU_MOI. Thêm secret đó rồi chạy lại.");
  if (password !== password.trim()) throw new ResetError("Mật khẩu có dấu cách ở đầu hoặc cuối. Sửa secret MAT_KHAU_MOI rồi chạy lại.");
  if (password.length < 12) throw new ResetError("Mật khẩu phải từ 12 ký tự. Sửa secret MAT_KHAU_MOI rồi chạy lại.");
}

// query(sql) trả về các dòng kết quả.
export async function resetAdminPassword({ query, password, preferredEmail, now = new Date() }) {
  checkPassword(password);
  const admins = query("SELECT id, email FROM app_users WHERE role='super_admin' AND active=1");
  const target = admins.find((a) => a.email === preferredEmail) || (admins.length === 1 ? admins[0] : null);
  if (!target) {
    throw new ResetError(admins.length
      ? `Có nhiều tài khoản quản trị cao nhất và không có ${preferredEmail}. Chưa đổi gì.`
      : "Không có tài khoản quản trị cao nhất nào đang hoạt động. Chưa đổi gì.");
  }
  const hash = await hashPassword(password);
  const where = `id=${quote(target.id)} AND role='super_admin'`;
  // auth_version tăng để mọi phiên đăng nhập cũ của tài khoản này bị thoát.
  query(`UPDATE app_users SET password_hash=${quote(hash)}, auth_version=auth_version+1, updated_at=${quote(now.toISOString())} WHERE ${where}`);
  if (query(`SELECT password_hash FROM app_users WHERE ${where}`)[0]?.password_hash !== hash) {
    throw new ResetError("Không xác nhận được việc đổi mật khẩu.");
  }
  return { loginIsPreferred: target.email === preferredEmail };
}

export function wranglerQuery(target) {
  return (sql) => {
    const run = spawnSync(process.execPath, [WORKER_DIR + "node_modules/wrangler/bin/wrangler.js", "d1", "execute", "DB", ...target, "--json", "--command", sql], { cwd: WORKER_DIR, encoding: "utf8" });
    if (run.status !== 0) {
      const codes = [...new Set((run.stderr + run.stdout).match(/code: \d+/g) || [])];
      throw new ResetError("Lệnh cơ sở dữ liệu lỗi" + (codes.length ? ` (${codes.join(", ")})` : "") + ".");
    }
    return JSON.parse(run.stdout.slice(run.stdout.indexOf("[")))[0].results;
  };
}

async function main() {
  const args = process.argv.slice(2);
  const target = args.includes("--local") ? ["--local", "--persist-to", args[args.indexOf("--persist-to") + 1]] : ["--remote"];
  const preferredEmail = readFileSync(WORKER_DIR + "wrangler.jsonc", "utf8").match(/"BOOTSTRAP_ADMIN_EMAIL":\s*"([^"]+)"/)[1];
  const password = String(process.env.NEW_ADMIN_PASSWORD || "").replace(/[\r\n]+$/, "");
  const result = await resetAdminPassword({ query: wranglerQuery(target), password, preferredEmail });
  console.log("ĐÃ ĐỔI MẬT KHẨU. Đăng nhập tại https://pickleup.vn/login.html");
  console.log(result.loginIsPreferred ? `Tên đăng nhập: ${preferredEmail}` : "Tên đăng nhập: email quản trị cũ của bạn (không phải địa chỉ mặc định).");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error instanceof ResetError ? error.message : "Lỗi không mong đợi. Chưa xác nhận được việc đổi mật khẩu.");
    process.exit(1);
  });
}
