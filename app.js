
const API_URL = window.SCRIBBLE_API_URL || "http://localhost:3001";
const STORAGE_KEY = "scribble_notes_v1";
const COLORS = ["cream", "pink", "blue", "green", "lavender", "peach"];

const emptyNote = {
  title: "",
  content: "",
  tags: [],
  colour: "cream",
  pinned: false
};

let notes = [];
let searchText = "";
let selectedTag = "";
let pinnedOnly = false;
let editingId = null;
let previewMode = false;

const app = document.getElementById("app");

// Keep an old local copy as a backup and for first-time migration.
function loadOldNotes() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

function escapeHTML(value = "") {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}

// API helpers
async function apiRequest(endpoint, options = {}) {
  const response = await fetch(`${API_URL}${endpoint}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {})
    }
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.error || "Something went wrong.");
  }

  return data;
}

async function loadServerNotes() {
  return apiRequest("/notes");
}

async function createServerNote(note) {
  return apiRequest("/notes", {
    method: "POST",
    body: JSON.stringify(note)
  });
}

async function updateServerNote(id, note) {
  return apiRequest(`/notes/${encodeURIComponent(id)}`, {
    method: "PUT",
    body: JSON.stringify(note)
  });
}

async function deleteServerNote(id) {
  return apiRequest(`/notes/${encodeURIComponent(id)}`, {
    method: "DELETE"
  });
}

// Load the Socket.IO browser client from the backend.
function loadSocketClient() {
  return new Promise((resolve, reject) => {
    if (window.io) {
      resolve();
      return;
    }

    const script = document.createElement("script");
    script.src = `${API_URL}/socket.io/socket.io.js`;

    script.onload = resolve;
    script.onerror = () => reject(
      new Error("Could not load the live-sync connection.")
    );

    document.head.appendChild(script);
  });
}

// Live Sync works silently in the background.
async function connectLiveSync() {
  try {
    await loadSocketClient();

    const socket = window.io(API_URL);

    socket.on("connect", () => {
      console.log("Scribble connected.");
    });

    socket.on("disconnect", () => {
      console.log("Scribble disconnected.");
    });

    socket.on("notes:changed", updatedNotes => {
      notes = Array.isArray(updatedNotes) ? updatedNotes : [];

      // Do not close an editor while another client is making changes.
      if (!document.querySelector(".modal")) {
        render();
      }
    });

  } catch (error) {
    console.error("Live sync error:", error);
  }
}

// Safe Markdown rendering.
function renderMarkdown(markdown = "") {
  let text = escapeHTML(markdown);

  text = text.replace(/```([\s\S]*?)```/g,
    (_, code) => `<pre><code>${code.trim()}</code></pre>`);

  text = text.replace(/^### (.*)$/gm, "<h3>$1</h3>");
  text = text.replace(/^## (.*)$/gm, "<h2>$1</h2>");
  text = text.replace(/^# (.*)$/gm, "<h1>$1</h1>");
  text = text.replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>");
  text = text.replace(/\*(.*?)\*/g, "<em>$1</em>");
  text = text.replace(/~~(.*?)~~/g, "<del>$1</del>");
  text = text.replace(/`([^`]+)`/g, "<code>$1</code>");

  const lines = text.split("\n");
  const output = [];
  let listType = null;

  function closeList() {
    if (listType) {
      output.push(listType === "ul" ? "</ul>" : "</ol>");
      listType = null;
    }
  }

  for (const line of lines) {
    const unordered = line.match(/^\s*[-*]\s+(.+)$/);
    const ordered = line.match(/^\s*\d+\.\s+(.+)$/);

    if (unordered || ordered) {
      const nextType = unordered ? "ul" : "ol";

      if (listType !== nextType) {
        closeList();
        listType = nextType;
        output.push(`<${listType}>`);
      }

      output.push(`<li>${(unordered || ordered)[1]}</li>`);
    } else {
      closeList();

      if (/^<h[1-3]>/.test(line)) {
        output.push(line);
      } else if (line.trim() === "") {
        output.push("");
      } else {
        output.push(`<p>${line}</p>`);
      }
    }
  }

  closeList();
  return output.join("\n");
}

function formatDate(date) {
  return new Date(date).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric"
  });
}

function getTags() {
  return [...new Set(notes.flatMap(note => note.tags || []))].sort();
}

