ARG SOURCE_IMAGE
ARG NODE_IMAGE
FROM ${SOURCE_IMAGE} AS installed
FROM ${NODE_IMAGE}
ARG SOURCE_IMAGE
ARG LOCK_SHA
ARG RECIPE_SHA
LABEL mvdw.a2.dependencies.source=${SOURCE_IMAGE}
LABEL mvdw.a2.dependencies.lock=${LOCK_SHA}
LABEL mvdw.a2.dependencies.recipe=${RECIPE_SHA}
COPY --from=installed /medusa/node_modules /lab/node_modules
COPY --from=installed /medusa/package-lock.json /lab/dependency-package-lock.json
WORKDIR /lab
ENTRYPOINT ["/usr/bin/env"]
CMD ["-i", "PATH=/usr/local/bin:/usr/bin:/bin", "node", "-e", "setInterval(()=>{},1000)"]
