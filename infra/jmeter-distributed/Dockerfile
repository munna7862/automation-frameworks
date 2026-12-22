# Sprint 11.2 US-AF-1123: one image for the JMeter controller and workers.
# Plans, fragments and CSV data are baked in, so every node reads the same files
# (CSV Data Sets are read on the worker that runs the thread).
FROM eclipse-temurin:17-jre-noble@sha256:f6a19c1962bad247c71c7a265ea3bd4798a09791fd09b5b43ef91cca6c70902e

ARG JMETER_VERSION=5.6.3
# Published checksum of apache-jmeter-5.6.3.tgz (archive.apache.org ...tgz.sha512).
ARG JMETER_SHA512=5978a1a35edb5a7d428e270564ff49d2b1b257a65e17a759d259a9283fc17093e522fe46f474a043864aea6910683486340706d745fcdf3db1505fd71e689083

RUN apt-get update \
  && apt-get install -y --no-install-recommends curl ca-certificates \
  && rm -rf /var/lib/apt/lists/* \
  && curl -fsSL "https://archive.apache.org/dist/jmeter/binaries/apache-jmeter-${JMETER_VERSION}.tgz" -o /tmp/jmeter.tgz \
  && echo "${JMETER_SHA512}  /tmp/jmeter.tgz" | sha512sum -c - \
  && tar -xzf /tmp/jmeter.tgz -C /opt \
  && rm /tmp/jmeter.tgz

ENV PATH="/opt/apache-jmeter-${JMETER_VERSION}/bin:${PATH}"

COPY --chown=ubuntu:ubuntu jmeter /plans
WORKDIR /plans

USER ubuntu
