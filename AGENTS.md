# Local verification

Stop `next dev` before `npm run cf:build`: both write `.next` and running them together can break the build and local requests. After a successful build, use `npx opennextjs-cloudflare preview --port 8790` to preview the existing bundle without rebuilding. Local D1 needs `npx wrangler d1 migrations apply class --local`. Local generation can call the actual model when a key is present in `.dev.vars`.
