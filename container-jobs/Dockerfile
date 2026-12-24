# Copyright The Trilith Authors
# SPDX-License-Identifier: MIT-0

# The base image is pinned by digest. Update the digest on purpose, after reading
# the new image's release notes, and build again.
FROM python:3.13-slim-bookworm@sha256:e7eb637a371cde6969075753238611dfda78dc9eeea4b5790708ebf4f1addee7

# No .pyc files, so nothing is written to the file system while the app runs.
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    PORT=8080

WORKDIR /app

# The version is pinned in requirements.txt.
COPY requirements.txt ./
RUN pip install -r requirements.txt

COPY main.py worker.py ./

# A numeric user: Trilith refuses an image that runs as root.
USER 10001:10001

EXPOSE 8080

# main.py reads PORT itself and listens on 0.0.0.0. The worker is started by its
# own command, set with `trilith apps workers set`: python /app/worker.py
CMD ["python", "main.py"]
