const $ = (x) => document.querySelector(x),
  main = $("main"),
  modal = $("dialog");
const esc = (x) =>
  String(x ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll('"', "&quot;");
const btn = (id, text, cls = "") =>
  '<button type="button" data-act="' +
  id +
  '" class="' +
  cls +
  '">' +
  text +
  "</button>";
const input = (key, label, val = "", type = "text", optional = false) =>
  "<label>" +
  label +
  '<input name="' +
  key +
  '" type="' +
  type +
  '" maxlength="100" value="' +
  esc(val) +
  '" ' +
  (optional ? "" : "required") +
  "></label>";
const choice = (key, label, list, v) =>
  "<label>" +
  label +
  '<select name="' +
  key +
  '">' +
  list
    .map((x) => "<option " + (x == v ? "selected" : "") + ">" + x + "</option>")
    .join("") +
  "</select></label>";
let state,
  s,
  c,
  dirty = false,
  removing = false,
  busy = false,
  timer,
  submitForm,
  view = "",
  picked = new Set();
function message(t) {
  if (!t) return;
  if (modal.open && modal.querySelector(".error")) {
    modal.querySelector(".error").textContent = t;
    return;
  }
  clearTimeout(timer);
  $("#notice").textContent = t;
  timer = setTimeout(() => ($("#notice").textContent = ""), 4500);
}
async function call(action, extra = {}) {
  let res, data;
  try {
    res = await fetch("/api", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action,
        today: state?.today,
        settingsRev: s?.rev,
        id: c?.id,
        rev: c?.rev,
        ...extra,
      }),
    });
    data = await res.json();
  } catch {
    throw Error(
      "Connection interrupted. Your selections remain here. Retry when online.",
    );
  }
  if (!res.ok) {
    if (res.status === 401 && action !== "login") {
      modal.close();
      await login();
      if (action === "read") throw Error("");
    }
    throw Error(data.error);
  }
  return data;
}
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
  if (document.documentElement.dataset.theme === "system") theme("system");
});
function theme(v) {
  const root = document.documentElement;
  root.dataset.theme = v;
  root.toggleAttribute(
    "data-palette",
    !["system", "light", "dark"].includes(v),
  );
  document.documentElement.classList.toggle(
    "dark",
    ["dark", "midnight", "contrast"].includes(v) ||
      (v === "system" && matchMedia("(prefers-color-scheme: dark)").matches),
  );
}
const palettes = [
  "system",
  "light",
  "dark",
  "ocean",
  "forest",
  "violet",
  "midnight",
  "contrast",
];
let scheduleOpen = false;
function appearance() {
  const current = localStorage.getItem("appearance");
  theme(palettes.includes(current) ? current : "system");
  size();
}
window.addEventListener("storage", appearance);
function size() {
  document.documentElement.style.fontSize = ["16px", "19px", "22px"][
    Number(localStorage.textScale ?? 2)
  ];
}
appearance();
function header(data, buttons = "") {
  document.title = data.title;
  $("header").innerHTML =
    '<div class="brand"><span class="symbol">' +
    esc(data.symbol) +
    "</span>" +
    esc(data.title) +
    "</div><nav>" +
    buttons +
    btn(
      "access",
      '<svg aria-hidden="true" width="30" height="30" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><circle cx="16" cy="16" r="14"/><circle cx="16" cy="8" r="2" fill="currentColor"/><path d="M8 12L16 14L24 12M16 14V19L11 25M16 19L21 25"/></svg><span class="sr">Accessibility</span>',
      "access",
    ) +
    "</nav>";
}
async function login() {
  scheduleOpen = false;
  state = s = c = null;
  dirty = false;
  document.body.dataset.view = view = "login";
  main.innerHTML =
    '<form class="panel login"><div class="symbol"></div><h1>Attendance register</h1>' +
    input("password", "Password", "", "password") +
    btn("show", "Show password") +
    '<button class="primary">Sign in</button></form>';
  const data = await call("brand");
  header(data);
  appearance();
  $(".login .symbol").textContent = data.symbol;
}
const fmt = (t) =>
  s.clock === 24
    ? t
    : (+t.slice(0, 2) % 12 || 12) +
      t.slice(2) +
      (+t.slice(0, 2) < 12 ? " AM" : " PM");
