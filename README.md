# Documents

These are some materials to learn for me. It may contain some mistakes. There are both Japanese and English version.

Website: https://hokabayashi.github.io/documents/

## Topics

- [PIC](docs/pic/) — Particle-in-cell methods for plasma physics
- [Gyrokinetic](docs/gyrokinetic/)
- [Differential Geometry](docs/differential-geometry/)

## How to edit

- Pages are Markdown files under `docs/<topic>/`. PDFs and images can sit next to the pages in `docs/<topic>/`; link them as `./file.pdf`.
- Add a new page to the sidebar in `docs/.vitepress/config.mts`.
- Preview locally: `npm install` then `npm run docs:dev`.
- Pushing to `main` builds and publishes the site with GitHub Actions.
