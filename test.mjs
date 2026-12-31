import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
import app, { hash, day, settle } from "./worker.js";
test("IST cutover", () => {
  const t = Date.parse("2026-12-31T18:30:00Z");
  assert.equal(day(t, "00:00") - day(t - 1, "00:00"), 1);
  assert.equal(day(t, "01:00"), day(t - 1, "00:00"));
});
test("roles, updates, rollover and resets", async () => {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync("schema.sql", "utf8"));
  const DB = {
    prepare: (sql) => ({
      bind: (...v) => {
        const stmt = db.prepare(sql);
        return {
          first: () => stmt.get(...v),
          all: () => ({ results: stmt.all(...v) }),
          run: () => ({ meta: stmt.run(...v) }),
        };
      },
    }),
    batch: (ss) => ss.map((s) => s.run()),
  };
  const origin = "https://test.invalid";
  db.prepare(
    "INSERT INTO settings(id,admin,teacher,cycle) VALUES(1,?,?,0)",
  ).run(await hash("administrator"), await hash("teacher"));
  let cookie = "",
    body = { today: day(Date.now(), "00:00"), settingsRev: 0 };
  async function req(action, v = {}, status = 200) {
    const res = await app.fetch(
      new Request(origin + "/api", {
        method: "POST",
        headers: { cookie, origin, "content-type": "application/json" },
        body: JSON.stringify({ ...body, action, ...v }),
      }),
      { DB },
    );
    if (res.headers.has("set-cookie"))
      cookie = res.headers.get("set-cookie").split(";")[0];
    const data = await res.json();
    assert.equal(res.status, status, JSON.stringify(data));
    return data;
  }
  await req("read", {}, 401);
  await req("login", { password: "teacher" });
  await req("reset", { mode: "complete", word: "RESET" }, 403);
  const teacher = cookie;
  await req("login", { password: "administrator" });
  const admin = cookie;
  for (const [method, source, type] of [
    ["POST", "https://other.invalid", "application/json"],
    ["POST", origin, "text/plain"],
    ["GET", origin, "application/json"],
  ]) {
    const rejected = await app.fetch(
      new Request(origin + "/api", {
        method,
        headers: { cookie, origin: source, "content-type": type },
      }),
      { DB },
    );
    assert.equal(rejected.status, 403);
  }
  const initial = (await req("read")).settings;
  body.settingsRev = initial.rev;
  const options = { ...initial, title: "Example register" };
  await req("settings", { values: { ...options, theme: "forest" } });
  const saved = (await req("read")).settings;
  assert(!("theme" in saved));
  assert(!("theme" in (await req("brand"))));
  body.settingsRev = saved.rev;
  await req("scheduleAdd", { teacher: "A", task: "Review" });
  const item = (await req("read")).schedule[0];
  cookie = teacher;
  assert.equal((await req("read")).schedule[0].task, "Review");
  for (const action of [
    "scheduleAdd",
    "scheduleEdit",
    "scheduleDelete",
    "class",
    "delete",
    "add",
    "rename",
    "remove",
    "settings",
    "password",
    "reset",
    "revoke",
    "snooze",
  ])
    await req(action, { ...item, admin: true, role: "admin" }, 403);
  cookie = "";
  await req("scheduleAdd", item, 401);
  cookie = admin;
  await req("scheduleEdit", { ...item, task: "Correct" });
  await req("scheduleDelete", item, 409);
  await req("scheduleDelete", { ...item, rev: 1 });
  await req("scheduleAdd", { teacher: " ", task: "Review" }, 400);
  await req("scheduleAdd", { teacher: "T", task: "x".repeat(601) }, 400);
  await req("scheduleAdd", { teacher: "T", task: "Review" });
  await req("class", {
    values: { name: "1", first: "T", start: "06:00", end: "07:00" },
  });
  async function get() {
    const data = await req("read"),
      r = data.classes[0];
    assert(!data.settings.admin);
    Object.assign(body, {
      id: r?.id,
      rev: r?.rev,
      settingsRev: data.settings.rev,
    });
    return r;
  }
  await get();
  await req("add", { names: Array(21).fill("a") }, 400);
  await req("add", { names: ["శ్రీ", "राम", "Alice"] });
  const r = await get(),
    ids = [r.roster[0].id];
  cookie = teacher;
  await req("submit", { ids: [] });
  await req("submit", { ids }, 409);
  await get();
  await req("submit", { ids });
  assert.equal((await get()).roster[0].count, 0);
  await settle(DB, body.today + 1);
  await settle(DB, body.today + 1);
  const after = await get();
  assert.equal(after.days, 1);
  assert.deepEqual(
    after.roster.map((x) => x.count),
    [1, 0, 0],
  );
  cookie = admin;
  await req("reset", { mode: "soft" });
  assert.deepEqual(
    (await get()).roster.map((x) => x.count),
    [0, 0, 0],
  );
  await req("reset", { mode: "hard" });
  assert.equal((await get()).roster.length, 0);
  assert.equal((await req("read")).schedule.length, 1);
  await req("reset", { mode: "complete" }, 400);
  await req("reset", { mode: "complete", word: "RESET" });
  assert.equal(await get(), undefined);
  assert.deepEqual((await req("read")).schedule, []);
  await req("password", { role: "teacher", password: "abc" }, 400);
  await req("password", { role: "teacher", password: "abcd" });
  cookie = admin;
  await req("read", {}, 401);
  await req("login", { password: "abcd" });
  assert.equal((await req("read")).admin, false);
  await req("login", { password: "administrator" });
  await get();
  await req("password", { role: "admin", password: "abcd" }, 400);
  await req("password", { role: "admin", password: "1234" });
  await req("login", { password: "1234" });
  assert.equal((await req("read")).admin, true);
  await get();
  await req("revoke");
  await req("read", {}, 401);
});
