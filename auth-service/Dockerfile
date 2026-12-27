# syntax=docker/dockerfile:1.7
# ─────────────────────────────────────────────────────────────────────────────
# Stage 1 — Build
# Uses the full Maven + JDK image to compile and package the JAR
# ─────────────────────────────────────────────────────────────────────────────
FROM maven:3.9.9-eclipse-temurin-21 AS build

WORKDIR /app

COPY docker/maven-settings.xml ./maven-settings.xml
ENV MAVEN_OPTS="-Dmaven.wagon.http.retryHandler.count=6 -Dmaven.wagon.http.retryHandler.class=standard -Dmaven.wagon.httpconnectionManager.ttlSeconds=120 -Daether.connector.requestTimeout=600000 -Daether.connector.connectTimeout=60000 -Dmaven.wagon.rto=600000"

# The service depends on the shared contract module, so the build context is the
# repository root and the contract is installed first.
COPY api-contract/pom.xml ./api-contract/pom.xml
COPY api-contract/src ./api-contract/src
RUN --mount=type=cache,target=/root/.m2,sharing=locked mvn -B -s ./maven-settings.xml -f api-contract/pom.xml install -DskipTests

COPY auth-service/pom.xml ./auth-service/pom.xml

COPY auth-service/src ./auth-service/src
RUN --mount=type=cache,target=/root/.m2,sharing=locked mvn -B -s ./maven-settings.xml -f auth-service/pom.xml package -DskipTests

# ─────────────────────────────────────────────────────────────────────────────
# Stage 2 — Run
# Uses a minimal JRE Alpine image — much smaller than the build image
# Build image: ~700MB   →   Runtime image: ~200MB
# ─────────────────────────────────────────────────────────────────────────────
FROM eclipse-temurin:21-jre-alpine

WORKDIR /app

# Create a non-root user for security
RUN addgroup -S appgroup && adduser -S appuser -G appgroup

# Copy only the compiled JAR from the build stage
COPY --from=build /app/auth-service/target/*.jar app.jar

# Give ownership to non-root user
RUN chown appuser:appgroup app.jar

# Avatar upload directory, writable by the non-root user; named volumes copy this ownership on first init
RUN mkdir -p /app/uploads && chown appuser:appgroup /app/uploads

USER appuser

# Expose the port (overridden per service in docker-compose)
EXPOSE 8080

# JVM tuning flags:
#   -XX:+UseContainerSupport        → respects Docker CPU/memory limits
#   -XX:MaxRAMPercentage=75.0       → use 75% of container RAM for heap
#   -Djava.security.egd=...         → faster startup (avoids entropy issues)
ENTRYPOINT ["java", \
  "-XX:+UseContainerSupport", \
  "-XX:MaxRAMPercentage=75.0", \
  "-Djava.security.egd=file:/dev/./urandom", \
  "-jar", "app.jar"]
