# Student Progression Tracker

A local, single-instructor tool for tracking student progress through Melodics
and Koala Sampler lessons. Runs entirely on your own computer — no cloud
hosting, no accounts, no monthly cost.

## What it does

- Keep a roster of students (name, start date, instrument focus).
- Log weekly progress per student:
  - Melodics stats you type in by hand (grade/level, accuracy %, streak, songs completed) — Melodics has no export, so this is manual entry by design.
  - Koala Sampler exports (WAV, stems, `.als` Live Sets) you upload as files, with a note on what was made.
  - Freeform instructor notes on what to work on next.
- See a student's accuracy trend as a chart, browse their Koala uploads with inline audio playback, and read their note history.
- Generate a one-page progress report per student — download as Markdown, or open the print-friendly version and use your browser's "Save as PDF."

All data is stored in a single SQLite file on your machine (`data/tracker.db`), and uploaded files live in the `uploads/` folder. Back up the whole project folder (or just those two folders) to keep your records safe.

## Requirements

- [Node.js](https://nodejs.org) version 18 or newer (the installer works the same way on Windows and Mac — just download and run it, accepting the defaults).

No other software, database server, or compiler is required — this app deliberately avoids anything that needs a native build toolchain, so `npm install` should work the same on Windows and Mac.

## Setup (do this once)

Open a terminal (Mac: Terminal app; Windows: PowerShell or Command Prompt), navigate into this folder, and run:

```
npm install
```

## Running the app

Every time you want to use the tool:

```
npm start
```

This starts the app and opens it in your default browser at `http://localhost:3000`. Leave the terminal window open while you're using it; close it (or press Ctrl+C in the terminal) when you're done.

If port 3000 is already in use on your machine, set a different port:

- Mac/Linux: `PORT=3500 npm start`
- Windows (PowerShell): `$env:PORT=3500; npm start`

## Backing up your data

Everything you enter lives in:

- `data/tracker.db` — the student roster and weekly logs
- `uploads/` — the Koala Sampler files students exported

To back up, copy both folders somewhere safe (external drive, cloud storage folder, etc.) periodically. To move the tool to a new computer, copy the whole project folder including these two directories.

## Notes on scope (Phase 1 / MVP)

- Single instructor, no login system — anyone with access to this computer can open and edit the data.
- No live integration with Melodics or Koala Sampler — Melodics has no export/API, and Koala Sampler data comes in as files you upload after exporting from the app.
- Browser-based, not a packaged desktop or mobile app — works in any modern browser (Chrome, Firefox, Edge, Safari) once the server is running locally.
