# syntax=docker/dockerfile:1.7
# ── Build stage ───────────────────────────────────────────────────────────────
FROM eclipse-temurin:21-jdk-alpine AS build
WORKDIR /app

COPY docker/maven-settings.xml ./maven-settings.xml
ENV MAVEN_OPTS="-Dmaven.wagon.http.retryHandler.count=6 -Dmaven.wagon.http.retryHandler.class=standard -Dmaven.wagon.httpconnectionManager.ttlSeconds=120 -Daether.connector.requestTimeout=600000 -Daether.connector.connectTimeout=60000 -Dmaven.wagon.rto=600000"
COPY config-server/mvnw ./mvnw
COPY config-server/pom.xml ./pom.xml
COPY config-server/.mvn .mvn
COPY config-server/src src
RUN --mount=type=cache,target=/root/.m2 ./mvnw -s ./maven-settings.xml package -DskipTests -B -q

# ── Runtime stage ─────────────────────────────────────────────────────────────
FROM eclipse-temurin:21-jre-alpine
WORKDIR /app
RUN addgroup --system app && adduser --system --ingroup app app
COPY --from=build /app/target/*.jar app.jar
USER app
EXPOSE 8889
ENTRYPOINT ["java", "-jar", "app.jar"]
