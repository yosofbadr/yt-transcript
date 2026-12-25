// The look of the button and the panel. It goes into the shadow root, so YouTube's styles and these do not mix.

// YouTube's top bar is this tall. The panel starts below it.
const TOP_BAR = 56;
// Above the page and its top bar, below YouTube's own menus, which open over the panel's corner.
const LAYER = 2100;

export const styles = `
:host {
  all: initial;
}
[hidden] {
  display: none !important;
}
.ui {
  --background: #fff;
  --text: #0f0f0f;
  --muted: #606060;
  --border: rgba(0, 0, 0, 0.12);
  --hover: rgba(0, 0, 0, 0.06);
  --accent: #065fd4;
  --current: rgba(6, 95, 212, 0.1);
  --mark: #ffe27a;
  color-scheme: light;
  color: var(--text);
  font: 14px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
}
.ui.dark {
  --background: #0f0f0f;
  --text: #f1f1f1;
  --muted: #aaa;
  --border: rgba(255, 255, 255, 0.16);
  --hover: rgba(255, 255, 255, 0.1);
  --accent: #3ea6ff;
  --current: rgba(62, 166, 255, 0.18);
  --mark: #7a5a00;
  color-scheme: dark;
}
* {
  box-sizing: border-box;
}
button,
input,
select {
  margin: 0;
  color: inherit;
  font: inherit;
}
button {
  cursor: pointer;
}
:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}
.label {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

.tab {
  position: fixed;
  z-index: ${LAYER};
  top: 50%;
  right: 0;
  transform: translateY(-50%);
  padding: 12px 5px;
  border: 1px solid var(--border);
  border-right: 0;
  border-radius: 8px 0 0 8px;
  background: var(--background);
  font-size: 12px;
  writing-mode: vertical-rl;
}
.tab:hover {
  color: var(--accent);
}

.panel {
  position: fixed;
  z-index: ${LAYER};
  top: ${TOP_BAR}px;
  right: 0;
  bottom: 0;
  display: flex;
  flex-direction: column;
  width: 380px;
  border-left: 1px solid var(--border);
  background: var(--background);
}
@media (max-width: 699px) {
  .panel {
    width: 100%;
    border-left: 0;
  }
}

.head,
.tools,
.actions {
  display: flex;
  flex: none;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
}
.head {
  padding-right: 8px;
}
h2 {
  flex: 1;
  margin: 0;
  font-size: 16px;
  font-weight: 600;
}
.field {
  display: flex;
  flex: 1;
  min-width: 0;
}
input,
select {
  width: 100%;
  height: 32px;
  padding: 0 8px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--background);
}
.field.language {
  flex: 0 1 150px;
}
.button {
  height: 32px;
  padding: 0 10px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: none;
  white-space: nowrap;
}
.button:hover:not(:disabled) {
  background: var(--hover);
}
.button:disabled {
  color: var(--muted);
  cursor: default;
  opacity: 0.6;
}
.close {
  width: 32px;
  padding: 0;
  border-color: transparent;
  font-size: 20px;
  line-height: 1;
}

.note {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 0 12px;
  color: var(--muted);
}
.note p {
  margin: 0;
  padding: 4px 0 8px;
}
.note p:empty {
  display: none;
}

.body {
  position: relative;
  display: flex;
  flex: 1;
  min-height: 0;
  border-top: 1px solid var(--border);
}
.lines {
  position: relative;
  flex: 1;
  margin: 0;
  padding: 4px 4px 8px;
  overflow-y: auto;
  list-style: none;
}
.chapter h3 {
  margin: 0;
  padding: 16px 8px 4px;
  font-size: 14px;
  font-weight: 600;
  overflow-wrap: anywhere;
}
.chapter:first-child h3 {
  padding-top: 8px;
}
.line {
  display: flex;
  gap: 12px;
  width: 100%;
  padding: 6px 8px;
  border: 0;
  border-radius: 8px;
  background: none;
  text-align: start;
}
.line:hover {
  background: var(--hover);
}
.line[aria-current] {
  background: var(--current);
}
.time {
  flex: none;
  min-width: 36px;
  color: var(--accent);
  font-variant-numeric: tabular-nums;
}
.text {
  min-width: 0;
  overflow-wrap: anywhere;
}
mark {
  border-radius: 3px;
  background: var(--mark);
  color: inherit;
}

.follow,
.follow:hover:not(:disabled) {
  position: absolute;
  right: 50%;
  bottom: 12px;
  transform: translateX(50%);
  background: var(--background);
  box-shadow: 0 1px 6px rgba(0, 0, 0, 0.25);
}
.follow:hover {
  color: var(--accent);
}
.actions {
  flex-wrap: wrap;
  border-top: 1px solid var(--border);
}
`;
