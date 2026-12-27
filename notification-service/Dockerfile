# syntax=docker/dockerfile:1.7
# ── Build stage ───────────────────────────────────────────────────────────────
FROM eclipse-temurin:21-jdk-alpine AS build
WORKDIR /app

COPY docker/maven-settings.xml ./maven-settings.xml
ENV MAVEN_OPTS="-Dmaven.wagon.http.retryHandler.count=6 -Dmaven.wagon.http.retryHandler.class=standard -Dmaven.wagon.httpconnectionManager.ttlSeconds=120 -Daether.connector.requestTimeout=600000 -Daether.connector.connectTimeout=60000 -Dmaven.wagon.rto=600000"
COPY notification-service/mvnw ./mvnw
COPY notification-service/pom.xml ./pom.xml
COPY notification-service/.mvn .mvn
COPY api-contract/pom.xml ./api-contract/pom.xml
COPY api-contract/src ./api-contract/src
RUN --mount=type=cache,target=/root/.m2 chmod +x mvnw && ./mvnw -B -s ./maven-settings.xml -q -f api-contract/pom.xml install -DskipTests
COPY notification-service/src src
RUN --mount=type=cache,target=/root/.m2 ./mvnw -s ./maven-settings.xml package -DskipTests -B -q

# ── Runtime stage ─────────────────────────────────────────────────────────────
FROM eclipse-temurin:21-jre-alpine
WORKDIR /app
RUN addgroup --system app && adduser --system --ingroup app app
COPY --from=build /app/target/*.jar app.jar
USER app
EXPOSE 8090
ENTRYPOINT ["java", "-jar", "app.jar"]
