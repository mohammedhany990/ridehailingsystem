# ── Build stage ───────────────────────────────────────────────────────────────
FROM eclipse-temurin:21-jdk-alpine AS build
WORKDIR /app
COPY notification-service/mvnw ./mvnw
COPY notification-service/pom.xml ./pom.xml
COPY notification-service/.mvn .mvn
COPY api-contract/pom.xml ./api-contract/pom.xml
COPY api-contract/src ./api-contract/src
RUN chmod +x mvnw && ./mvnw -B -q -f api-contract/pom.xml install -DskipTests
RUN ./mvnw dependency:resolve -B -q 2>/dev/null || true
COPY notification-service/src src
RUN ./mvnw package -DskipTests -B -q

# ── Runtime stage ─────────────────────────────────────────────────────────────
FROM eclipse-temurin:21-jre-alpine
WORKDIR /app
RUN addgroup --system app && adduser --system --ingroup app app
COPY --from=build /app/target/*.jar app.jar
USER app
EXPOSE 8090
ENTRYPOINT ["java", "-jar", "app.jar"]
