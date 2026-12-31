const $ = (x) => document.querySelector(x),
  main = $("main"),
  modal = $("dialog");
const esc = (x) =>
  String(x ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll('"', "&quot;");
const strokes = {
  refresh: "M20 10a8 8 0 1 0-1 7M20 4v6h-6",
  switch: "M4 5h16v15H4zM8 3v4m8-4v4M4 10h16M8 14h3m2 0h3m-8 3h3",
  settings:
    "M3 6h5m4 0h9M3 18h10m4 0h4M3 12h12m4 0h2M8 4h4v4H8zM15 10h4v4h-4zM13 16h4v4h-4z",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l4 2",
  people:
    "M15 21v-2c0-5-12-5-12 0v2M12 8a3 3 0 1 1-6 0 3 3 0 1 1 6 0M16 5q5 3 0 6m1 4q5 1 4 6",
  rename: "M4 20l1-5L16 4q1-1 2 0l2 2q1 1 0 2L9 19zM14 6l4 4",
  arrow: "M5 12h14m-6-6 6 6-6 6",
  book: "M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14",
  eye: "M2 12Q12-3 22 12 12 27 2 12M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  hidden: "M3 3l18 18M6 6Q2 10 2 12q7 10 14 6M10 5q7-1 12 7l-3 4",
};
function icon(name) {
  return (
    '<svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="' +
    strokes[name] +
    '"/></svg>'
  );
}
function btn(id, text, cls = "", label = "") {
  const glyph = id === "switch" && scheduleOpen ? "book" : id;
  return (
    '<button type="button" data-act="' +
    esc(id) +
    '" class="' +
    cls +
    '"' +
    (label ? ' aria-label="' + esc(label) + '"' : "") +
    ">" +
    (["settings", "refresh", "switch", "book"].includes(glyph)
      ? icon(glyph)
      : "") +
    text +
    "</button>"
  );
}
const input = (key, label, val = "", type = "text", optional = false) =>
  "<label>" +
  label +
  '<input autocomplete="' +
  (type === "password" ? "new-password" : "off") +
  '" name="' +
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
function message(t, success = false) {
  if (!t) return;
  const target =
    (modal.open ? modal.querySelector(".error") : $(".login .error")) ||
    $("#notice");
  clearTimeout(timer);
  target.textContent = t;
  if (!success) {
    target.tabIndex = -1;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: "nearest" });
  }
  if (target.id === "notice")
    timer = setTimeout(() => (target.textContent = ""), success ? 4500 : 10000);
}
async function call(action, extra = {}) {
  let res, data;
  try {
    res = await fetch("/api", {
      method: "POST",
      signal: AbortSignal.timeout(20000),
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
      const previouslySignedIn = !!state;
      modal.close();
      await login();
      if (action === "read" && !previouslySignedIn) throw Error("");
    }
    const problem = Error(data.error);
    problem.status = res.status;
    throw problem;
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
  document.title = document.documentElement.dataset.site || data.title;
  $("header").innerHTML =
    '<div class="brand"><span class="symbol">' +
    esc(data.symbol) +
    "</span>" +
    esc(document.documentElement.dataset.site || data.title) +
    "</div><nav>" +
    buttons +
    btn(
      "access",
      '<svg aria-hidden="true" width="30" height="30" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><circle cx="16" cy="16" r="14"/><circle cx="16" cy="8" r="2" fill="currentColor"/><path d="M8 12L16 14L24 12M16 14V19L11 25M16 19L21 25"/></svg><span class="sr">Accessibility</span>',
      "access",
      "Accessibility",
    ) +
    "</nav>";
}
async function login() {
  scheduleOpen = false;
  state = s = c = null;
  dirty = false;
  document.body.dataset.view = view = "login";
  header({ title: "Attendance Tracker", symbol: "✦" });
  main.innerHTML =
    '<form class="panel login"><div class="crest" aria-hidden="true"><span class="symbol">✦</span></div><h1>Attendance register</h1><label for="password">Password</label><div class="password"><input id="password" name="password" type="password" required autocomplete="current-password" spellcheck="false">' +
    btn("show", icon("eye"), "", "Show password") +
    '</div><div class="error" role="alert"></div><button class="primary">Sign in ' +
    icon("arrow") +
    "</button></form>";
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
    '<section class="banner"><div><span class="date">' +
    esc(date) +
    "</span><h1>" +
    (scheduleOpen ? "Schedule" : "Classes") +
    '</h1><span class="role">' +
    (data.admin ? "Administrator" : "Teacher") +
    "</span></div>" +
    btn("refresh", "Refresh") +
    "</section>" +
    (scheduleOpen
      ? scheduleCards(data)
      : (data.admin && data.today - s.cycle >= 30
          ? '<p class="panel">Your 30-day cycle has ended. Review attendance before resetting. ' +
            btn("snooze", "Remind in 30 days") +
            "</p>"
          : "") +
        '<div class="grid">' +
        data.classes
          .map((r) => {
            const status =
              r.pending === null
                ? '<span class="pending">Pending</span>'
                : '<span class="done">✓ Submitted</span>';
            const content =
              "<strong>" +
              esc(r.name) +
              '</strong><span class="time">' +
              icon("clock") +
              timing(r) +
              '</span><span class="teachers">' +
              names(r) +
              '</span><span class="base"><span>' +
              icon("people") +
              r.roster.length +
              (r.roster.length === 1 ? " student" : " students") +
              "</span>" +
              status +
              "</span>";
            return (
              "<article>" +
              btn("open:" + r.id, content, "card") +
              (data.admin
                ? btn("menu:" + r.id, "⋮", "menu", "Manage " + r.name)
                : "") +
              "</article>"
            );
          })
          .join("") +
        (data.admin
          ? btn("new", "<span>＋</span>Add class", "card add")
          : data.classes.length
            ? ""
            : "<p>No classes yet. Ask an administrator to add one.</p>") +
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
    '</h1><div class="classinfo"><span>' +
    [c.first, c.second].filter(Boolean).map(esc).join(", ") +
    "</span><span>" +
    timing(c) +
    " · <b>" +
    c.days +
    (c.days === 1 ? " class conducted" : " classes conducted") +
    "</b></span></div>" +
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
    '<table><caption class="sr">Attendance for ' +
    esc(c.name) +
    '</caption><thead><tr><th scope="col">Student name</th><th scope="col">Days present</th><th scope="col">Present</th>' +
    (state.admin ? '<th scope="col">Edit</th>' : "") +
    "</tr></thead><tbody>" +
    c.roster
      .map(
        (r, index) =>
          '<tr><th scope="row"><span class="serial" aria-hidden="true">' +
          (index + 1) +
          "</span>" +
          (removing ? btn("pick:" + r.id, esc(r.name)) : esc(r.name)) +
          "</th><td>" +
          r.count +
          '</td><td><label class="tick"><input type="checkbox" aria-label="Present: ' +
          esc(r.name) +
          '" value="' +
          esc(r.id) +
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
                    icon("rename"),
                    "",
                    "Rename " + r.name,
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
        : '<footer><span id="summary" aria-live="polite"></span>' +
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
    '<form><h2 id="dialog-title" tabindex="-1">' +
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
  if (title === "Accessibility") {
    modal.className = "display-panel";
    const close = modal.querySelector("[data-act=close]");
    close.textContent = "×";
    close.setAttribute("aria-label", "Close dialog");
    modal.querySelector("h2").after(close);
    for (const o of modal.querySelectorAll("[name=palette] option")) {
      o.value = o.textContent;
      o.textContent = o.value[0].toUpperCase() + o.value.slice(1);
    }
  }
  modal.showModal();
  if (matchMedia("(pointer:coarse)").matches) $("#dialog-title").focus();
  modal.scrollTop = 0;
}
async function change(action, body = {}, dest = c?.id) {
  await call(action, body);
  modal.close();
  dirty = false;
  try {
    await load(dest);
  } catch (e) {
    if (state) {
      main.replaceChildren();
      recovery("Changes saved. Reload to see the updated register.");
    }
    throw e;
  }
}
function settings() {
  form(
    "Settings",
    input("title", "Register title", state.title) +
      choice("clock", "Clock format", [12, 24], s.clock) +
      choice(
        "timeout",
        "Sign out after (minutes)",
        [30, 60, 120, 480, 1440],
        s.timeout,
      ) +
      input("cutoff", "Count attendance at (IST)", s.cutoff, "time") +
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
      btn("revoke", "Sign everyone out") +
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
  if (a === "retry") return load();
  if (a === "access") {
    const labels = ["Standard", "Large", "Extra large"];
    form(
      "Accessibility",
      '<section class="display-options">' +
        choice(
          "palette",
          "Theme",
          palettes,
          document.documentElement.dataset.theme,
        ) +
        choice(
          "scale",
          "Text size",
          labels,
          labels[localStorage.textScale ?? 2],
        ) +
        (state ? btn("logout", "Log out") : "") +
        "</section>",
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
    button.setAttribute(
      "aria-label",
      p.type === "text" ? "Hide password" : "Show password",
    );
    button.innerHTML = icon(p.type === "text" ? "hidden" : "eye");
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
      if (button.isConnected && e.status !== 409)
        button.textContent = "Retry submission";
      throw e;
    }
    return message(
      "Attendance saved. Totals update at " + fmt(s.cutoff) + " IST.",
      true,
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
    button.setAttribute("aria-pressed", String(picked.has(id)));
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
function recovery(text) {
  main.innerHTML =
    '<section class="panel failure"><h1>Reload register</h1><p></p>' +
    btn("retry", "Try again", "primary") +
    "</section>";
  $(".failure p").textContent = text;
}
async function run(fn) {
  if (busy) return;
  busy = true;
  const active = document.activeElement,
    previous = view,
    oldHeading = $("main h1");
  const context = modal.open ? modal : main;
  const working = document.createElement("div");
  working.className = "progress";
  working.setAttribute("role", "status");
  const wait = setTimeout(() => {
    working.textContent = "Working…";
    context.append(working);
  }, 240);
  const trigger = active?.closest("button");
  if (trigger) trigger.setAttribute("aria-disabled", "true");
  document
    .querySelectorAll(".error,#notice")
    .forEach((el) => (el.textContent = ""));
  try {
    await fn();
  } catch (e) {
    if (!view) recovery("Check your connection, then try again.");
    message(e.message);
  } finally {
    clearTimeout(wait);
    working.remove();
    trigger?.removeAttribute("aria-disabled");
    busy = false;
    if (
      !modal.open &&
      oldHeading !== $("main h1") &&
      previous &&
      view !== "login"
    ) {
      const replacement =
        active?.dataset?.act &&
        Array.from(document.querySelectorAll("main button")).find(
          (b) => b.dataset.act === active.dataset.act,
        );
      const target =
        previous === view && replacement ? replacement : $("main h1");
      if (target) {
        if (target.tagName === "H1") target.tabIndex = -1;
        target.focus({ preventScroll: true });
      }
    }
  }
}
document.onclick = (e) => {
  if (busy) {
    e.preventDefault();
    return;
  }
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
  await load();
});

const compact = matchMedia("(max-width:720px),(max-height:500px)");
function syncManage() {
  const menu = document.querySelector(".manage");
  if (menu) menu.open = removing || !compact.matches;
}
compact.addEventListener("change", syncManage);