const timing = (r) => fmt(r.start) + " – " + fmt(r.end);
const names = (r) => [r.first, r.second].filter(Boolean).map(esc).join("<br>");
async function load(id) {
  const data = await call("read");
  state = data;
  s = data.settings;
  appearance();
  c = data.classes.find((x) => x.id === id);
  dirty = removing = false;
  picked.clear();
  header(
    data,
    btn("switch", scheduleOpen ? "Classes" : "Schedule") +
      (data.admin ? btn("settings", "Settings") : ""),
  );
  if (c) {
    sheet();
    return;
  }
  document.body.dataset.view = view = "home";
  const date = new Date(data.today * 86400000).toLocaleDateString("en-IN", {
    dateStyle: "full",
    timeZone: "UTC",
  });
  main.innerHTML =
    '<div class="bar"><div>' +
    esc(date) +
    " · " +
    (data.admin ? "Administrator" : "Teacher") +
    "<h1>" +
    (scheduleOpen ? "Schedule" : "Classes") +
    "</h1></div>" +
    btn("refresh", "Refresh") +
    "</div>" +
    (scheduleOpen
      ? scheduleCards(data)
      : (data.admin && data.today - s.cycle >= 30
          ? '<p class="panel">30 days have passed since the cycle began. Review the register before resetting. ' +
            btn("snooze", "Remind in 30 days") +
            "</p>"
          : "") +
        '<div class="grid">' +
        data.classes
          .map(
            (r) =>
              "<article>" +
              btn(
                "open:" + r.id,
                "<strong>" +
                  esc(r.name) +
                  "</strong><i>— ❖ —</i><span>" +
                  names(r) +
                  "</span><b>" +
                  timing(r) +
                  "</b><span>" +
                  r.roster.length +
                  " students · " +
                  (r.pending === null
                    ? "Pending"
                    : '<span class="done">✓ Submitted</span>') +
                  "</span>",
                "card",
              ) +
              (data.admin
                ? btn(
                    "menu:" + r.id,
                    '<span aria-label="Manage class">⋮</span>',
                    "menu",
                  )
                : "") +
              "</article>",
          )
          .join("") +
        (data.admin
          ? btn("new", "<span>＋</span>Add class", "card add")
          : data.classes.length
            ? ""
            : "No classes yet.") +
        "</div>");
}
function scheduleCards(data) {
  return (
    '<div class="grid tasks">' +
    data.schedule
      .map(
        (item) =>
          '<article class="assignment"><h2>' +
          esc(item.teacher) +
          "</h2><p>" +
          esc(item.task) +
          "</p>" +
          (data.admin
            ? "<nav>" +
              btn("editTask:" + item.id, "Edit") +
              btn("removeTask:" + item.id, "Remove", "danger") +
              "</nav>"
            : "") +
          "</article>",
      )
      .join("") +
    (data.admin
      ? btn("newTask", "<span>＋</span>Add to schedule", "card add")
      : data.schedule.length
        ? ""
        : "<p>No teaching tasks scheduled.</p>") +
    "</div>"
  );
}
function sheet() {
  document.body.dataset.view = view = "sheet";
  c.roster.sort((a, b) =>
    a.name.localeCompare(b.name, "en-IN", {
      numeric: true,
      sensitivity: "base",
    }),
  );
  main.innerHTML =
    '<div class="bar">' +
    btn("home", "‹ All classes") +
    btn("refresh", "Refresh") +
    "</div><h1>" +
    esc(c.name) +
    "</h1>" +
    names(c) +
    "<p>" +
    timing(c) +
    " · <b>" +
    c.days +
    " classes conducted</b></p>" +
    (c.pending !== null
      ? '<p class="done">✓ Submitted · Totals update at ' +
        fmt(s.cutoff) +
        " IST</p>"
      : "") +
    (state.admin
      ? '<details class="manage" ' +
        (removing ? "open" : "") +
        "><summary>Manage students</summary><nav>" +
        btn("add", "＋ Add student") +
        btn("bulk", "Bulk add") +
        btn("remove", removing ? "Cancel" : "Remove student") +
        (removing ? btn("delete", "Delete (0)", "danger") : "") +
        "</nav></details>"
      : "") +
    (removing
      ? "<p>Select names to remove, then press Delete.</p>"
      : '<div class="bar">' +
        (s.mark ? btn("all", "Mark all present") : "") +
        btn("none", "Uncheck all") +
        "</div>") +
    "<table><thead><tr><th>Student name</th><th>Days present</th><th>Present</th>" +
    (state.admin ? "<th>Edit</th>" : "") +
    "</tr></thead><tbody>" +
    c.roster
      .map(
        (r) =>
          "<tr><td>" +
          (removing ? btn("pick:" + r.id, esc(r.name)) : esc(r.name)) +
          "</td><td>" +
          r.count +
          '</td><td><label class="tick"><input type="checkbox" aria-label="Present: ' +
          esc(r.name) +
          '" value="' +
          r.id +
          '" ' +
          (r.on ? "checked " : "") +
          (removing ? "disabled" : "") +
          "></label></td>" +
          (state.admin
            ? "<td>" +
              (removing
                ? ""
                : btn(
                    "rename:" + r.id,
                    '<span aria-label="Rename student">✎</span>',
                  )) +
              "</td>"
            : "") +
          "</tr>",
      )
      .join("") +
    "</tbody></table>" +
    (c.roster.length
      ? removing
        ? ""
        : '<footer><span id="summary"></span>' +
          btn(
            "submit",
            c.pending === null ? "Submit attendance" : "Update attendance",
            "primary",
          ) +
          "</footer>"
      : "<p>No students enrolled.</p>");
  syncManage();
  summary();
}
const checked = () =>
  [...document.querySelectorAll(".tick input:checked")].map((x) => x.value);
