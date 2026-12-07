const STORAGE_KEY = "daymark-tasks-v1";
const statuses = [
  { id: "queue", label: "In queue" },
  { id: "progress", label: "In progress" },
  { id: "testing", label: "Testing" },
  { id: "done", label: "Done" },
];
const priorities = {
  low: { label: "Low", rank: 1 },
  medium: { label: "Medium", rank: 2 },
  high: { label: "High", rank: 3 },
};
const demoTaskIds = new Set(["sample-1", "sample-2", "sample-3", "sample-4"]);

const elements = {
  board: document.querySelector(".board"),
  dialog: document.querySelector("#task-dialog"),
  form: document.querySelector("#task-form"),
  title: document.querySelector("#task-title"),
  description: document.querySelector("#task-description"),
  notes: document.querySelector("#task-notes"),
  status: document.querySelector("#task-status"),
  priority: document.querySelector("#task-priority"),
  id: document.querySelector("#task-id"),
  kind: document.querySelector("#task-kind"),
  imageInput: document.querySelector("#task-image"),
  imagePreview: document.querySelector("#image-preview"),
  imagePreviewWrap: document.querySelector("#image-preview-wrap"),
  error: document.querySelector("#form-error"),
  toast: document.querySelector("#toast"),
  search: document.querySelector("#task-search"),
};

let tasks = loadTasks();
let draftImage = null;
let toastTimer;

function loadTasks() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === null) return [];
    const parsed = JSON.parse(saved);
    if (!Array.isArray(parsed)) throw new Error("Saved tasks are not a list.");
    const loadedTasks = parsed.filter((task) =>
      task && typeof task.id === "string" && typeof task.title === "string" &&
      !demoTaskIds.has(task.id) &&
      statuses.some((status) => status.id === task.status) &&
      Object.prototype.hasOwnProperty.call(priorities, task.priority)
    ).map((task) => ({
      ...task,
      kind: task.kind === "regular" || task.repeatDaily === true ? "regular" : "board",
    }));
    if (loadedTasks.length !== parsed.length) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(loadedTasks));
    }
    return loadedTasks;
  } catch (error) {
    console.error("Could not load saved tasks.", error);
    window.setTimeout(() => showToast("Saved tasks could not be loaded. The board is empty."), 0);
    return [];
  }
}

function saveTasks(nextTasks) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(nextTasks));
    tasks = nextTasks;
    render();
    return true;
  } catch (error) {
    console.error("Could not save tasks.", error);
    showToast("Could not save changes. Your browser storage may be full.");
    return false;
  }
}

