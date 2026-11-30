# 1) Build The Standard Journal (/journal) from the Markdown posts in journal/posts.
FROM node:22-alpine AS journal
WORKDIR /site
COPY . .
RUN node tools/build-journal.mjs

# 2) Serve the site.
FROM nginx:alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=journal /site /usr/share/nginx/html
RUN rm -rf /usr/share/nginx/html/Dockerfile /usr/share/nginx/html/nginx.conf /usr/share/nginx/html/tools /usr/share/nginx/html/journal/posts /usr/share/nginx/html/journal/README.md /usr/share/nginx/html/.git /usr/share/nginx/html/.gitignore
