# State CapaCity

A small React and TypeScript governance simulation. Balance tax revenue against public investment, enforcement, and information gathering across a three-round term.

## Run locally

Install dependencies and start the Vite development server:

```sh
npm install
npm run dev
```

Create a production build and serve it locally:

```sh
npm run build
npm run preview
```

Run the TypeScript check with `npm run typecheck`.

## Project files

- `src/App.tsx` — Statecraft interface and game rules
- `src/main.tsx` — ReactDOM application entrypoint
- `src/index.css` — Tailwind CSS v4 theme, fonts, and accessibility defaults
- `vite.config.ts` — Vite, React, and Tailwind integration
- `build/` — generated production output (ignored by Git)

The earlier static Three.js city prototype remains in `app.js`; the current page is bootstrapped from the React app entrypoint.