function createElement(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function localDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function addMeta(container, symbol, label) {
  const item = createElement("span", "card-meta");
  item.append(createElement("span", "meta-icon", symbol), document.createTextNode(label));
  container.append(item);
}

function renderCard(task) {
  const card = createElement("article", `task-card priority-${task.priority}`);
  card.draggable = true;
  card.dataset.taskId = task.id;

  const content = createElement("div", "card-content");
  const topline = createElement("div", "card-topline");
  const priorityTag = createElement("span", "priority-tag");
  priorityTag.append(createElement("span", "priority-dot"), document.createTextNode(priorities[task.priority].label));
  const actions = createElement("div", "card-actions");
  const edit = createElement("button", "card-action", "✎");
  edit.type = "button";
  edit.setAttribute("aria-label", `Edit ${task.title}`);
  edit.addEventListener("click", () => openDialog(task));
  const remove = createElement("button", "card-action delete", "×");
  remove.type = "button";
  remove.setAttribute("aria-label", `Delete ${task.title}`);
  remove.addEventListener("click", () => deleteTask(task.id));
  actions.append(edit, remove);
  topline.append(priorityTag, actions);
  content.append(topline, createElement("h4", "task-title", task.title));
  if (task.description) content.append(createElement("p", "task-description", task.description));

  card.append(content);
  if (task.image) {
    const image = document.createElement("img");
    image.className = "card-image";
    image.src = task.image;
    image.alt = `Picture attached to ${task.title}`;
    card.append(image);
  }

  const footer = createElement("div", "card-content");
  footer.className = "card-content card-footer";
  addMeta(footer, "◷", new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(task.createdAt || Date.now()));
  if (task.notes) addMeta(footer, "▤", "Notes");
  const statusSelect = document.createElement("select");
  statusSelect.className = "card-status-select";
  statusSelect.setAttribute("aria-label", `Move ${task.title} to another status`);
  statuses.forEach(({ id, label }) => {
    const option = document.createElement("option");
    option.value = id;
    option.textContent = label;
    option.selected = id === task.status;
    statusSelect.append(option);
  });
  statusSelect.addEventListener("change", () => moveTask(task.id, statusSelect.value));
  footer.append(statusSelect);
  card.append(footer);

  card.addEventListener("dragstart", (event) => {
    event.dataTransfer.setData("text/plain", task.id);
    event.dataTransfer.effectAllowed = "move";
    requestAnimationFrame(() => card.classList.add("dragging"));
  });
  card.addEventListener("dragend", () => {
    card.classList.remove("dragging");
    document.querySelectorAll(".board-column.drag-over").forEach((column) => column.classList.remove("drag-over"));
  });
  return card;
}

function renderRegularTask(task) {
  const isComplete = task.completedOn === localDateKey();
  const item = createElement("article", `regular-task${isComplete ? " is-complete" : ""}`);
  item.dataset.taskId = task.id;

  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  checkbox.className = "regular-task-check";
  checkbox.checked = Boolean(isComplete);
  checkbox.setAttribute("aria-label", `Mark ${task.title} done for today`);
  checkbox.addEventListener("change", () => toggleDailyCompletion(task.id, checkbox.checked));

  const copy = createElement("div", "regular-task-copy");
  copy.append(createElement("span", "regular-task-title", task.title));
  if (task.description) copy.append(createElement("p", "regular-task-description", task.description));
  if (task.notes) addMeta(copy, "▤", "Notes");

  const actions = createElement("div", "regular-task-actions");
  const edit = createElement("button", "card-action", "✎");
  edit.type = "button";
  edit.setAttribute("aria-label", `Edit ${task.title}`);
  edit.addEventListener("click", () => openDialog(task));
  const remove = createElement("button", "card-action delete", "×");
  remove.type = "button";
  remove.setAttribute("aria-label", `Delete ${task.title}`);
  remove.addEventListener("click", () => deleteTask(task.id));
  actions.append(edit, remove);

  item.append(checkbox, copy);
  if (task.image) {
    const image = document.createElement("img");
    image.className = "regular-task-image";
    image.src = task.image;
    image.alt = `Picture attached to ${task.title}`;
    item.append(image);
  }
  item.append(actions);
  return item;
}

function render() {
  const query = elements.search.value.trim().toLocaleLowerCase();
  const matchesQuery = (task) =>
    `${task.title} ${task.description || ""} ${task.notes || ""}`.toLocaleLowerCase().includes(query)
  const boardTasks = tasks.filter((task) => task.kind !== "regular");
  const regularTasks = tasks.filter((task) => task.kind === "regular");
  const filteredBoardTasks = boardTasks.filter(matchesQuery);
  const filteredRegularTasks = regularTasks.filter(matchesQuery);

  statuses.forEach(({ id }) => {
    const list = document.querySelector(`[data-card-list="${id}"]`);
    const column = list.closest(".board-column");
    const columnTasks = filteredBoardTasks.filter((task) => task.status === id);
    list.replaceChildren(...columnTasks.map(renderCard));
    column.querySelector(".column-count").textContent = String(boardTasks.filter((task) => task.status === id).length);
    column.querySelector(".empty-column")?.remove();
    if (columnTasks.length === 0 && query) {
      const empty = createElement("p", "empty-column", "No matching tasks");
      list.append(empty);
    } else if (boardTasks.filter((task) => task.status === id).length === 0) {
      const empty = createElement("p", "empty-column", "Nothing here yet");
      list.append(empty);
    }
  });

  const regularList = document.querySelector("#regular-task-list");
  regularList.replaceChildren(...filteredRegularTasks.map(renderRegularTask));
  if (filteredRegularTasks.length === 0) {
    const emptyText = query && regularTasks.length
      ? "No matching regular tasks"
      : "No regular tasks yet. Add one to start your daily checklist.";
    regularList.append(createElement("p", "regular-task-empty", emptyText));
  }

  const regularCompleted = regularTasks.filter((task) => task.completedOn === localDateKey()).length;
  document.querySelector("#regular-summary").textContent = `${regularCompleted} of ${regularTasks.length} done today`;
  const completed = boardTasks.filter((task) => task.status === "done").length;
  const percent = boardTasks.length ? Math.round((completed / boardTasks.length) * 100) : 0;
  document.querySelector("#overview-total").textContent = `${boardTasks.length} ${boardTasks.length === 1 ? "task" : "tasks"}`;
  document.querySelector("#overview-progress").textContent = boardTasks.length
    ? `${completed} of ${boardTasks.length} complete`
    : "let’s make today count";
  document.querySelector("#progress-fill").style.width = `${percent}%`;
  document.querySelector("#progress-percent").textContent = `${percent}%`;
  const progressBar = document.querySelector("#progress-bar");
  progressBar.setAttribute("aria-valuenow", String(percent));
}

function openDialog(task, status = "queue", kind = "board") {
  elements.form.reset();
  elements.error.textContent = "";
  elements.id.value = task ? task.id : "";
  elements.kind.value = task ? task.kind : kind;
  elements.title.value = task ? task.title : "";
  elements.description.value = task ? task.description || "" : "";
  elements.notes.value = task ? task.notes || "" : "";
  elements.status.value = task ? task.status : status;
  elements.priority.value = task ? task.priority : "medium";
  document.querySelector(".task-board-fields").hidden = elements.kind.value === "regular";
  draftImage = task ? task.image || null : null;
  updateImagePreview();
  document.querySelector("#dialog-title").textContent = task ? "Edit task" : "Create a task";
  document.querySelector(".save-button").textContent = task ? "Save changes" : "Save task";
  elements.dialog.showModal();
  elements.title.focus();
}

function updateImagePreview() {
  elements.imagePreviewWrap.hidden = !draftImage;
  if (draftImage) elements.imagePreview.src = draftImage;
  else elements.imagePreview.removeAttribute("src");
}

function moveTask(id, status) {
  const task = tasks.find((item) => item.id === id);
  if (!task || !statuses.some((item) => item.id === status) || task.status === status) return;
  if (saveTasks(tasks.map((item) => item.id === id ? { ...item, status } : item))) {
    showToast(`Moved to ${statuses.find((item) => item.id === status).label}.`);
  }
}

function toggleDailyCompletion(id, isComplete) {
  const task = tasks.find((item) => item.id === id);
  if (!task || task.kind !== "regular") return;
  const completedOn = isComplete ? localDateKey() : null;
  if (saveTasks(tasks.map((item) => item.id === id ? { ...item, completedOn } : item))) {
    showToast(isComplete ? "Marked done for today." : "Daily check-in cleared.");
  }
}

function deleteTask(id) {
  const task = tasks.find((item) => item.id === id);
  if (!task || !window.confirm(`Delete “${task.title}”? This can’t be undone.`)) return;
  if (saveTasks(tasks.filter((item) => item.id !== id))) showToast("Task deleted.");
}

function showToast(message) {
  elements.toast.textContent = message;
  elements.toast.classList.add("visible");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => elements.toast.classList.remove("visible"), 2600);
}

function readResizedImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read the selected image."));
    reader.onload = () => {
      const image = new Image();
      image.onerror = () => reject(new Error("That file could not be opened as an image."));
      image.onload = () => {
        const scale = Math.min(1, 1200 / Math.max(image.naturalWidth, image.naturalHeight));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        const context = canvas.getContext("2d");
        if (!context) {
          reject(new Error("Your browser could not prepare this image."));
          return;
        }
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.78));
      };
      image.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

document.querySelector("#add-task-button").addEventListener("click", () => openDialog());
document.querySelector("#add-regular-button").addEventListener("click", () => openDialog(null, "queue", "regular"));
document.querySelectorAll("[data-add-status]").forEach((button) => {
  button.addEventListener("click", () => openDialog(null, button.dataset.addStatus));
});
document.querySelectorAll(".close-dialog").forEach((button) => button.addEventListener("click", () => elements.dialog.close()));
elements.search.addEventListener("input", render);

elements.imageInput.addEventListener("change", async () => {
  const [file] = elements.imageInput.files;
  if (!file) return;
  if (!file.type.startsWith("image/")) {
    elements.error.textContent = "Choose a valid image file.";
    elements.imageInput.value = "";
    return;
  }
  if (file.size > 10 * 1024 * 1024) {
    elements.error.textContent = "That image is over 10 MB. Choose a smaller file.";
    elements.imageInput.value = "";
    return;
  }
  try {
    draftImage = await readResizedImage(file);
    elements.error.textContent = "";
    updateImagePreview();
  } catch (error) {
    console.error("Could not prepare image.", error);
    elements.error.textContent = error.message;
    elements.imageInput.value = "";
  }
});

