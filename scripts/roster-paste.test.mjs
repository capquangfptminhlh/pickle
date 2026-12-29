import test from "node:test";
import assert from "node:assert/strict";
import "../assets/roster-paste.js";

const { parse, plan } = globalThis.PickleRosterPaste;
const names = (text, size = 2) => parse(text, size).map((row) => row.names);

test("đọc được danh sách chép từ Zalo", () => {
  const zalo = [
    "DANH SÁCH ĐĂNG KÝ:",
    "Danh sách thi đấu 20/10",
    "1. Nam - Hùng",
    "2) Lan / Mai ✅",
    "3.Tuấn+Bình (đã đóng)",
    "4 Sơn và Tú",
    "• Hà, Vy 0912 345 678",
    "",
    "✅✅✅",
  ].join("\n");
  assert.deepEqual(names(zalo), [["Nam", "Hùng"], ["Lan", "Mai"], ["Tuấn", "Bình"], ["Sơn", "Tú"], ["Hà", "Vy"]]);
  assert.deepEqual(parse(zalo, 2).map((row) => row.line), [3, 4, 5, 6, 7]);
});

test("nội dung đơn: mỗi dòng một người", () => {
  assert.deepEqual(names("1. Nguyễn Văn An\n2. Trần Thị Bé - 0987654321", 1), [["Nguyễn Văn An"], ["Trần Thị Bé"]]);
});

test("dùng lại hồ sơ cũ, đánh dấu người mới và dòng chưa được", () => {
  const roster = [
    { id: "p1", full_name: "Đức Anh", active: true, created_at: "2026-01-01" },
    { id: "p2", full_name: "Hùng", active: true, created_at: "2026-01-01" },
    { id: "p3", full_name: "Hùng", active: true, created_at: "2026-02-01" },
    { id: "p4", full_name: "Đã Khoá", active: false, created_at: "2026-01-01" },
    { id: "p5", full_name: "Có Cặp", active: true, created_at: "2026-01-01" },
  ];
  const text = ["đức anh - Hùng", "Mới Một - Mới Hai", "Chỉ Một Người", "Có Cặp - Ai Đó", "Mới Một - Người Khác", "An - An", "a - b - c"].join("\n");
  const rows = plan({ text, size: 2, roster, busyIds: new Set(["p5"]) });
  assert.deepEqual(rows.map((row) => row.ok), [true, true, false, false, false, false, false]);
  assert.deepEqual(rows[0].people.map((p) => [p.id, p.name]), [["p1", "Đức Anh"], ["p2", "Hùng"]]);
  assert.match(rows[0].note, /trùng tên/);
  assert.deepEqual(rows[1].people.map((p) => p.id), [null, null]);
  assert.match(rows[2].note, /Thiếu/);
  assert.match(rows[3].note, /Đã có trong giải/);
  assert.match(rows[4].note, /Mới Một đã có ở dòng trên/);
  assert.match(rows[5].note, /hai lần/);
  assert.match(rows[6].note, /Nhiều hơn/);
});
