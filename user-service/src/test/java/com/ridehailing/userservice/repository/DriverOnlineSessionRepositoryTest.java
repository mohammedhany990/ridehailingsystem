package com.ridehailing.userservice.repository;

import com.ridehailing.userservice.entity.DriverOnlineSession;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.jdbc.AutoConfigureTestDatabase;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;
import org.springframework.test.context.TestPropertySource;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Boots the repository so the online-session query is parsed by Hibernate the way it is in
 * production, and checks that an open session (still online) is found for a window that has
 * not ended yet.
 */
@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.ANY)
@TestPropertySource(properties = {
        "eureka.client.enabled=false",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "spring.datasource.url=jdbc:h2:mem:online_sessions;DB_CLOSE_DELAY=-1;MODE=PostgreSQL"
})
class DriverOnlineSessionRepositoryTest {

    @Autowired
    private DriverOnlineSessionRepository repository;

    @Test
    void findsSessionsThatOverlapTheWindowAndIgnoresTheRest() {
        UUID driver = UUID.randomUUID();
        UUID otherDriver = UUID.randomUUID();
        Instant base = Instant.parse("2026-12-28T06:00:00Z");

        DriverOnlineSession inside = repository.save(session(driver, base, base.plusSeconds(3600)));
        DriverOnlineSession stillOpen = repository.save(session(driver, base.plusSeconds(7200), null));
        repository.save(session(driver, base.minusSeconds(86_400), base.minusSeconds(82_800)));
        repository.save(session(otherDriver, base, base.plusSeconds(3600)));

        List<DriverOnlineSession> overlapping = repository.findOverlapping(
                driver, base.minusSeconds(60), base.plusSeconds(10_800));

        assertThat(overlapping).extracting(DriverOnlineSession::getId)
                .containsExactlyInAnyOrder(inside.getId(), stillOpen.getId());
        assertThat(repository.findFirstByDriverIdAndEndedAtIsNullOrderByStartedAtDesc(driver))
                .isPresent()
                .get()
                .extracting(DriverOnlineSession::getId)
                .isEqualTo(stillOpen.getId());
    }

    private static DriverOnlineSession session(UUID driverId, Instant start, Instant end) {
        return DriverOnlineSession.builder()
                .driverId(driverId)
                .startedAt(start)
                .endedAt(end)
                .createdAt(start)
                .build();
    }
}
