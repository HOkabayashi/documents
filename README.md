# Documents

[![Documentation](https://img.shields.io/badge/docs-dev-blue.svg)](https://hokabayashi.github.io/documents/)

These are some materials to learn for me. It may contain some mistakes. There are both Japanese and English version.

## Topics

- [PIC](https://hokabayashi.github.io/documents/pic/) — Particle-in-cell methods for plasma physics
- [Gyrokinetic](https://hokabayashi.github.io/documents/gyrokinetic/)
- [Differential Geometry](https://hokabayashi.github.io/documents/differential-geometry/)

## How to write

Each topic is a folder under `docs/`. A page can be written in LaTeX or in Markdown.

- **LaTeX**: put `name.tex` in `docs/<topic>/`. It becomes `/<topic>/name/`: a contents page,
  and one page per `\section` (`/<topic>/name/1`, `/<topic>/name/2`, …).
  Sections, equations, theorems, `\label` / `\ref` / `\eqref`, `\cite`, footnotes and `\newcommand` macros
  are converted with pandoc and numbered as in the PDF. Files starting with `_` are not pages (use them for `\input`).
- **Markdown**: put `name.md` in `docs/<topic>/`. Math is written as `$...$` and `$$...$$`.
- PDFs and images can sit next to the pages in `docs/<topic>/`; link them as `./file.pdf`.
- The sidebar is built from the files in each folder. Prefix file names with `01-`, `02-`, … to order them.
- A new topic: add a folder `docs/<topic>/` with an `index.md`, and add one line to `topics` in `docs/.vitepress/config.mts`.

Pushing to `main` builds and publishes the site with GitHub Actions.

Preview locally (needs Node.js and pandoc): `npm install` then `npm run docs:dev`.
