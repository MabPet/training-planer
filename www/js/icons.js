// Small line icons (SVG) for buttons, in the same style as the menu and top bar icons.
//
// Why not emoji like 🗑 or ✎? Every device draws emoji differently (on Android
// they are big and coloured), so they do not fit the design. These SVGs look the same
// everywhere and take the text colour (light / dark theme, red Delete button).

const PATHS = {
  // a pencil
  edit: "M4 20l1-4L16 5l3 3L8 19l-4 1z M14 7l3 3",
  // two sheets on top of each other
  copy: "M9 9h11v11H9z M5 15H4V4h11v1",
  // a bin with a lid
  delete: "M4 7h16 M10 7V4h4v3 M6 7l1 13h10l1-13 M10 11v6 M14 11v6",
};

export function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", "button-icon");
  svg.setAttribute("aria-hidden", "true"); // the button has its own label
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", PATHS[name]);
  svg.append(path);
  return svg;
}

// Puts an icon and a text into a button, e.g. iconText(button, "edit", "Edit")
export function iconText(button, name, text) {
  const label = document.createElement("span");
  label.className = "button-text"; // can be hidden on small screens (see style.css)
  label.textContent = text;
  button.replaceChildren(icon(name), label);
  button.title = text; // tooltip, useful when only the icon is shown
}