function getVisibleNotes() {
  return notes
    .filter(note => {
      const content =
        `${note.title} ${note.content} ${(note.tags || []).join(" ")}`.toLowerCase();

      return (
        (!searchText || content.includes(searchText.toLowerCase())) &&
        (!selectedTag || (note.tags || []).includes(selectedTag)) &&
        (!pinnedOnly || note.pinned)
      );
    })
    .sort((a, b) => Number(b.pinned) - Number(a.pinned));
}

function render() {
  const visibleNotes = getVisibleNotes();
  const tags = getTags();

  app.innerHTML = `
    <header>
      <a class="brand" href="#" aria-label="Scribble home">
        <b>✳</b> Scribble
      </a>
      <nav>
        <button class="light" id="exportMd">↓ Export .md</button>
        <button class="light" id="printPdf">↓ Save as PDF</button>
        <button class="solid" id="newNote">＋ New note</button>
      </nav>
    </header>

    <main>
      <section class="hero">
        <div>
          <small>A QUIET SPACE TO CREATE</small>
          <h1>A space for<br><i>every thought.</i></h1>
          <p>Collect ideas, keep plans, and save the little things.</p>
        </div>
        <div class="flower">
          ✳
          <small>collect moments<br>and ideas</small>
        </div>
      </section>

      <section class="tools">
        <input
          id="search"
          type="search"
          placeholder="⌕  Search your notes..."
          value="${escapeHTML(searchText)}"
          aria-label="Search notes"
        >
        <button id="pinnedFilter" class="${pinnedOnly ? "chosen" : ""}">
          ♢ Pinned
        </button>
      </section>

      <div class="tags">
        <button data-tag="" class="${!selectedTag ? "chosen" : ""}">All notes</button>
        ${tags.map(tag => `
          <button data-tag="${escapeHTML(tag)}"
            class="${selectedTag === tag ? "chosen" : ""}">
            #${escapeHTML(tag)}
          </button>
        `).join("")}
      </div>

      <div class="heading">
        <h2>${selectedTag ? "#" + escapeHTML(selectedTag) : pinnedOnly ? "Pinned notes" : "Your collection"}</h2>
        <small>${visibleNotes.length} notes</small>
      </div>

      ${visibleNotes.length ? `
        <div class="grid">
          ${visibleNotes.map(note => `
            <article class="note ${COLORS.includes(note.colour) ? note.colour : "cream"}">
              <div class="meta">
                <small>${formatDate(note.createdAt)}</small>
                <button data-action="pin" data-id="${escapeHTML(note.id)}" title="Pin note">
                  ${note.pinned ? "📌" : "♢"}
                </button>
              </div>

              <h3>${escapeHTML(note.title)}</h3>

              <div class="markdown">
                ${renderMarkdown(note.content)}
              </div>

              <div class="bottom">
                <div>
                  ${(note.tags || []).map(tag => `
                    <button class="chip" data-tag="${escapeHTML(tag)}">
                      #${escapeHTML(tag)}
                    </button>
                  `).join("")}
                </div>

                <span>
                  <button data-action="edit" data-id="${escapeHTML(note.id)}" title="Edit">✎</button>
                  <button data-action="export" data-id="${escapeHTML(note.id)}" title="Export note">↓</button>
                  <button data-action="delete" data-id="${escapeHTML(note.id)}" title="Delete">⌫</button>
                </span>
              </div>
            </article>
          `).join("")}
        </div>
      ` : `
        <div class="empty">
          <b>✳</b>
          <h2>${searchText || selectedTag || pinnedOnly ? "No matching notes" : "Nothing here just yet"}</h2>
          <p>Start with a thought, a plan, or a note to remember.</p>
          <button class="solid" id="firstNote">＋ Create your first note</button>
        </div>
      `}

      <footer>A little space for everything on your mind.</footer>
    </main>

    <div id="modalRoot"></div>
  `;

  document.getElementById("newNote").addEventListener("click", createNote);
  document.getElementById("exportMd").addEventListener("click", exportMarkdown);
  document.getElementById("printPdf").addEventListener("click", () => window.print());

  const search = document.getElementById("search");

  search.addEventListener("input", event => {
    searchText = event.target.value;
    const position = event.target.selectionStart;
    render();

    const newSearch = document.getElementById("search");
    newSearch.focus();
    newSearch.setSelectionRange(position, position);
  });

  document.getElementById("pinnedFilter").addEventListener("click", () => {
    pinnedOnly = !pinnedOnly;
    render();
  });

  document.querySelectorAll("[data-tag]").forEach(button => {
    button.addEventListener("click", () => {
      const value = button.dataset.tag;
      selectedTag = selectedTag === value ? "" : value;
      render();
    });
  });

  document.querySelectorAll("[data-action]").forEach(button => {
    button.addEventListener("click", () => {
      const id = button.dataset.id;
      const action = button.dataset.action;

      if (action === "edit") editNote(id);
      if (action === "delete") deleteNote(id);
      if (action === "pin") togglePin(id);
      if (action === "export") exportSingleNote(id);
    });
  });

  const firstNote = document.getElementById("firstNote");
  if (firstNote) firstNote.addEventListener("click", createNote);
}

