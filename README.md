# Scribble

Scribble is a calm, minimal notes app with a deep navy header, warm paper background and muted terracotta accents. It keeps the NoteNest-style note tools while giving the project its own visual identity and wording.

## Requirements
- Node.js 18 or newer
- VS Code (recommended)

## Run locally
1. Open the **Scribble** folder in VS Code.
2. Open **Terminal → New Terminal**.
3. Run `npm install` and wait for it to finish.
4. Run `npm start`.
5. Open **http://localhost:3001** in your browser.

Keep the terminal open while using the app. The Express server serves the API and Socket.IO live-sync service. For the frontend, open `index.html` with a simple static server such as VS Code Live Server, or serve the folder using your preferred static-file server. The frontend connects to `http://localhost:3001` by default.

## Features
- Create, edit and delete notes
- Pin important notes and filter pinned notes
- Add tags and filter notes by tag
- Search note titles, content and tags
- Choose from six muted note-paper colours
- Markdown editor and preview (headings, bold, italic, lists and code)
- Export one note or all notes as Markdown
- Print notes or save them as PDF using the browser print dialog
- Server-side JSON storage and Socket.IO live updates across connected clients
- Responsive layout for desktop and mobile

## Live sync check
Open the app in two browser tabs using the same frontend address. Create or edit a note in one tab; the other connected tab should update automatically.

## Backend endpoints
- `GET /notes`
- `POST /notes`
- `PUT /notes/:id`
- `DELETE /notes/:id`
- `GET /health`

Notes are stored in `server/data/notes.json`. This local JSON storage is suitable for a classroom demo. For a hosted deployment, use a persistent disk or a database; a host's temporary filesystem may be cleared when the service restarts or redeploys. The API currently has no user login or access control, so do not store sensitive information.

## Project structure
```text
Scribble/
├── app.js
├── index.html
├── style.css
├── package.json
├── package-lock.json
├── README.md
└── server/
    ├── server.js
    └── data/
        └── notes.json
```
