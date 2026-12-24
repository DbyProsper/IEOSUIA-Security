FROM mcr.microsoft.com/devcontainers/javascript-node:1-22-bookworm
USER root
RUN apt-get update \
    && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends mariadb-server mariadb-client util-linux \
    && apt-get clean
USER node
