"use strict";
const $ = (s) => document.querySelector(s),
  all = (s) => [...document.querySelectorAll(s)];
const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );
const icon = (name, size = 19) =>
  `<svg class="icon" width="${size}" height="${size}" aria-hidden="true"><use href="/static/vendor/icons.svg#${name}"/></svg>`;
const action = (id, label, ico = "", cls = "btn", title = "") =>
  `<button type="button" data-do="${id}" class="${cls}" ${title ? `title="${esc(title)}" aria-label="${esc(title)}"` : ""}>${ico ? icon(ico) : ""}${label}</button>`;
const small = (id, ico, title) => action(id, "", ico, "small", title);
const pages = {
  dashboard: ["Dashboard", "layout-dashboard"],
  tutors: ["AI tutors", "messages-square"],
  planner: ["Study planner", "calendar-days"],
  timer: ["Study timer", "timer"],
  library: ["Document library", "library"],
  settings: ["Settings", "settings"],
};
const subjects = ["BLE", "FA", "DITX", "CA"],
  tutors = ["mentor", ...subjects];
const meta = {
  mentor: [
    "Mentor",
    "graduation-cap",
    "mint",
    "Help me choose what to study given my shift and energy today.",
  ],
  BLE: ["Paper 5", "scale", "purple", "Explain a legal concept with a practical example and quiz me."],
  FA: [
    "Paper 6",
    "calculator",
    "blue",
    "Give me a simple journal entry to attempt before showing the solution.",
  ],
  DITX: ["Paper 7", "landmark", "peach", "Explain the difference between direct and indirect taxes."],
  CA: [
    "Paper 8",
    "chart-no-axes-combined",
    "rose",
    "Teach me how to build a cost sheet, one step at a time.",
  ],
};
const main = $("main"),
  modal = $("dialog");
let state,
  route,
  chat,
  statusAI = { models: [], error: "Checking Ollama…" },
  toastId,
  tickAt,
  pending = false,
  plan,
  day,
  draftTimer = 25,
  draftPaper = "BLE";
document.documentElement.dataset.theme = localStorage.theme || "light";
function notify(message, error = false) {
  const t = $("#toast");
  t.textContent = message;
  t.hidden = false;
  t.classList.toggle("error", error);
  clearTimeout(toastId);
  toastId = setTimeout(() => (t.hidden = true), error ? 8500 : 4200);
}
async function api(path, data, method, stream = false) {
  const options = { method: method || (data ? "POST" : "GET"), headers: { "X-Academia": "local" } };
  if (data instanceof FormData) options.body = data;
  else if (data) {
    options.body = JSON.stringify(data);
    options.headers["Content-Type"] = "application/json";
  }
  const res = await fetch("/api/" + path, options);
  if (res.ok && stream) return res;
  const json = await res.json();
  if (!res.ok) throw Error(json.error || "Request failed. Please retry.");
  return json;
}
const error = (e) =>
  notify(
    e.message === "Failed to fetch" ? "Cannot reach the app. Check that start.bat is running." : e.message,
    true,
  );
const fmt = (sec) =>
  sec >= 3600
    ? `${Math.floor(sec / 3600)}h ${Math.floor((sec % 3600) / 60)}m`
    : sec >= 60
      ? `${Math.floor(sec / 60)} min`
      : sec > 0
        ? `${Math.floor(sec)}s`
        : "0 min";
const dateLabel = (s) =>
  new Date(s + "T12:00").toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
const badge = (ico, tone) => `<span class="badge ${tone}">${icon(ico, 23)}</span>`;
const tutorBadge = (t) => badge(meta[t][1], meta[t][2]);
const textField = (label, name, v, max = 200, type = "text", attrs = "") =>
  `<label>${label}<input type="${type}" name="${name}" value="${esc(v)}" maxlength="${max}" ${attrs}></label>`;
const num = (label, name, v, max = 24, min = 0) =>
  textField(label, name, v, 8, "number", `min="${min}" max="${max}" required`);
const choose = (label, name, values, v, labels = values) =>
  `<label>${label}<select name="${name}">${values.map((x, i) => `<option value="${esc(x)}" ${x === v ? "selected" : ""}>${esc(labels[i])}</option>`).join("")}</select></label>`;
const paperSelect = (v, all = false) =>
  choose(
    "Subject",
    "subject",
    all ? ["", ...subjects] : subjects,
    v,
    all ? ["All papers", ...subjects] : subjects.map((t) => t + " · " + state.tutors[t]),
  );
