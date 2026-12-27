// Flags a native file drag that started inside the app (file bubbles, storage
// rows). While true, the chat's drop zone must ignore drag/drop events so a
// file can't be dragged out of a bubble and dropped back into the same chat.
let active = false;

export function beginDragOut() {
  active = true;
}

export function endDragOut() {
  active = false;
}

export function isDragOut() {
  return active;
}

// Safety net: if a drag-out ever ends inside the window without a drop event,
// the flag would stay stuck. Any fresh press ends it — drags can't start
// without releasing the previous button first.
if (typeof document !== "undefined") {
  document.addEventListener("pointerdown", () => endDragOut(), true);
  document.addEventListener("dragend", () => endDragOut(), true);
}
