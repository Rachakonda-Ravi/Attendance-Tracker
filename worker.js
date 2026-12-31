const minute = 60000,
  dayMs = 86400000;
const enc = new TextEncoder();
const id = () => crypto.randomUUID();
const check = (ok, msg = "Invalid request", status = 400) => {
  if (!ok) throw Response.json({ error: msg }, { status });
};
const clean = (x, n = 100) => {
  check(
    typeof x === "string" && x.trim() && x.length <= n,
    "Enter a valid name",
  );
  return x.trim();
};
const time = (x) => {
  check(/^([01]\d|2[0-3]):[0-5]\d$/.test(x), "Check the time");
  return x;
};
export function day(now, cutoff) {
  const [h, m] = cutoff.split(":").map(Number);
  return Math.floor((now + (330 - h * 60 - m) * minute) / dayMs);
}
export async function hash(password, salt = id()) {
  check(typeof password === "string" && password.length <= 256);
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: enc.encode(salt),
      iterations: 100000,
      hash: "SHA-256",
    },
    key,
    256,
  );
  return salt + ":" + btoa(String.fromCharCode(...new Uint8Array(bits)));
}
function query(db) {
  return (sql, ...args) => db.prepare(sql).bind(...args);
}
// One atomic update consumes the pending marker and clears every checkbox.
export async function settle(db, today) {
  await query(db)(
    `UPDATE classes SET days=days+1,rev=rev+1,pending=NULL,
 roster=(SELECT json_group_array(json_set(value,'$.count',
 json_extract(value,'$.count')+json_extract(value,'$.on'),'$.on',0)) FROM json_each(classes.roster))
 WHERE pending IS NOT NULL AND pending < ?`,
    today,
  ).run();
}
const stale =
  "This register changed on another device or the day changed. Refresh before saving.";
