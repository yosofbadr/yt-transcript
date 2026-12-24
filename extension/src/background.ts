// The toolbar button asks the page in the tab to show or hide the panel.
// The click hands over the tab, so this needs no permission.
import { TOGGLE } from "./message.ts";

chrome.action.onClicked.addListener((tab) => {
  if (tab.id === undefined) return;
  // A tab that is not YouTube has no one listening, so the message fails there. Nothing to do about it.
  chrome.tabs.sendMessage(tab.id, TOGGLE).catch(() => {});
});
