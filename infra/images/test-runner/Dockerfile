# syntax=docker/dockerfile:1
# ==============================================================================
# Test-runner image for in-cluster Playwright shards (Sprint 12.3, US-AF-1232).
#
# Same base image the DOCKER nightly shards use, plus Google Chrome and the repo with its
# dependencies installed. Built in CI and loaded into kind with `kind load docker-image`;
# nothing is pushed to a registry and no secret is baked in.
#
#   docker build -t af-test-runner:local -f infra/images/test-runner/Dockerfile .
# ==============================================================================
FROM mcr.microsoft.com/playwright:v1.66.0-jammy

WORKDIR /app
ENV CI=true \
    HEADLESS=true \
    HUSKY=0 \
    NPM_CONFIG_UPDATE_NOTIFIER=false

# Dependencies first so a code-only change reuses this layer.
COPY package.json package-lock.json ./
COPY packages/ packages/
COPY playwright-e2e/package.json playwright-e2e/package.json
COPY selenium-e2e/package.json selenium-e2e/package.json
COPY wdio-e2e/package.json wdio-e2e/package.json
COPY k6-performance/package.json k6-performance/package.json
COPY mobile-automation/package.json mobile-automation/package.json
RUN npm ci --no-audit --no-fund \
    && npx playwright install --with-deps chrome

COPY . .
