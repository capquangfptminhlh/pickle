// CHẠY MỘT LẦN (chủ site yêu cầu 29/12/2026), xong thì gỡ: huỷ 3 trận treo và kết thúc 2 giải tháng 10.
// Ghi đúng những gì nút "Huỷ trận" và "Kết thúc giải" ghi (cloudflare/src/stale-operations.js), kèm nhật ký.
// Không đúng như lúc khảo sát (có trận "đang đá" khác, hoặc trận vừa có điểm) thì không đổi gì.
// Nhật ký GitHub là công khai: chỉ in số lượng.
import { pathToFileURL } from "node:url";
import { isStaleLive } from "../cloudflare/src/stale.js";
import { ResetError, wranglerQuery } from "./reset-admin-password.mjs";

export const TOURNAMENTS = ["tour-pickleup-binh-loi-20261015", "tour-xe-tui-mu-mlp-20261011"];
export const MATCHES = [
  "4b15a017-a370-49c9-a1de-8e333292e70f",
  "b85fe70b-3177-486b-af6a-a501f7f190f3",
  "3bd22ab3-da2b-4605-bdc3-9a3700d39b94",
];
const NOTE = "Giải tháng 10 đã xong, chủ site yêu cầu dọn";

export class CloseError extends Error {}
const quote = (value) => (value === null || value === undefined ? "NULL" : "'" + String(value).replaceAll("'", "''") + "'");
const list = (ids) => ids.map(quote).join(",");

// query(sql) trả về các dòng kết quả; nhiều câu lệnh trong một lần gọi phải chạy trọn gói hoặc không chạy.
export async function closeOctober({ query, now = new Date() }) {
  const found = query(`SELECT id, status, end_at FROM tournaments WHERE id IN (${list(TOURNAMENTS)})`);
  if (found.length !== TOURNAMENTS.length) throw new CloseError("Không thấy đủ 2 giải. Chưa đổi gì.");
  if (found.some((t) => t.status === "cancelled")) throw new CloseError("Có giải đã bị huỷ, cần xem lại. Chưa đổi gì.");

  const live = query(`SELECT m.*, (SELECT MAX(e.created_at) FROM score_events e WHERE e.match_id=m.id) AS last_event_at
    FROM matches m JOIN divisions d ON d.id=m.division_id WHERE m.status='live' AND d.tournament_id IN (${list(TOURNAMENTS)})`);
  if (live.some((m) => !MATCHES.includes(m.id))) throw new CloseError("Có trận đang đá ngoài 3 trận đã khảo sát. Chưa đổi gì.");
  if (live.some((m) => !isStaleLive(m, now.getTime()))) throw new CloseError("Có trận vừa được chấm điểm. Chưa đổi gì.");

  const statements = [];
  for (const match of live) {
    const { last_event_at: lastEventAt, ...before } = match;
    const after = { ...before, status: "cancelled", court_state: "done", version: Number(match.version) + 1 };
    const reason = "Huỷ trận treo: " + NOTE;
    // Nhật ký đi trước: trigger match_metadata_version_guard huỷ cả gói nếu trận vừa đổi phiên bản.
    statements.push(
      `INSERT INTO audit_logs(actor_user_id,entity_type,entity_id,action,before_data,after_data,reason) VALUES(NULL,'match',${quote(match.id)},'CANCEL_MATCH',${quote(JSON.stringify(before))},${quote(JSON.stringify(after))},${quote(reason)})`,
      `UPDATE matches SET status='cancelled',court_state='done',result_note=${quote(reason)},version=version+1 WHERE id=${quote(match.id)} AND version=${Number(match.version)} AND status='live'`,
    );
  }

  const open = found.filter((t) => t.status !== "completed");
  for (const t of open) {
    const counts = query(`SELECT
        SUM(CASE WHEN m.status IN ('scheduled','ready') THEN 1 ELSE 0 END) AS unplayed,
        SUM(CASE WHEN m.status IN ('completed','walkover') THEN 1 ELSE 0 END) AS completed
      FROM matches m JOIN divisions d ON d.id=m.division_id WHERE d.tournament_id=${quote(t.id)}`)[0];
    const after = { status: "completed", completed: Number(counts?.completed || 0), unplayed: Number(counts?.unplayed || 0) };
    statements.push(
      `INSERT INTO audit_logs(actor_user_id,entity_type,entity_id,action,before_data,after_data,reason) VALUES(NULL,'tournament',${quote(t.id)},'FINISH_TOURNAMENT',${quote(JSON.stringify({ status: t.status, end_at: t.end_at }))},${quote(JSON.stringify(after))},${quote("Kết thúc giải: " + NOTE)})`,
      `UPDATE tournaments SET status='completed',updated_at=${quote(now.toISOString())} WHERE id=${quote(t.id)} AND status=${quote(t.status)}`,
    );
  }

  if (statements.length) query(statements.join(";\n"));

  const left = query(`SELECT COUNT(*) AS n FROM matches m JOIN divisions d ON d.id=m.division_id WHERE m.status='live' AND d.tournament_id IN (${list(TOURNAMENTS)})`)[0].n;
  const done = query(`SELECT COUNT(*) AS n FROM tournaments WHERE status='completed' AND id IN (${list(TOURNAMENTS)})`)[0].n;
  if (Number(left) !== 0 || Number(done) !== TOURNAMENTS.length) throw new CloseError("Chạy xong nhưng kiểm lại chưa khớp.");
  return { cancelled: live.length, finished: open.length };
}

async function main() {
  const args = process.argv.slice(2);
  const target = args.includes("--local") ? ["--local", "--persist-to", args[args.indexOf("--persist-to") + 1]] : ["--remote"];
  const result = await closeOctober({ query: wranglerQuery(target) });
  console.log(`XONG: huỷ ${result.cancelled} trận treo, kết thúc ${result.finished} giải.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error instanceof CloseError || error instanceof ResetError ? error.message : "Lỗi không mong đợi. Kiểm lại trang trước khi chạy tiếp.");
    process.exit(1);
  });
}
