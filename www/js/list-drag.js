// Drag and drop for a simple list (e.g. the session cards).
// Works with mouse, touch and pen. Grab an item at its ⠿ handle; a line shows where it lands.
//
// startListDrag(event, item, list, onDrop)
//   event   the "pointerdown" event of the handle
//   item    the <li> being dragged
//   list    the <ul>/<ol> that holds the items (items have a data-session-id)
//   onDrop(from, to)  called with the old and the new position (0 = first),
//                     only when the position really changes

export function startListDrag(event, item, list, onDrop) {
  if (event.button !== 0) return; // only the main mouse button
  event.preventDefault();
  const handle = event.currentTarget;
  try { handle.setPointerCapture(event.pointerId); } catch { /* not possible for this pointer */ }

  const items = () => [...list.children].filter((child) => child.dataset.sessionId);
  const from = items().indexOf(item);
  const line = document.getElementById("drop-indicator");
  let y = event.clientY;
  let target = null; // position before which the item would be put

  item.classList.add("dragging");
  document.body.classList.add("is-dragging");

  function update() {
    const all = items();
    target = all.findIndex((el) => {
      const r = el.getBoundingClientRect();
      return y < r.top + r.height / 2;
    });
    if (target === -1) target = all.length;

    // draw the line between two items (or below the last one)
    const top =
      target < all.length
        ? all[target].getBoundingClientRect().top - 6
        : all[all.length - 1].getBoundingClientRect().bottom + 6;
    const listRect = list.getBoundingClientRect();
    line.hidden = false;
    line.style.top = `${top}px`;
    line.style.left = `${listRect.left}px`;
    line.style.width = `${listRect.width}px`;
  }

  // scroll the page when the pointer is near the top or bottom edge
  function autoScroll() {
    const edge = 80;
    let speed = 0;
    if (y < edge) speed = -Math.ceil((edge - y) / 6);
    else if (y > window.innerHeight - edge) speed = Math.ceil((y - (window.innerHeight - edge)) / 6);
    if (speed !== 0) {
      window.scrollBy(0, speed);
      update();
    }
  }

  const onMove = (e) => {
    y = e.clientY;
    update();
  };
  const onUp = () => end(true);
  const onCancel = () => end(false);
  const onKey = (e) => { if (e.key === "Escape") end(false); };
  const scrollTimer = setInterval(autoScroll, 16);

  handle.addEventListener("pointermove", onMove);
  handle.addEventListener("pointerup", onUp);
  handle.addEventListener("pointercancel", onCancel);
  document.addEventListener("keydown", onKey);
  update();

  function end(drop) {
    clearInterval(scrollTimer);
    handle.removeEventListener("pointermove", onMove);
    handle.removeEventListener("pointerup", onUp);
    handle.removeEventListener("pointercancel", onCancel);
    document.removeEventListener("keydown", onKey);
    item.classList.remove("dragging");
    document.body.classList.remove("is-dragging");
    line.hidden = true;

    if (!drop || target === null) return;
    // the item itself is still in the list, so positions after it shift by one
    const to = target > from ? target - 1 : target;
    if (to !== from) onDrop(from, to);
  }
}
