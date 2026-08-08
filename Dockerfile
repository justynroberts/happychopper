# Happy Chopper is a pure static SPA — everything runs in the browser, there is
# no server side. So: build it with node, then hand the output to nginx and
# throw the toolchain away.
#
# Deliberately a Dockerfile rather than Coolify's "static" build pack. That pack
# copies the repo into nginx as-is without running a build, which serves an
# index.html still pointing at /src/main.tsx.

FROM node:22-alpine AS build
WORKDIR /app

# Dependencies first, so a source-only change doesn't reinstall them.
COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build

FROM nginx:alpine
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
