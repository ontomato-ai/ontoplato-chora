FROM node:26.12.1-bookworm-slim
WORKDIR /app
COPY tools/data-feed/run.mjs tools/data-feed/store.mjs ./tools/data-feed/
COPY examples/ais/ais.mjs examples/ais/archive.mjs examples/ais/feed.mjs ./examples/ais/
RUN mkdir /state && chown node:node /state
USER node
VOLUME ["/state"]
ENTRYPOINT ["node","examples/ais/feed.mjs","--path","/state/feed.sqlite"]