document.querySelector("#remove-image").addEventListener("click", () => {
  draftImage = null;
  elements.imageInput.value = "";
  updateImagePreview();
});

elements.form.addEventListener("submit", (event) => {
  event.preventDefault();
  const title = elements.title.value.trim();
  if (!title) {
    elements.error.textContent = "Add a title for your task.";
    elements.title.focus();
    return;
  }
  const existing = tasks.find((task) => task.id === elements.id.value);
  const kind = elements.kind.value;
  const task = {
    id: existing ? existing.id : (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`),
    kind,
    title,
    description: elements.description.value.trim(),
    notes: elements.notes.value.trim(),
    status: elements.status.value,
    priority: elements.priority.value,
    image: draftImage,
    createdAt: existing ? existing.createdAt : Date.now(),
    completedOn: kind === "regular" && existing ? existing.completedOn || null : null,
  };
  const nextTasks = existing
    ? tasks.map((item) => item.id === existing.id ? task : item)
    : [...tasks, task];
  if (saveTasks(nextTasks)) {
    elements.dialog.close();
    showToast(existing ? "Task updated." : "Task created.");
  }
});

elements.board.addEventListener("dragover", (event) => {
  const column = event.target.closest(".board-column");
  if (!column) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = "move";
  document.querySelectorAll(".board-column.drag-over").forEach((item) => {
    if (item !== column) item.classList.remove("drag-over");
  });
  column.classList.add("drag-over");
});
elements.board.addEventListener("dragleave", (event) => {
  const column = event.target.closest(".board-column");
  if (column && !column.contains(event.relatedTarget)) column.classList.remove("drag-over");
});
elements.board.addEventListener("drop", (event) => {
  const column = event.target.closest(".board-column");
  if (!column) return;
  event.preventDefault();
  column.classList.remove("drag-over");
  moveTask(event.dataTransfer.getData("text/plain"), column.dataset.status);
});

document.querySelector("#today-label").textContent = new Intl.DateTimeFormat(undefined, {
  weekday: "short", month: "short", day: "numeric",
}).format(new Date());
document.addEventListener("keydown", (event) => {
  if (event.key === "/" && !elements.dialog.open && !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName)) {
    event.preventDefault();
    elements.search.focus();
  }
});
render();
