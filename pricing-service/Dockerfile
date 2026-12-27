# syntax=docker/dockerfile:1.7
# ── Build stage ───────────────────────────────────────────────────────────────
FROM eclipse-temurin:21-jdk-alpine AS build
WORKDIR /app
COPY pricing-service/mvnw ./mvnw
COPY pricing-service/pom.xml ./pom.xml
COPY pricing-service/.mvn .mvn
COPY api-contract/pom.xml ./api-contract/pom.xml
COPY api-contract/src ./api-contract/src
RUN --mount=type=cache,target=/root/.m2 chmod +x mvnw && ./mvnw -B -q -f api-contract/pom.xml install -DskipTests
COPY pricing-service/src src
RUN --mount=type=cache,target=/root/.m2 ./mvnw package -DskipTests -B -q

# ── Runtime stage ─────────────────────────────────────────────────────────────
FROM eclipse-temurin:21-jre-alpine
WORKDIR /app
RUN addgroup --system app && adduser --system --ingroup app app
COPY --from=build /app/target/*.jar app.jar
USER app
EXPOSE 8087
ENTRYPOINT ["java", "-jar", "app.jar"]
