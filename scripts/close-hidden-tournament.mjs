// CHẠY MỘT LẦN (chủ site yêu cầu 01/01/2027), xong thì gỡ: kết thúc 1 giải ẩn chưa từng đấu.
// Ghi đúng những gì nút "Kết thúc giải" ghi (cloudflare/src/stale-operations.js), kèm nhật ký. Không xoá gì.
// Chỉ đụng giải ẩn, chưa kết thúc, tên bắt đầu "367", chưa có đội và trận nào; khác đúng 1 giải thì không đổi gì.
// Nhật ký GitHub là công khai: chỉ in số lượng.
import { pathToFileURL } from "node:url";
import { ResetError, wranglerQuery } from "./reset-admin-password.mjs";

export class CloseError extends Error {}
const quote = (value) => (value === null || value === undefined ? "NULL" : "'" + String(value).replaceAll("'", "''") + "'");

// query(sql) trả về các dòng kết quả; nhiều câu lệnh trong một lần gọi phải chạy trọn gói hoặc không chạy.
export async function closeHidden({ query, now = new Date() }) {
  const found = query(`SELECT t.id, t.status, t.end_at FROM tournaments t
    WHERE t.public_visible=0 AND t.status NOT IN ('completed','cancelled') AND t.name LIKE '367%'
      AND NOT EXISTS (SELECT 1 FROM divisions d JOIN teams x ON x.division_id=d.id WHERE d.tournament_id=t.id)
      AND NOT EXISTS (SELECT 1 FROM divisions d JOIN matches m ON m.division_id=d.id WHERE d.tournament_id=t.id)`);
  if (found.length !== 1) throw new CloseError(`Tìm thấy ${found.length} giải khớp, cần đúng 1. Chưa đổi gì.`);

  const [t] = found;
  const after = { status: "completed", completed: 0, unplayed: 0 };
  query([
    `INSERT INTO audit_logs(actor_user_id,entity_type,entity_id,action,before_data,after_data,reason) VALUES(NULL,'tournament',${quote(t.id)},'FINISH_TOURNAMENT',${quote(JSON.stringify({ status: t.status, end_at: t.end_at }))},${quote(JSON.stringify(after))},${quote("Kết thúc giải ẩn chưa từng đấu, chủ site yêu cầu")})`,
    `UPDATE tournaments SET status='completed',updated_at=${quote(now.toISOString())} WHERE id=${quote(t.id)} AND status=${quote(t.status)}`,
  ].join(";\n"));

  if (query(`SELECT status FROM tournaments WHERE id=${quote(t.id)}`)[0]?.status !== "completed") throw new CloseError("Chạy xong nhưng kiểm lại chưa khớp.");
  return { finished: 1 };
}

async function main() {
  const args = process.argv.slice(2);
  const target = args.includes("--local") ? ["--local", "--persist-to", args[args.indexOf("--persist-to") + 1]] : ["--remote"];
  const result = await closeHidden({ query: wranglerQuery(target) });
  console.log(`XONG: kết thúc ${result.finished} giải.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error instanceof CloseError || error instanceof ResetError ? error.message : "Lỗi không mong đợi. Kiểm lại trang trước khi chạy tiếp.");
    process.exit(1);
  });
}
