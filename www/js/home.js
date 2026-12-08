// The home page: big buttons to start today's sessions and the open sessions of this week
// (from the active training plans), and the main menu (Sessions, Training plan, Calendar).

import { getDueSessions } from "./plan.js";
import { startSession } from "./run-screen.js";
import { describeItems } from "./session-code.js";

const $ = (id) => document.getElementById(id);

// A big button that starts a session right away.
// detail: extra text, e.g. "18:00" or "1 of 2 left"
function startButton(session, plan, detail) {
  const li = document.createElement("li");
  const button = document.createElement("button");
  button.type = "button";
  button.className = "start-tile";

  const name = document.createElement("span");
  name.className = "start-tile-name";
  name.textContent = "▶ " + session.name;

  const details = document.createElement("span");
  details.className = "start-tile-details";
  details.textContent = [detail, describeItems(session.items, session.id), plan.name].filter(Boolean).join(" · ");

  button.append(name, details);
  button.setAttribute("aria-label", `Start ${session.name}${detail ? ", " + detail : ""}`);
  // afterwards: draw the home page again (the session may be done now)
  button.addEventListener("click", () =>
    startSession(session, async () => {
      await renderHome();
      $("today-title").focus();
    })
  );
  li.append(button);
  return li;
}

// A session that is already done today (no button)
function doneLine(session, time) {
  const li = document.createElement("li");
  li.className = "done-line";
  li.textContent = `✓ ${session.name}${time ? " · " + time : ""} – done`;
  return li;
}

function hint(text, linkText, href) {
  const li = document.createElement("li");
  li.className = "empty-hint";
  li.append(text);
  if (linkText) {
    const link = document.createElement("a");
    link.href = href;
    link.textContent = linkText;
    li.append(" ", link);
  }
  return li;
}

export async function renderHome() {
  const now = new Date();
  $("today-date").textContent = now.toLocaleDateString(undefined, {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  const { plansExist, hasPlan, today, week } = await getDueSessions(now);
  const todayList = $("today-list");
  const weekList = $("week-list");
  todayList.innerHTML = "";
  weekList.innerHTML = "";

  if (!hasPlan) {
    todayList.append(
      plansExist
        ? hint("No training plan is active.", "Activate a plan", "#/plan")
        : hint("No training plan yet.", "Create a training plan", "#/plan"),
      hint("Or start any session from the", "Sessions page", "#/sessions")
    );
    weekList.closest("section").hidden = true;
    return;
  }

  // Today: planned for today (open ones as buttons, done ones with a ✓)
  if (today.length === 0) todayList.append(hint("Nothing planned for today. Enjoy your rest day!"));
  for (const { session, plan, time, done } of today) {
    todayList.append(done ? doneLine(session, time) : startButton(session, plan, time));
  }

  // This week: missed fixed sessions and open flexible sessions
  weekList.closest("section").hidden = false;
  if (week.length === 0) weekList.append(hint("Nothing else open right now."));
  for (const item of week) {
    const detail = item.missedDay
      ? `missed on ${item.missedDay}`
      : `${item.open} of ${item.count} left`;
    weekList.append(startButton(item.session, item.plan, detail));
  }
}