const formData = (f) =>
  Object.fromEntries(
    [...new FormData(f)].map(([k, v]) => [k, f.elements.namedItem(k)?.type === "number" ? Number(v) : v]),
  );
function historyList(limit = Infinity) {
  return state.chats
    .slice(0, limit)
    .map((c) =>
      action(
        "chat/" + c.id,
        `<span>${esc(c.title)}</span>`,
        meta[c.tutor][1],
        `history ${chat?.id === c.id ? "selected" : ""}`,
        state.tutors[c.tutor] + " · " + c.title,
      ),
    )
    .join("");
}
function chrome() {
  const p = state.profile,
    night = document.documentElement.dataset.theme === "dark";
  const nav = (k) => action(k, pages[k][0], pages[k][1], "nav " + (route === k ? "selected" : ""));
  $("aside").innerHTML =
    `<div class="brand">${icon("graduation-cap", 36)}<div>CMA <strong>ACADEMIA</strong></div>${small("menu", "x", "Close sidebar")}</div>
 ${action("new", "New conversation", "plus", "new")}
 <nav>${Object.keys(pages).slice(0, 5).map(nav).join("")}</nav>
 <div class="recent"><h4>Recent chats</h4>${historyList() || "<p>Your conversations will appear here.</p>"}</div>
 <footer>${nav("settings")}${action("settings", `<i class="dot ${statusAI.online ? "online" : ""}"></i>${statusAI.online ? (statusAI.models.includes(p.model) ? "Local AI ready" : "Select local model") : "Ollama offline"}`, "", "connection", "Local AI settings")}</footer>`;
  $("header").innerHTML =
    `${small("menu", "panel-left", "Toggle sidebar")}<span class="sep"></span><b>${pages[route]?.[0] || "Conversation"}</b><div class="grow"></div>
 ${action("timer", '<span id="mini"></span>', "timer", "mini" + (state.timer ? "" : " hidden"))}
 <span class="date">${icon("calendar-days", 17)}${dateLabel(state.day)}</span>${small("theme", night ? "sun" : "moon", "Switch to " + (night ? "light" : "dark") + " theme")}
 ${action("settings", esc(p.name.slice(0, 1).toUpperCase()), "", "avatar", "Student profile")}`;
}
function tutorCards() {
  return `<div class="tutorGrid">${tutors.map((t) => `<button class="card tutor" data-do="new/${t}"><span class="row">${tutorBadge(t)}<span class="grow"></span>${icon("arrow-up-right", 18)}</span><span class="tag">${meta[t][0]}</span><strong>${esc(state.tutors[t])}</strong></button>`).join("")}</div>`;
}
function dashboard() {
  const p = state.profile,
    h = new Date().getHours(),
    g = h < 12 ? "morning" : h < 17 ? "afternoon" : "evening";
  const stats = [
    ["target", "mint", "Daily target", state.plan ? fmt(state.target * 60) : "Not set", "planner"],
    ["clock-3", "blue", "Study time", fmt(state.seconds), "timer"],
    ["circle-check-big", "purple", "Completed sessions", state.completed, "timer"],
    ["files", "peach", "Library", state.documents.length + " PDFs", "library"],
  ];
  main.innerHTML = `<div class="hero">
 <div class="eyebrow">CMA Intermediate <i></i> Group I <i></i> ${esc(p.exam)}</div>
 <h1>Good ${g}, ${esc(p.name)}!</h1>
 <p>${state.plan ? esc(state.plan.reason) : "Let’s build a study plan around your day."}</p>
 ${action("planner", (state.plan ? "View today’s plan" : "Plan my day") + icon("arrow-right", 17))}
 </div>
 <div class="stats">${stats.map(([ico, tone, title, value, id]) => `<button data-do="${id}" class="card stat">${badge(ico, tone)}<div><span>${title}</span><strong ${title === "Study time" ? 'id="actual"' : ""}>${value}</strong></div></button>`).join("")}</div>
 <div class="section"><h2>Your AI tutors</h2>${action("tutors", "View all " + icon("arrow-right", 16), "", "link")}</div>
 ${tutorCards()}
 <div class="columns"><section class="card"><div class="row"><h2>Today’s plan</h2><div class="grow"></div>${action("planner", "Open planner" + icon("arrow-right", 15), "", "link")}</div>
 ${state.plan?.tasks.length ? state.plan.tasks.map((t, i) => `<label class="task"><input type="checkbox" data-task="${i}" ${t.done ? "checked" : ""}><strong>${t.subject}</strong><span>${esc(t.task)}</span><b>${t.minutes} min</b></label>`).join("") : `<div class="empty">${icon(state.plan ? "coffee" : "calendar-check", 30)}<b>${state.plan ? "Rest day" : "No study blocks yet"}</b>${state.plan ? "Take time to recover." : "Set your shift and energy in the planner."}</div>`}
 </section><section class="card"><h2>Study time by subject</h2>
 ${subjects.map((t) => `<div class="bar ${meta[t][2]}"><strong>${t}</strong><progress id="bar${t}" value="${state.subjects[t]}" max="${Math.max(1, state.seconds, state.target * 60)}"></progress><span id="time${t}">${fmt(state.subjects[t])}</span></div>`).join("")}
 <small>Time logged today measures practice, not mastery.</small></section></div>
 <section class="card"><h2>Recent conversations</h2>${historyList(4) || "<p>Choose an AI tutor to start your first conversation.</p>"}</section>`;
}
function heading(title, subtitle) {
  return `<h1>${title}</h1><p class="intro">${subtitle}</p>`;
}
function tutorPage() {
  main.innerHTML =
    heading("AI tutors", "Choose a tutor for a new conversation. All five use the same local model.") +
    tutorCards() +
    `<section class="card"><h2>Conversation history</h2>${historyList() || "<p>No conversations yet.</p>"}</section>`;
}
function newDialog() {
  modal.innerHTML = `<div class="row"><h2>Choose an AI tutor</h2><div class="grow"></div>${small("close", "x", "Close")}</div>${tutors.map((t) => action("new/" + t, tutorBadge(t) + `<span>${meta[t][0]} · ${state.tutors[t]}</span>${icon("chevron-right", 16)}`, "", "pick")).join("")}`;
  modal.showModal();
}
function settings() {
  const p = state.profile;
  const area = (label, name, max) =>
    `<label>${label}<textarea name="${name}" maxlength="${max}" rows="3">${esc(p[name])}</textarea></label>`;
  main.innerHTML =
    heading("Settings", "CMA Intermediate · Syllabus 2022 · Group I · First attempt · Postal coaching") +
    `
 <form id="profile"><section class="card stack">
 <div class="row"><h2>Local AI</h2><div class="grow"></div>${action("refresh", "Refresh", "refresh-cw", "outline")}</div>
 <div id="modelSettings"></div>
 <div class="pair">${num("Context length (tokens)", "context", p.context, 8192, 2048)}${num("Response length (tokens)", "length", p.length, 2048, 64)}</div>
 <small>For 8 GB RAM, try 2,048–4,096 context and 256–512 output tokens. Keep output within one third of context. Local answers may contain mistakes. Verify against official sources.</small>
 <details><summary>Set up Ollama on Windows</summary><p>Install Ollama for Windows from ollama.com/download/windows and start the app. In Terminal, run <code>ollama pull qwen2.5:1.5b</code> to download a small local model. Refresh, select it and save settings. Initial downloads require internet. No automatic downloads.</p></details>
 <button class="btn">Save settings</button>
 </section><section class="card stack"><h2>Student profile</h2>
 <div class="pair">${textField("Your name", "name", p.name, 40, "text", "required")}${textField("Target examination", "exam", p.exam, 40, "text", "required")}
 ${choose("Teaching language", "language", ["Simple English", "Tamil", "Tanglish"], p.language)}${num("Usual study minutes", "available", p.available, 1440)}</div>
 ${textField("Work schedule", "schedule", p.schedule, 300)}${area("Study preferences", "preferences", 500)}${area("Learning progress you’ve observed", "progress", 1000)}${area("Academic notes approved for all tutors", "notes", 2000)}
 <small>Only text you save here becomes shared profile memory. Tutors use excerpts of this profile and their own recent conversation.</small>
 <button class="btn">Save settings</button></section></form>`;
  models();
}
function models() {
  if (!$("#modelSettings")) return;
  const m = state.profile.model,
    options = ["", ...statusAI.models];
  if (m && !options.includes(m)) options.push(m);
  $("#modelSettings").innerHTML =
    `<p class="notice">${esc(statusAI.error || "Ollama connected · " + statusAI.models.length + " local model(s)")}</p>` +
    choose(
      "Shared local model",
      "model",
      options,
      m,
      options.map((x) =>
        !x ? "Select an installed model" : x + (statusAI.models.includes(x) ? "" : " (unavailable)"),
      ),
    );
}
async function detect() {
  statusAI = await api("ollama");
  chrome();
  models();
  if ($("#aiStatus")) $("#aiStatus").innerHTML = aiStatus();
}
function aiStatus() {
  return statusAI.models.includes(state.profile.model)
    ? `<small>${esc(state.profile.model)} · Local AI</small>`
    : action(
        "settings",
        esc(statusAI.error || "Choose a local model in Settings") + " " + icon("chevron-right", 14),
        "",
        "link",
      );
}
function math(node) {
  renderMathInElement(node, {
    delimiters: [
      { left: "$$", right: "$$", display: true },
      { left: "$", right: "$", display: false },
      { left: "\\(", right: "\\)", display: false },
      { left: "\\[", right: "\\]", display: true },
    ],
    trust: false,
    throwOnError: false,
    maxExpand: 300,
    maxSize: 10,
  });
}
function markdown(text) {
  const raw = marked.parse(text, { breaks: true });
  return DOMPurify.sanitize(raw, {
    ALLOWED_TAGS: [
      "p",
      "em",
      "strong",
      "del",
      "h1",
      "h2",
      "h3",
      "h4",
      "hr",
      "br",
      "ul",
      "ol",
      "li",
      "blockquote",
      "code",
      "pre",
      "table",
      "thead",
      "tbody",
      "th",
      "tr",
      "td",
    ],
    ALLOWED_ATTR: [],
  });
}
const refs = (sources) =>
  sources?.length
    ? `<details class="sources"><summary>Reference excerpts · ${sources.map((s) => esc(s.name) + " · PDF page " + s.page).join(" | ")}</summary><small>Retrieved for this answer. Check each claim against the text. PDF pages may differ from printed pages.</small>${sources.map((s) => `<p><b>${esc(s.name)} · PDF page ${s.page}</b><br>${esc(s.excerpt)}</p>`).join("")}</details>`
    : "";