function summary() {
  if (!$("#summary")) return;
  const n = checked().length;
  $("#summary").textContent =
    n +
    " present · " +
    (c.roster.length - n) +
    " absent · " +
    c.roster.length +
    " total" +
    (dirty ? " · Unsaved" : "");
}
modal.addEventListener("click", (e) => {
  if (e.target !== modal) return;
  const r = modal.getBoundingClientRect();
  if (
    e.clientX < r.left ||
    e.clientX > r.right ||
    e.clientY < r.top ||
    e.clientY > r.bottom
  )
    modal.close();
});
function form(title, body, handler, label = "Save") {
  submitForm = handler;
  modal.innerHTML =
    "<form><h2>" +
    title +
    "</h2>" +
    body +
    '<div class="error" role="alert"></div><nav>' +
    btn("close", "Cancel") +
    (handler ? '<button class="primary">' + label + "</button>" : "") +
    "</nav></form>";
  modal.className =
    title === "Settings"
      ? "wide preferences"
      : ["Add class", "Edit class"].includes(title)
        ? "wide editor"
        : "";
  if (modal.classList.contains("wide")) {
    const fields = [...modal.querySelectorAll("form > label")];
    function group(name, nodes) {
      const section = document.createElement("section");
      nodes[0].before(section);
      const h = document.createElement("h3");
      h.textContent = name;
      const toggle = btn("expand", name, "expand");
      section.innerHTML = toggle;
      const control = section.firstElementChild;
      function expand(open) {
        section.classList.toggle("collapsed", !open);
        control.setAttribute("aria-expanded", String(open));
      }
      expand(false);
      control.onclick = (event) => {
        event.stopPropagation();
        const opening = section.classList.contains("collapsed");
        if (opening)
          for (const sibling of modal.querySelectorAll(
            ".expand[aria-expanded=true]",
          ))
            sibling.click();
        expand(opening);
      };
      for (const field of nodes)
        field.addEventListener("invalid", () => expand(true), true);
      section.append(h, ...nodes);
    }
    if (title === "Settings") {
      group("Display", fields.slice(0, 2));
      group("Attendance", fields.slice(3));
      const tools = [...modal.querySelectorAll("form > button")];
      modal.querySelectorAll("form > h3").forEach((h) => h.remove());
      group("Access & reset", [fields[2], ...tools]);
      modal
        .querySelector("form")
        .insertBefore(fields[2].parentNode, modal.querySelector(".error"));
    } else {
      group("Class", [fields[0], ...fields.slice(3)]);
      group("Teachers", fields.slice(1, 3));
    }
  }
  modal.showModal();
  modal.scrollTop = 0;
}
async function change(action, body = {}, dest = c?.id) {
  await call(action, body);
  modal.close();
  dirty = false;
  await load(dest);
}
function settings() {
  form(
    "Settings",
    input("title", "Register title", state.title) +
      choice("clock", "Clock format", [12, 24], s.clock) +
      choice(
        "timeout",
        "Session length (minutes)",
        [30, 60, 120, 480, 1440],
        s.timeout,
      ) +
      input("cutoff", "New day begins · IST", s.cutoff, "time") +
      ["mark", "confirmEdit"]
        .map(
          (key, i) =>
            '<label><input type="checkbox" name="' +
            key +
            '" ' +
            (s[key] ? "checked" : "") +
            ">" +
            (i ? "Confirm attendance updates" : "Enable Mark all present") +
            "</label>",
        )
        .join("") +
      "<h3>Security</h3>" +
      btn("password", "Change password") +
      btn("revoke", "Log out all sessions") +
      "<h3>Register</h3>" +
      btn("reset", "Reset register"),
    (v) =>
      change("settings", {
        values: { ...v, clock: +v.clock, timeout: +v.timeout },
      }),
  );
}
const leave = () => !dirty || confirm("Discard unsaved attendance changes?");
async function act(button) {
  const [a, id] = button.dataset.act.split(":");
  if (a === "access") {
    const labels = ["Standard", "Large", "Extra large"];
    form(
      "Accessibility",
      choice(
        "scale",
        "A / A+ · Text size",
        labels,
        labels[localStorage.textScale ?? 2],
      ) +
        choice(
          "palette",
          "Theme",
          palettes,
          document.documentElement.dataset.theme,
        ) +
        "<small>Saved in this browser only.</small>" +
        (state ? btn("logout", "Log out", "danger") : ""),
      (v) => {
        localStorage.textScale = String(labels.indexOf(v.scale));
        localStorage.setItem("appearance", v.palette);
        appearance();
        modal.close();
      },
    );
    return;
  }
  if (a === "show") {
    const p = $(".login input");
    p.type = p.type === "text" ? "password" : "text";
    button.textContent = p.type === "text" ? "Hide password" : "Show password";
    return;
  }
  if (a === "close") return modal.close();
  if (a === "open") {
    await load(id);
    window.scrollTo(0, 0);
    return;
  }
  if (a === "all" || a === "none") {
    document
      .querySelectorAll(".tick input")
      .forEach((x) => (x.checked = a === "all"));
    dirty = true;
    return summary();
  }
  if (a === "submit") {
    const ids = checked();
    if (
      !ids.length &&
      !confirm("All students will be marked absent. Continue?")
    )
      return;
    if (
      c.pending !== null &&
      s.confirmEdit &&
      !confirm("Update today’s submitted attendance?")
    )
      return;
    try {
      await change("submit", { ids });
    } catch (e) {
      if (button.isConnected) button.textContent = "Retry submission";
      throw e;
    }
    return message(
      "Attendance saved. Totals update at " + fmt(s.cutoff) + " IST.",
    );
  }
  if (!leave()) return;
  if (a === "logout") {
    await call("logout");
    modal.close();
    return login();
  }
  if (a === "refresh" || a === "home")
    return load(a === "refresh" ? c?.id : null);
  if (a === "switch") {
    scheduleOpen = !scheduleOpen;
    try {
      await load();
      window.scrollTo(0, 0);
    } catch (e) {
      scheduleOpen = !scheduleOpen;
      throw e;
    }
    return;
  }
  if (state?.admin && ["newTask", "editTask", "removeTask"].includes(a)) {
    const item = state.schedule.find((x) => x.id === id);
    if (a === "removeTask") {
      if (confirm("Remove this teaching task?"))
        await change("scheduleDelete", { id, rev: item.rev });
      return;
    }
    return form(
      item ? "Edit task" : "Add to schedule",
      input("teacher", "Teacher name", item?.teacher) +
        "<label>Teaching task<textarea name=task rows=4 required maxlength=600>" +
        esc(item?.task) +
        "</textarea></label>",
      (v) =>
        change(item ? "scheduleEdit" : "scheduleAdd", {
          ...v,
          id,
          rev: item?.rev,
        }),
    );
  }
  if (a === "settings") return settings();
  if (a === "snooze") return change("snooze");
  if (a === "menu")
    return form(
      "Manage class",
      '<div class="stack">' +
        btn("edit:" + id, "Change class name") +
        btn("edit:" + id, "Change teacher names") +
        btn("edit:" + id, "Change class timings") +
        btn("drop:" + id, "Remove class", "danger") +
        "</div>",
    );
  const r = state.classes.find((x) => x.id === id) || {};
  if (
    a === "drop" &&
    confirm("Remove " + r.name + " and all its students and counts?")
  )
    return change("delete", { id, rev: r.rev });
  if (a === "new" || a === "edit")
    return form(
      id ? "Edit class" : "Add class",
      input("name", "Class name or number", r.name) +
        input("first", "Teacher 1", r.first) +
        input("second", "Teacher 2 (optional)", r.second, "text", true) +
        input("start", "Start · IST", r.start, "time") +
        input("end", "End · IST", r.end, "time"),
      (values) => change("class", { values, id, rev: r.rev }),
    );
  if (a === "remove") {
    removing = !removing;
    picked.clear();
    dirty = false;
    return sheet();
  }
  if (a === "pick") {
    if (picked.has(id)) picked.delete(id);
    else picked.add(id);
    button.closest("tr").classList.toggle("selected", picked.has(id));
    $("[data-act=delete]").textContent = "Delete (" + picked.size + ")";
    return;
  }
  if (
    a === "delete" &&
    picked.size &&
    confirm("Delete " + picked.size + " students and their attendance?")
  )
    return change("remove", { ids: [...picked] });
  if (a === "rename")
    return form(
      "Edit student",
      input("name", "Student name", c.roster.find((x) => x.id === id).name),
      (v) => change("rename", { student: id, name: v.name }),
    );
  if (a === "add" || a === "bulk")
    return form(
      a === "add" ? "Add student" : "Bulk add",
      a === "add"
        ? input("names", "Student name")
        : '<label>Up to 20 comma-separated names<textarea name="names" rows="5" required></textarea></label><output>0 / 20</output>',
      (v) => {
        const names = (a === "add" ? [v.names] : v.names.split(","))
          .map((x) => x.trim())
          .filter(Boolean);
        const all = [...c.roster.map((x) => x.name), ...names].map((x) =>
          x.normalize().toLowerCase(),
        );
        if (
          new Set(all).size - new Set(all.slice(0, c.roster.length)).size <
            names.length &&
          !confirm("Repeated names found. Keep them?")
        )
          return;
        return change("add", { names });
      },
      "Add",
    );
  if (a === "password")
    return form(
      "Change password",
      choice("role", "Role", ["teacher", "admin"], "teacher") +
        input(
          "password",
          "New password · 4 or more characters",
          "",
          "password",
        ) +
        input("repeat", "Repeat password", "", "password") +
        "All sessions will end.",
      async (v) => {
        if (v.password !== v.repeat) throw Error("Passwords differ");
        await call("password", { role: v.role, password: v.password });
        modal.close();
        await login();
      },
    );
  if (a === "revoke" && confirm("Log everyone out, including yourself?")) {
    await call("revoke");
    modal.close();
    return login();
  }
  if (a === "reset")
    return form(
      "Reset register",
      choice("mode", "Reset type", ["soft", "hard", "complete"], "soft") +
        '<div>Soft clears attendance.<br>Hard also removes students.<br>Complete also removes classes and scheduled tasks.<br>Passwords and settings stay.</div><div id="word"></div>',
      (v) => {
        if (v.mode === "complete" && v.word !== "RESET")
          throw Error("Type RESET");
        if (
          confirm(
            "Apply " +
              v.mode +
              " reset to ALL classes? This cannot be undone here.",
          )
        )
          return change("reset", v, null);
      },
      "Reset",
    );
}
async function run(fn) {
  if (busy) return;
  busy = true;
  document.body.inert = true;
  try {
    await fn();
  } catch (e) {
    message(e.message);
  } finally {
    busy = false;
    document.body.inert = false;
  }
}
document.onclick = (e) => {
  const b = e.target.closest("[data-act]");
  if (b) run(() => act(b));
};
document.onchange = (e) => {
  if (e.target.closest(".tick")) {
    dirty = true;
    summary();
  }
  if (e.target.name === "mode")
    $("#word").innerHTML =
      e.target.value === "complete" ? input("word", "Type RESET") : "";
};
document.oninput = (e) => {
  if (e.target.matches("textarea[name=names]"))
    $("output").textContent =
      e.target.value.split(",").filter((x) => x.trim()).length + " / 20";
};
document.onsubmit = (e) => {
  e.preventDefault();
  const v = Object.fromEntries(new FormData(e.target));
  run(async () => {
    if (e.target.closest("dialog")) await submitForm(v);
    else {
      await call("login", v);
      await load();
    }
  });
};
window.onbeforeunload = (e) => {
  if (dirty) {
    e.preventDefault();
    e.returnValue = true;
  }
};
run(async () => {
  try {
    await load();
  } catch (e) {
    if (view !== "login") await login();
  }
});

const compact = matchMedia("(max-width:680px),(max-height:500px)");
function syncManage() {
  const menu = document.querySelector(".manage");
  if (menu) menu.open = removing || !compact.matches;
}
compact.addEventListener("change", syncManage);
