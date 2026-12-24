# Copyright The Trilith Authors
# SPDX-License-Identifier: MIT-0

# The base image is pinned by digest. Update the digest on purpose, after reading
# the new image's release notes, and build again.
FROM php:8.4-cli-bookworm@sha256:eec8e51a94704052a2f2bee0eac0338b2b7c232428c0a6cc5f7d3374165de4bf

# pdo_pgsql is built here, as root. The image that runs it keeps the extension
# and loses the compiler packages that were only needed to build it.
RUN apt-get update \
 && apt-get install -y --no-install-recommends libpq-dev \
 && docker-php-ext-install pdo_pgsql \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY public ./public
# The release command, the worker and the schedule, run from the same image.
COPY jobs ./jobs

# Trilith sets PORT. The default is here for a local run.
ENV PORT=8080 \
    PHP_CLI_SERVER_WORKERS=4

# A numeric user: Trilith refuses an image that runs as root. The apache images
# listen on port 80, which this user may not bind, so this image uses PHP's own
# server on PORT.
USER 10001:10001

EXPOSE 8080

# index.php is the router: every request goes through it.
CMD ["sh", "-c", "exec php -S 0.0.0.0:${PORT} -t /app/public /app/public/index.php"]
