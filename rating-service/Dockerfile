# ── Build stage ───────────────────────────────────────────────────────────────
FROM eclipse-temurin:21-jdk-alpine AS build
WORKDIR /app
COPY rating-service/mvnw ./mvnw
COPY rating-service/pom.xml ./pom.xml
COPY rating-service/.mvn .mvn
COPY api-contract/pom.xml ./api-contract/pom.xml
COPY api-contract/src ./api-contract/src
RUN chmod +x mvnw && ./mvnw -B -q -f api-contract/pom.xml install -DskipTests
RUN ./mvnw dependency:resolve -B -q 2>/dev/null || true
COPY rating-service/src src
RUN ./mvnw package -DskipTests -B -q

# ── Runtime stage ─────────────────────────────────────────────────────────────
FROM eclipse-temurin:21-jre-alpine
WORKDIR /app
RUN addgroup --system app && adduser --system --ingroup app app
COPY --from=build /app/target/*.jar app.jar
USER app
EXPOSE 8088
ENTRYPOINT ["java", "-jar", "app.jar"]