const conflict = (ok) => check(ok, stale, 409);
async function api(req, env) {
  const db = env.DB,
    q = query(db),
    now = Date.now();
  check(
    req.method === "POST" &&
      req.headers.get("Origin") === new URL(req.url).origin &&
      req.headers.get("content-type") === "application/json",
    "Invalid origin",
    403,
  );
  const b = await req.json(),
    a = b.action;
  const s = await q("SELECT * FROM settings").first();
  if (a === "brand")
    return Response.json({
      title: s?.title || env.TITLE,
      symbol: env.SYMBOL,
    });
  check(s, "Owner setup required", 503);
  const today = day(now, s.cutoff);
  const cookie =
    (req.headers.get("Cookie") || "").match(
      /(?:^|; )__Host-register=([a-f0-9-]+)/,
    )?.[1] || "";
  const reply = (token = "", age = 0) =>
    Response.json(
      { ok: true },
      {
        headers: {
          "Set-Cookie":
            "__Host-register=" +
            token +
            "; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=" +
            age,
        },
      },
    );
  if (a === "logout") {
    await q("DELETE FROM sessions WHERE token=?", cookie).run();
    return reply();
  }
  if (a === "login") {
    const ip = req.headers.get("CF-Connecting-IP") || "local";
    const attempt = await q(
      `INSERT INTO attempts VALUES(?,1,?) ON CONFLICT(ip) DO UPDATE SET
 n=CASE WHEN expires<=? THEN 1 ELSE n+1 END,expires=CASE WHEN expires<=? THEN excluded.expires ELSE expires END RETURNING n`,
      ip,
      now + 5 * minute,
      now,
      now,
    ).first();
    check(
      attempt.n <= 12,
      "Too many attempts. Try again in five minutes.",
      429,
    );
    const [admin, teacher] = await Promise.all(
      [s.admin, s.teacher].map((x) => hash(b.password, x.split(":")[0])),
    );
    const role =
      admin === s.admin ? "admin" : teacher === s.teacher ? "teacher" : null;
    check(role, "Incorrect password", 401);
    const token = id();
    await db.batch([
      q("DELETE FROM attempts WHERE ip=?", ip),
      q(
        "INSERT INTO sessions VALUES(?,?,?,?)",
        token,
        role,
        now + s.timeout * minute,
        s.epoch,
      ),
    ]);
    return reply(token, s.timeout * 60);
  }
  const session = await q(
    "SELECT role FROM sessions WHERE token=? AND expires>? AND epoch=?",
    cookie,
    now,
    s.epoch,
  ).first();
  check(session, "Please sign in again.", 401);
  const admin = session.role === "admin";
  await settle(db, today);
  if (a === "read") {
    const { admin: _, teacher: __, theme: unused, epoch, ...settings } = s;
    const classes = (
      await q(
        "SELECT * FROM classes ORDER BY start,end,name COLLATE NOCASE",
      ).all()
    ).results;
    for (const c of classes) c.roster = JSON.parse(c.roster);
    return Response.json({
      admin,
      today,
      settings,
      classes,
      schedule: (
        await q("SELECT id,teacher,task,rev FROM schedule ORDER BY rowid").all()
      ).results,
      title: s.title || env.TITLE,
      symbol: env.SYMBOL || "✦",
    });
  }
  check(admin || a === "submit", "Administrator access required", 403);
  conflict(b.today === today && b.settingsRev === s.rev);
  const guard = "(SELECT rev FROM settings)=?";
  async function save(stmt) {
    conflict((await stmt.run()).meta.changes === 1);
    return Response.json({ ok: true });
  }
  if (a === "scheduleAdd" || a === "scheduleEdit") {
    const teacher = clean(b.teacher),
      task = clean(b.task, 600);
    if (a === "scheduleAdd")
      return save(
        q(
          "INSERT INTO schedule(id,teacher,task) SELECT ?,?,? WHERE " + guard,
          id(),
          teacher,
          task,
          s.rev,
        ),
      );
    return save(
      q(
        "UPDATE schedule SET teacher=?,task=?,rev=rev+1 WHERE id=? AND rev=? AND " +
          guard,
        teacher,
        task,
        b.id,
        b.rev,
        s.rev,
      ),
    );
  }
  if (a === "scheduleDelete")
    return save(
      q(
        "DELETE FROM schedule WHERE id=? AND rev=? AND " + guard,
        b.id,
        b.rev,
        s.rev,
      ),
    );
  if (a === "snooze")
    return save(
      q("UPDATE settings SET cycle=?,rev=rev+1 WHERE rev=?", today, s.rev),
    );
  if (a === "settings") {
    const v = b.values;
    check(
      [12, 24].includes(v.clock) &&
        [30, 60, 120, 480, 1440].includes(v.timeout),
    );
    check(
      s.cutoff === v.cutoff ||
        !(await q("SELECT id FROM classes WHERE pending IS NOT NULL").first()),
      "Change the day start before taking attendance.",
    );
    return save(
      q(
        "UPDATE settings SET title=?,clock=?,timeout=?,mark=?,confirmEdit=?,cutoff=?,rev=rev+1 WHERE rev=?",
        clean(v.title),
        v.clock,

        v.timeout,
        +!!v.mark,
        +!!v.confirmEdit,
        time(v.cutoff),
        s.rev,
      ),
    );
  }
  if (a === "password" || a === "revoke") {
    const field = b.role === "admin" ? "admin" : "teacher";
    let value = s[field];
    if (a === "password") {
      check(
        typeof b.password === "string" && Array.from(b.password).length >= 4,
        "Use at least 4 characters",
      );
      const other = field === "admin" ? s.teacher : s.admin;
      check(
        (await hash(b.password, other.split(":")[0])) !== other,
        "Use different passwords for each role",
      );
      value = await hash(b.password);
    }
    await save(
      q(
        "UPDATE settings SET " +
          field +
          "=?,epoch=epoch+1,rev=rev+1 WHERE rev=?",
        value,
        s.rev,
      ),
    );
    return reply();
  }
  if (a === "reset") {
    check(["soft", "hard", "complete"].includes(b.mode));
    check(b.mode !== "complete" || b.word === "RESET", "Type RESET");
    const sql =
      b.mode === "complete"
        ? "DELETE FROM classes"
        : `UPDATE classes SET days=0,pending=NULL,rev=rev+1,roster=` +
          (b.mode === "hard"
            ? "'[]'"
            : `(SELECT json_group_array(json_set(value,'$.count',0,'$.on',0)) FROM json_each(classes.roster))`);
    const result = await db.batch([
      q(sql + " WHERE " + guard, s.rev),
      ...(b.mode === "complete"
        ? [q("DELETE FROM schedule WHERE " + guard, s.rev)]
        : []),
      q("UPDATE settings SET cycle=?,rev=rev+1 WHERE rev=?", today, s.rev),
    ]);
    conflict(result.at(-1).meta.changes === 1);
    return Response.json({ ok: true });
  }
  if (a === "class") {
    const v = b.values,
      args = [
        clean(v.name),
        clean(v.first),
        v.second ? clean(v.second) : "",
        time(v.start),
        time(v.end),
      ];
    check(v.end > v.start, "End time must be later than start time.");
    if (!b.id)
      return save(
        q(
          "INSERT INTO classes(id,name,first,second,start,end) SELECT ?,?,?,?,?,? WHERE " +
            guard,
          id(),
          ...args,
          s.rev,
        ),
      );
    return save(
      q(
        "UPDATE classes SET name=?,first=?,second=?,start=?,end=?,rev=rev+1 WHERE id=? AND rev=? AND " +
          guard,
        ...args,
        b.id,
        b.rev,
        s.rev,
      ),
    );
  }
  const c = await q("SELECT * FROM classes WHERE id=?", b.id).first();
  conflict(c && c.rev === b.rev);
  if (a === "delete")
    return save(
      q(
        "DELETE FROM classes WHERE id=? AND rev=? AND " + guard,
        c.id,
        c.rev,
        s.rev,
      ),
    );
  let rows = JSON.parse(c.roster),
    pending = c.pending;
  if (a === "submit") {
    check(
      rows.length &&
        Array.isArray(b.ids) &&
        b.ids.every((x) => rows.some((r) => r.id === x)),
      "Check the student list",
    );
    for (const r of rows) r.on = +b.ids.includes(r.id);
    pending = today;
  } else if (a === "add") {
    check(
      Array.isArray(b.names) && b.names.length > 0 && b.names.length <= 20,
      "Add 1–20 names",
    );
    for (const name of b.names)
      rows.push({ id: id(), name: clean(name), count: 0, on: 0 });
  } else if (a === "remove") rows = rows.filter((r) => !b.ids.includes(r.id));
  else if (a === "rename") {
    const r = rows.find((x) => x.id === b.student);
    check(r);
    r.name = clean(b.name);
  } else check(false);
  return save(
    q(
      "UPDATE classes SET roster=?,pending=?,rev=rev+1 WHERE id=? AND rev=? AND " +
        guard,
      JSON.stringify(rows),
      pending,
      c.id,
      c.rev,
      s.rev,
    ),
  );
}
export default {
  async fetch(req, env) {
    try {
      return await api(req, env);
    } catch (e) {
      if (e instanceof Response) return e;
      if (String(e).includes("UNIQUE"))
        return Response.json(
          { error: "This class name already exists." },
          { status: 409 },
        );
      return Response.json(
        { error: "Could not confirm the save. Refresh or retry." },
        { status: 503 },
      );
    }
  },
  async scheduled(event, env) {
    const now = Date.now(),
      q = query(env.DB),
      s = await q("SELECT cutoff FROM settings").first();
    if (s) await settle(env.DB, day(now, s.cutoff));
    if (new Date(now).getUTCMinutes() === 0)
      await env.DB.batch([
        q("DELETE FROM sessions WHERE expires<=?", now),
        q("DELETE FROM attempts WHERE expires<=?", now),
      ]);
  },
};