function createNote() {
  editingId = null;
  previewMode = false;
  showEditor({ ...emptyNote });
}

function editNote(id) {
  const note = notes.find(item => item.id === id);
  if (!note) return;

  editingId = id;
  previewMode = false;
  showEditor({ ...note });
}

function showEditor(note) {
  const root = document.getElementById("modalRoot");
  let draftContent = note.content || "";

  root.innerHTML = `
    <div class="shade" id="shade">
      <form class="modal" id="noteForm">
        <div class="modalhead">
          <div>
            <small>MAKE A LITTLE SPACE</small>
            <h2>${editingId ? "Edit note" : "New note"}</h2>
          </div>
          <button type="button" id="closeModal" aria-label="Close">×</button>
        </div>

        <input class="title" id="noteTitle" required maxlength="120"
          placeholder="Add a title..."
          value="${escapeHTML(note.title)}">

        <div class="switch">
          <b>EDITOR</b>
          <span>
            <button type="button" id="editMode" class="chosen">Edit</button>
            <button type="button" id="previewMode">Preview</button>
          </span>
        </div>

        <div id="editorArea">
          <textarea id="noteContent" maxlength="20000"
            placeholder="Start writing here...

Markdown examples:
# Heading
**Bold text**
*Italic text*
- First item
- Second item">${escapeHTML(draftContent)}</textarea>
        </div>

        <label class="label">
          TAGS
          <input id="noteTags" maxlength="300"
            placeholder="work, ideas, personal (comma separated)"
            value="${escapeHTML((note.tags || []).join(", "))}">
        </label>

        <div class="modalbottom">
          <div>
            <label class="label">PAPER TONE</label>
            <div class="swatches">
              ${COLORS.map(color => `
                <button type="button"
                  class="swatch ${color} ${note.colour === color ? "selected" : ""}"
                  data-colour="${color}"
                  aria-label="${color} colour">
                </button>
              `).join("")}
            </div>
          </div>

          <label class="pincheck">
            <input type="checkbox" id="notePinned" ${note.pinned ? "checked" : ""}>
            Pin to top
          </label>
        </div>

        <p id="formError" class="error" hidden></p>

        <div class="actions">
          <button type="button" class="light" id="cancelModal">Cancel</button>
          <button type="button" class="light" id="exportCurrentMd">Export .md</button>
          <button type="submit" class="solid">Save note</button>
        </div>
      </form>
    </div>
  `;

  let selectedColour = COLORS.includes(note.colour) ? note.colour : "cream";

  function closeEditor() {
    root.innerHTML = "";
  }

  document.getElementById("closeModal").addEventListener("click", closeEditor);
  document.getElementById("cancelModal").addEventListener("click", closeEditor);

  document.getElementById("shade").addEventListener("click", event => {
    if (event.target.id === "shade") closeEditor();
  });

  document.querySelectorAll("[data-colour]").forEach(button => {
    button.addEventListener("click", () => {
      selectedColour = button.dataset.colour;

      document.querySelectorAll("[data-colour]").forEach(item => {
        item.classList.toggle("selected", item.dataset.colour === selectedColour);
      });
    });
  });

  document.getElementById("editMode").addEventListener("click", () => {
    previewMode = false;
    updatePreview();
  });

  document.getElementById("previewMode").addEventListener("click", () => {
    previewMode = true;
    updatePreview();
  });

  document.getElementById("exportCurrentMd").addEventListener("click", () => {
    const currentTitle = document.getElementById("noteTitle").value.trim() || "Untitled";
    const currentContent = document.getElementById("noteContent")?.value ?? draftContent;
    const currentTags = document.getElementById("noteTags").value;

    const markdown = `# ${currentTitle}\n\n${currentContent}\n\n**Tags:** ${currentTags}`;
    downloadFile(`${safeFilename(currentTitle)}.md`, markdown, "text/markdown");
  });

  function updatePreview() {
    const area = document.getElementById("editorArea");
    const currentTextarea = document.getElementById("noteContent");

    if (currentTextarea) {
      draftContent = currentTextarea.value;
    }

    document.getElementById("editMode").classList.toggle("chosen", !previewMode);
    document.getElementById("previewMode").classList.toggle("chosen", previewMode);

    if (previewMode) {
      area.innerHTML = `<div class="preview">${renderMarkdown(draftContent || "*Nothing to preview yet.*")}</div>`;
    } else {
      area.innerHTML = `<textarea id="noteContent" maxlength="20000" placeholder="Start writing here...">${escapeHTML(draftContent)}</textarea>`;
    }
  }

  document.getElementById("noteForm").addEventListener("submit", async event => {
    event.preventDefault();

    const title = document.getElementById("noteTitle").value.trim();
    const content = document.getElementById("noteContent")?.value ?? draftContent;
    const tagInput = document.getElementById("noteTags").value;
    const error = document.getElementById("formError");

    if (!title) {
      error.textContent = "Please enter a title for your note.";
      error.hidden = false;
      return;
    }

    const tags = [...new Set(
      tagInput.split(",").map(tag => tag.trim()).filter(Boolean)
    )];

    if (tags.some(tag => tag.length > 30)) {
      error.textContent = "Each tag must be 30 characters or fewer.";
      error.hidden = false;
      return;
    }

    if (content.length > 20000) {
      error.textContent = "Your draft is too long.";
      error.hidden = false;
      return;
    }

    const updatedNote = {
      title,
      content,
      tags,
      colour: selectedColour,
      pinned: document.getElementById("notePinned").checked,
      createdAt: note.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    const saveButton = event.submitter;
    saveButton.disabled = true;
    saveButton.textContent = "Saving...";

    try {
      if (editingId) {
        await updateServerNote(editingId, updatedNote);
      } else {
        await createServerNote(updatedNote);
      }

      closeEditor();
      notes = await loadServerNotes();
      render();
    } catch (err) {
      error.textContent = `Could not save note: ${err.message}`;
      error.hidden = false;
      saveButton.disabled = false;
      saveButton.textContent = "Save note";
    }
  });
}

async function deleteNote(id) {
  const note = notes.find(item => item.id === id);
  if (!note) return;

  if (!confirm(`Delete "${note.title}"? This cannot be undone.`)) return;

  try {
    await deleteServerNote(id);
    notes = await loadServerNotes();
    render();
  } catch (error) {
    alert(`Could not delete note: ${error.message}`);
  }
}

async function togglePin(id) {
  const note = notes.find(item => item.id === id);
  if (!note) return;

  try {
    await updateServerNote(id, {
      pinned: !note.pinned
    });

    notes = await loadServerNotes();
    render();
  } catch (error) {
    alert(`Could not update note: ${error.message}`);
  }
}

function exportMarkdown() {
  const markdown = notes.map(note => {
    return `# ${note.title}

${note.content}

**Tags:** ${(note.tags || []).join(", ")}

**Pinned:** ${note.pinned ? "Yes" : "No"}

---`;
  }).join("\n\n");

  downloadFile("scribble-notes.md", markdown, "text/markdown");
}

function exportSingleNote(id) {
  const note = notes.find(item => item.id === id);
  if (!note) return;

  const markdown = `# ${note.title}

${note.content}

**Tags:** ${(note.tags || []).join(", ")}

**Pinned:** ${note.pinned ? "Yes" : "No"}`;

  downloadFile(`${safeFilename(note.title)}.md`, markdown, "text/markdown");
}

function safeFilename(name) {
  return String(name || "note")
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, "_")
    .trim()
    .slice(0, 80) || "note";
}

function downloadFile(filename, content, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();

  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Start the app and migrate old browser notes if the server is empty.
async function initializeApp() {
  render();

  try {
    let serverNotes = await loadServerNotes();

    if (serverNotes.length === 0) {
      const oldNotes = loadOldNotes();

      if (oldNotes.length > 0) {
        console.log("Migrating existing browser notes to the server...");

        for (const note of oldNotes) {
          if (note.title && note.title.trim()) {
            await createServerNote({
              title: note.title,
              content: note.content || "",
              tags: note.tags || [],
              colour: note.colour || "cream",
              pinned: Boolean(note.pinned)
            });
          }
        }

        console.log("Note migration completed.");
        serverNotes = await loadServerNotes();
      }
    }

    notes = serverNotes;
    render();

    // Connect live syncing without displaying connection messages.
    await connectLiveSync();

  } catch (error) {
    console.error("Scribble connection error:", error);

    app.innerHTML += `
      <p style="text-align:center;color:#b33;padding:20px">
        Could not connect to Scribble server.
        Make sure the backend is running at ${API_URL}.
      </p>
    `;
  }
}

initializeApp();
