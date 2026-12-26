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