function bubble(m) {
  return m.role === "user"
    ? `<div class="user">${esc(m.content)}</div>`
    : `<article>${tutorBadge(chat.tutor)}<div><strong>${state.tutors[chat.tutor]} · AI</strong>${m.warning ? `<p class="notice">${esc(m.warning)}</p>` : ""}<div class="markdown">${markdown(m.content)}</div>${refs(m.sources)}</div></article>`;
}
function conversation() {
  const t = chat.tutor;
  main.innerHTML = `<div class="row chatHead">${tutorBadge(t)}<div><strong>${state.tutors[t]}</strong><div id="aiStatus">${aiStatus()}</div></div><div class="grow"></div>${small("new", "plus", "Choose tutor for new chat")}</div>
 <div id="thread">${chat.messages.length ? chat.messages.map(bubble).join("") : `<div class="welcome">${tutorBadge(t)}<h1>${state.tutors[t]}</h1><p>${t === "mentor" ? "AI planning and academic guidance" : "AI professor · " + meta[t][0]} · ${esc(state.profile.language)}</p>${action("suggest", esc(meta[t][3]) + icon("arrow-up-right"), "", "outline")}</div>`}</div>
 <form id="composer"><div class="write">${small("calc", "calculator", "Check arithmetic")}<textarea placeholder="Ask your tutor…" aria-label="Your message" rows="2" required maxlength="6000"></textarea><button class="btn" aria-label="Send message">${icon("arrow-up")}</button></div>
 <small>AI can make mistakes. Verify calculations and current provisions.${t === "DITX" ? " June 2027 amendments are unverified." : ""}</small></form>`;
  all(".markdown").forEach(math);
  bottom();
}
function bottom() {
  const t = $("#thread");
  if (t) t.scrollTop = t.scrollHeight;
}
async function send() {
  const box = $("#composer textarea"),
    value = box.value.trim();
  if (!value) return;
  if (pending) return notify("Wait for the current tutor to finish.", true);
  const active = chat;
  pending = true;
  box.disabled = true;
  $("#composer button").disabled = true;
  $(".welcome")?.remove();
  $("#thread").insertAdjacentHTML(
    "beforeend",
    bubble({ role: "user", content: value }) +
      '<article id="stream"><span class="pulse">Waiting for local model…</span></article>',
  );
  bottom();
  try {
    const response = await api("chats/" + active.id, { content: value }, "POST", true);
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = "",
      text = "",
      done = false;
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      buffer += part.value;
      const lines = buffer.split("\n");
      buffer = lines.pop();
      for (const line of lines) {
        const item = JSON.parse(line);
        if (item.error) throw Error(item.error);
        if (item.warning && $("#stream"))
          $("#stream").insertAdjacentHTML("beforebegin", `<p class="notice">${esc(item.warning)}</p>`);
        if (item.delta) {
          text += item.delta;
          if ($("#stream")) {
            $("#stream").textContent = text.replace(
              /\b(?:pdf\s*)?(?:pages?|pp?\.?)\s*[:#-]?\s*\d+(?:[-–]\d+)?|\S+\.pdf\b|\[\d+\]/gi,
              "[unverified reference removed]",
            );
            bottom();
          }
        }
        if (item.done) done = true;
      }
    }
    if (!done) throw Error("Incomplete response. Please retry.");
    if (chat?.id === active.id) await render();
    else {
      state.chats = (await api("state")).chats;
      chrome();
    }
  } catch (e) {
    if (chat?.id === active.id) {
      conversation();
      $("#composer textarea").value = value;
    }
    error(e);
  } finally {
    pending = false;
  }
}
function planner() {
  const d = plan?.inputs || {
    dayType: "Working day",
    shift: "Rotating",
    hours: 8,
    sleep: 7,
    energy: "Normal",
    load: "Normal",
    available: state.profile.available,
  };
  main.innerHTML =
    heading(
      "Study planner",
      "Plan for your actual shift. A missed target never increases tomorrow’s workload.",
    ) +
    `
 <div class="columns top"><form class="card stack" id="planner">
 <h2>Daily check-in</h2>
 <div class="pair">
 ${textField("Date", "day", day, 10, "date", "required")}
 ${choose("Day type", "dayType", ["Working day", "Holiday"], d.dayType)}
 ${choose("Shift", "shift", ["Day", "Evening", "Night", "Rotating"], d.shift)}
 ${num("Office hours", "hours", d.hours)}
 ${num("Hours of sleep", "sleep", d.sleep)}
 ${choose("Energy", "energy", ["Exhausted", "Low", "Normal", "High"], d.energy)}
 ${choose("Office workload", "load", ["Light", "Normal", "Heavy"], d.load)}
 ${num("Available minutes", "available", d.available, 1440)}
 </div><button class="btn">${icon("sparkles")} ${plan ? "Regenerate plan" : "Generate plan"}</button></form>
 <section class="card stack"><h2>${dateLabel(day)}</h2><p>${esc(plan?.reason || "Generate a plan or add your own study blocks.")}</p>
 <form class="stack" id="blocks"><div id="tasks">${(plan?.tasks || []).map(taskForm).join("")}</div>
 ${action("add", "Add study block", "plus", "outline")}
 <small>Check completed blocks and save changes. Save an empty plan for a rest day.</small>
 <button class="btn">Save changes</button></form></section></div>`;
  blockLimit();
}
function taskForm(t) {
  return `<fieldset>${paperSelect(t.subject)}${textField("Study task", "task", t.task, 200, "text", "required")}${num("Minutes", "minutes", t.minutes, 1440, 1)}
 <div class="row"><label class="row"><input type="checkbox" name="done" ${t.done ? "checked" : ""}>Completed</label><div class="grow"></div>${small("remove", "trash-2", "Remove block")}</div></fieldset>`;
}
function blockLimit() {
  $('[data-do="add"]').hidden = all("fieldset").length >= 2;
}
async function savePlan(generate) {
  if (!$("#planner").reportValidity()) return;
  if (generate && plan && !confirm("Replace the saved plan and completion checks for this date?")) return;
  const tasks = all("fieldset").map((f) => ({
    subject: f.elements.subject.value,
    task: f.elements.task.value,
    minutes: +f.elements.minutes.value,
    done: f.elements.done.checked,
  }));
  plan = (await api("plan", { ...formData($("#planner")), generate, tasks })).plan;
  day = plan.day;
  planner();
  notify("Plan saved");
}
function library() {
  main.innerHTML =
    heading(
      "Document library",
      "Import searchable PDFs. Retrieval and page indexing stay on your computer.",
    ) +
    `
 <section class="card stack"><h2>Import a PDF</h2>
 <form id="upload" class="upload">${paperSelect("BLE")}<div id="kind"></div><label>PDF file · up to 128 MB<input name="pdf" type="file" required accept=".pdf,application/pdf"></label><button class="btn">${icon("upload")}Import</button></form>
 <small>Choose a syllabus for each paper. For Paper 7, import the two study books separately as Direct Taxation and Indirect Taxation.</small></section>
 <section class="card stack"><h2>Search pages</h2>
 <form id="search" class="row">${paperSelect("", true)}${textField("Keywords", "q", "", 500, "search", "required")}<button class="btn">${icon("search")}Search</button></form>
 <div id="results"></div></section><section class="card stack"><h2>Imported PDFs (${state.documents.length})</h2>
 ${state.documents.map((d) => `<div class="row doc">${badge("file-text", "mint")}<div class="grow"><strong>${esc(d.name)}</strong><small>${d.subject} · ${d.kind} · ${d.indexed} of ${d.pages} pages indexed</small></div>${small("index/" + d.id, "refresh-cw", "Re-index PDF")}${small("delete/" + d.id, "trash-2", "Delete PDF")}</div>`).join("") || "<p>No documents imported yet.</p>"}</section>`;
  kinds();
}
function kinds() {
  $("#kind").innerHTML = choose(
    "Document type",
    "kind",
    [
      "Syllabus",
      "Study material",
      ...($("#upload select").value === "DITX" ? ["Direct Taxation", "Indirect Taxation"] : []),
    ],
    "Syllabus",
  );
}
const clock = (seconds) =>
  [Math.floor(seconds / 60), Math.floor(seconds % 60)].map((x) => String(x).padStart(2, "0")).join(":");
