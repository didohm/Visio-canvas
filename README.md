<div align="center">

# 🎨 Visio

### The AI moodboard canvas for creatives

Collect, organize and share visual inspiration on an infinite canvas —
one visual-first workspace instead of scattered Pinterest boards, Figma files,
screenshots and bookmarks.

[![Stars](https://img.shields.io/github/stars/didohm/Visio-canvas?style=flat-square&color=6E40C9)](https://github.com/didohm/Visio-canvas/stargazers)
[![Last Commit](https://img.shields.io/github/last-commit/didohm/Visio-canvas?style=flat-square&color=6E40C9)](https://github.com/didohm/Visio-canvas/commits)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-20232A?style=flat-square&logo=react&logoColor=61DAFB)
![Vite](https://img.shields.io/badge/Vite-646CFF?style=flat-square&logo=vite&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-3FCF8E?style=flat-square&logo=supabase&logoColor=white)

</div>

## ✨ Why Visio?

Creatives collect inspiration everywhere — Pinterest, Figma, Notion, screenshots,
bookmarks — and lose it just as fast. Visio consolidates that workflow into a
single, fast, visual-first canvas built for designers, creative directors,
product managers and creative teams who need rapid capture and intuitive
organization without the weight of a full design tool.

## 🚀 Features

- **Infinite canvas** — zoomable, spatial boards with drag-and-drop arrangement
- **Rapid capture** — uploads, URL imports and screenshot integration
- **Visual collections** — multiple boards/projects with names, descriptions and thumbnails
- **Annotation & metadata** — notes, color tags, mood labels and typography references per item
- **Color palette extraction** — automatic palettes from images, with manual refinement
- **Search & discovery** — full-text search across notes and metadata, tag filtering
- **Export** — boards as PDF or image for design handoff and presentations

## 🎯 Who It's For

| Persona | How Visio helps |
|---|---|
| 🎨 Designers | Moodboards that stay organized and exportable |
| 🎬 Creative directors | One canvas for references, palettes and direction |
| 📋 Product managers | Visual context next to product decisions |
| 👥 Creative teams | Shared boards instead of scattered links |

## 🛠️ Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React · TypeScript · Vite · Tailwind CSS · shadcn/ui (Radix) |
| Canvas & DnD | dnd-kit |
| Backend & Auth | Supabase (PostgreSQL) |
| Deployment | Cloudflare |
| Tooling | Bun · ESLint · Playwright |

## 🏁 Getting Started

```bash
git clone https://github.com/didohm/Visio-canvas.git
cd Visio-canvas
bun install        # or: npm install
bun run dev        # or: npm run dev
```

Then open the local URL Vite prints. You will need a Supabase project for
auth and data — copy your project URL and anon key into a local `.env` file
(never commit real keys).

```bash
bun run build      # production build
bun run lint       # lint
```

## 🏗️ Architecture

```
┌─────────────────────────────────────────────┐
│  React + TypeScript (Vite)                  │
│  Infinite canvas · dnd-kit · shadcn/ui      │
├─────────────────────────────────────────────┤
│  Supabase — Auth · PostgreSQL · Storage     │
├─────────────────────────────────────────────┤
│  Cloudflare — edge deployment               │
└─────────────────────────────────────────────┘
```

## 🤝 Contributing

Issues and pull requests are welcome. For larger changes, please open an
issue first to discuss the direction.

## 🗺️ Roadmap

- [ ] Browser extension for one-click web capture (Manifest V3)
- [ ] Real-time collaborative workspaces with comments and version history
- [ ] Visual similarity search
- [ ] Figma / design-system export

## 👤 Author

**Boumedien Himich** — AI Full-Stack Developer

[![Portfolio](https://img.shields.io/badge/Portfolio-dido.framer.ai-6E40C9?style=flat-square)](https://dido.framer.ai)
[![GitHub](https://img.shields.io/badge/GitHub-didohm-181717?style=flat-square&logo=github)](https://github.com/didohm)

---

<div align="center">

*Focus. Discipline. Execution.*

⭐ If Visio inspires your workflow, consider giving it a star.

</div>