function reminder(text) {
  notify(text);
  if (localStorage.remind === "yes" && window.Notification?.permission === "granted") {
    try {
      new Notification("CMA ACADEMIA", { body: text });
    } catch {}
  }
}
function tick() {
  if (!state) return;
  const s = state.timer;
  const elapsed = s?.running ? (Date.now() - tickAt) / 1000 : 0;
  const left = s ? Math.max(0, Math.ceil(s.minutes * 60 - s.seconds - elapsed)) : draftTimer * 60;
  if ($("#count")) {
    $("#count").textContent = clock(left);
    $(".ring").style.setProperty("--pct", 100 * (1 - left / ((s?.minutes || draftTimer || 1) * 60)) + "%");
  }
  if (!s) return;
  $("#mini").textContent = clock(left);
  if ($("#actual")) {
    $("#actual").textContent = fmt(state.seconds + elapsed);
    $("#time" + s.subject).textContent = fmt(state.subjects[s.subject] + elapsed);
    const bar = $("#bar" + s.subject);
    bar.max = Math.max(bar.max, state.seconds + elapsed);
    bar.value = state.subjects[s.subject] + elapsed;
  }
  if (
    left > 0 &&
    state.target &&
    state.seconds + elapsed >= state.target * 60 &&
    localStorage.hit !== state.day
  ) {
    localStorage.hit = state.day;
    reminder("Daily study target reached. Well done!");
  }
  if (s.running && left === 0 && !finishing) {
    finishing = true;
    syncTimer(true)
      .catch(error)
      .finally(() => (finishing = false));
  }
}
let finishing = false;
async function syncTimer(finished = false) {
  const old = state.timer,
    previousDay = state.day,
    next = await api("state");
  if (
    old?.running &&
    !next.timer &&
    (finished || old.seconds + (Date.now() - tickAt) / 1000 >= old.minutes * 60 - 0.2)
  ) {
    const hit = next.target && next.seconds >= next.target * 60 && localStorage.hit !== next.day;
    if (hit) localStorage.hit = next.day;
    reminder((hit ? "Daily study target reached! " : "") + "Session complete. Time for a break.");
  }
  state = next;
  tickAt = Date.now();
  if (
    previousDay !== state.day ||
    finished ||
    old?.id !== next.timer?.id ||
    old?.running !== next.timer?.running
  ) {
    chrome();
    if (route === "timer") await timer();
    if (route === "dashboard") dashboard();
  }
}
async function timer() {
  const s = state.timer;
  if (s) {
    draftPaper = s.subject;
    draftTimer = s.minutes;
  }
  main.innerHTML =
    heading("Study timer", "Only running time counts. Pause before stepping away.") +
    `
 <div class="columns top"><section class="card stack center">
 <div class="ring"><div><b id="count">${clock(draftTimer * 60)}</b><span>${s ? (s.running ? "Studying" : "Paused") : "Ready to focus"}</span></div></div>
 ${
   s
     ? `<strong>${state.tutors[s.subject]} · ${s.minutes} min</strong><div class="row">${action(s.running ? "pause" : "resume", s.running ? "Pause" : "Resume", s.running ? "pause" : "play")}${action("end", "End session", "square", "outline")}</div>`
     : `
 <form class="stack" id="start">${paperSelect(draftPaper)}
 <div class="row presets">${[25, 45, 60, 90].map((m) => action("preset/" + m, m + " min", "", "outline " + (m === draftTimer ? "on" : ""))).join("")}</div>
 ${num("Custom duration (minutes)", "minutes", draftTimer, 240, 1)}
 <button class="btn">${icon("play")}Start session</button></form>`
 }
 ${action("bell", localStorage.remind === "yes" ? "Disable browser reminders" : "Enable browser reminders", "bell", "link")}
 <small>Keep this page open for break and daily target reminders. A running timer continues until its preset end even if you close the page.</small></section>
 <section class="card stack"><h2>Session history</h2><div id="sessions">Loading…</div></section></div>`;
  tick();
  const data = await api("sessions");
  if ($("#sessions"))
    $("#sessions").innerHTML =
      data.sessions
        .map(
          (x) =>
            `<div class="row doc"><b>${x.subject}</b><div class="grow">${new Date(x.ended * 1000).toLocaleString()}<small>${x.seconds >= x.minutes * 60 - 0.01 ? "Completed" : "Ended early"} · ${x.minutes} min preset</small></div>${clock(x.seconds)}</div>`,
        )
        .join("") || "<p>No study sessions yet.</p>";
}
async function timerAction(action, data = {}) {
  await api("timer", { action, id: state.timer?.id, ...data });
  await render();
}
async function go(id, button) {
  const [key, v] = id.split("/");
  if (key === "menu") {
    document.body.classList.toggle(innerWidth <= 840 ? "open" : "collapsed");
    return;
  }
  if (key === "theme") {
    document.documentElement.dataset.theme = localStorage.theme =
      document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    chrome();
    return;
  }
  if (key === "close") {
    modal.close();
    return;
  }
  if (key === "new") {
    if (!v) return newDialog();
    const c = await api("chats", { tutor: v });
    modal.close();
    location.hash = "chat/" + c.id;
    return;
  }
  if (key in pages || key === "chat") {
    document.body.classList.remove("open");
    if (location.hash === "#" + id) await render();
    else location.hash = id;
    return;
  }
  if (key === "calc") {
    modal.innerHTML = `<div class="row"><h2>Check arithmetic</h2><div class="grow"></div>${small("close", "x", "Close")}</div>
 <form class="stack" id="calculate"><p>Use + − * / and parentheses. For 18% of 500 enter 500 * 18 / 100.</p>
 ${textField("Expression", "expression", "", 160, "text", "required")}<button class="btn">Calculate</button>
 <output></output><small>Local decimal calculation · 28 significant digits</small></form>`;
    modal.showModal();
    $("#calculate input").focus();
  }
  if (key === "suggest") {
    $("#composer textarea").value = meta[chat.tutor][3];
    $("#composer textarea").focus();
  }
  if (key === "refresh") {
    await detect();
    notify(statusAI.error || "Local model list updated");
  }
  if (key === "add") {
    $("#tasks").insertAdjacentHTML("beforeend", taskForm({ subject: "BLE", task: "", minutes: 25 }));
    blockLimit();
  }
  if (key === "remove") {
    button.closest("fieldset").remove();
    blockLimit();
  }
  if (key === "delete" || key === "index") {
    if (
      key === "delete" &&
      !confirm("Delete this local PDF copy and its index? Existing chat excerpts will remain.")
    )
      return;
    await api("documents/" + v, null, key === "delete" ? "DELETE" : "POST");
    await render();
    notify(key === "delete" ? "Document deleted" : "Index rebuilt");
  }
  if (key === "preset") {
    draftTimer = +v;
    $("#start input").value = v;
    $("#start input").dispatchEvent(new Event("input", { bubbles: true }));
  }
  if (["end", "resume", "pause"].includes(key)) await timerAction(key);
  if (key === "bell") {
    if (localStorage.remind === "yes") localStorage.remind = "no";
    else if (!window.Notification || (await Notification.requestPermission()) !== "granted")
      return notify("Browser permission unavailable. In-app reminders remain on.", true);
    else localStorage.remind = "yes";
    button.innerHTML =
      icon("bell") +
      (localStorage.remind === "yes" ? "Disable browser reminders" : "Enable browser reminders");
  }
}
async function submit(f) {
  if (f.id === "composer") return send();
  if (f.id === "calculate") {
    try {
      f.querySelector("output").textContent = "= " + (await api("calculate", formData(f))).result;
    } catch (e) {
      f.querySelector("output").textContent = e.message;
    }
  }
  if (f.id === "profile") {
    await api("profile", formData(f));
    await render();
    notify("Settings saved");
  }
  if (f.id === "planner" || f.id === "blocks") return savePlan(f.id === "planner");
  if (f.id === "start") {
    const d = formData(f);
    draftPaper = d.subject;
    await timerAction("start", d);
  }
  if (f.id === "upload") {
    await api("documents", new FormData(f));
    await render();
    notify("PDF indexed locally");
  }
  if (f.id === "search") {
    const data = await api("search?" + new URLSearchParams(new FormData(f)));
    $("#results").innerHTML =
      data.results
        .map(
          (s) =>
            `<p><strong>${esc(s.name)} · ${s.subject} · PDF page ${s.page}</strong><br>${esc(s.excerpt)}</p>`,
        )
        .join("") || "No matching pages. Try fewer keywords.";
  }
}
async function change(e) {
  const el = e.target;
  if (el.matches("#upload [name=subject]")) kinds();
  if (el.matches("#planner [name=day]") && el.value) {
    day = el.value;
    plan = (await api("plan?day=" + day)).plan;
    planner();
  }
  if (el.hasAttribute("data-task")) {
    const p = structuredClone(state.plan);
    p.tasks[+el.dataset.task].done = el.checked;
    try {
      state.plan = (await api("plan", { day: p.day, ...p.inputs, tasks: p.tasks })).plan;
    } catch (err) {
      el.checked = !el.checked;
      throw err;
    }
  }
}
async function busy(el, fn) {
  if (!el) return;
  el.disabled = true;
  el.classList.add("busy");
  try {
    await fn();
  } catch (e) {
    error(e);
  } finally {
    el.disabled = false;
    el.classList.remove("busy");
  }
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-do]");
  if (b) busy(b, () => go(b.dataset.do, b));
});
document.addEventListener("input", (e) => {
  if (e.target.matches("#start input")) {
    draftTimer = Math.min(240, Math.max(1, +e.target.value));
    all(".presets button").forEach((b) =>
      b.classList.toggle("on", +b.dataset.do.split("/")[1] === draftTimer),
    );
    tick();
  }
});
document.addEventListener("change", (e) => change(e).catch(error));
document.addEventListener("submit", (e) => {
  e.preventDefault();
  busy(e.submitter || e.target.querySelector("button:not([type=button])"), () => submit(e.target));
});
document.addEventListener("keydown", (e) => {
  if (e.target.matches("#composer textarea") && e.key === "Enter" && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    $("#composer").requestSubmit();
  }
  if (e.key === "Escape") document.body.classList.remove("open");
});
let revision = 0;
async function render() {
  const current = ++revision;
  const [where, id] = location.hash.slice(1).split("/");
  const next = await api("state");
  const active = where === "chat" && next.chats.some((c) => c.id === +id) ? await api("chats/" + id) : null;
  if (current !== revision) return;
  state = next;
  tickAt = Date.now();
  chat = active;
  route = chat ? "chat" : Object.hasOwn(pages, where) ? where : "dashboard";
  document.body.classList.remove("open");
  chrome();
  main.className = route;
  if (route === "planner") {
    day = state.day;
    plan = state.plan;
  }
  await { dashboard, tutors: tutorPage, planner, timer, library, settings, chat: conversation }[route]();
  window.scrollTo(0, 0);
  tick();
}
window.addEventListener("hashchange", () => render().catch(error));
setInterval(tick, 500);
setInterval(() => {
  if (state && !finishing) syncTimer().catch(error);
}, 30000);
setInterval(() => {
  if (state && !pending && route !== "settings") detect().catch(error);
}, 60000);
render().then(detect).catch(error);
