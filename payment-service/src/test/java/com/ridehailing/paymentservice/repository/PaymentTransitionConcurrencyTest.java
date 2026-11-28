package com.ridehailing.paymentservice.repository;

import com.ridehailing.paymentservice.entity.Payment;
import com.ridehailing.paymentservice.entity.PaymentStatus;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.jdbc.AutoConfigureTestDatabase;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.test.context.TestPropertySource;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.ANY)
@TestPropertySource(properties = {
        "eureka.client.enabled=false",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "spring.datasource.url=jdbc:h2:mem:paytx;DB_CLOSE_DELAY=-1;MODE=PostgreSQL"
})
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class PaymentTransitionConcurrencyTest {

    @Autowired
    PaymentRepository repository;

    private Payment newPayment(UUID rideId) {
        return repository.save(Payment.builder()
                .id(UUID.randomUUID()).rideId(rideId).riderId(UUID.randomUUID())
                .amount(BigDecimal.TEN).currency("EGP")
                .status(PaymentStatus.PENDING).createdAt(Instant.now()).build());
    }

    @Test
    void onlyOneOfManyConcurrentConfirmationsWinsTheTransition() throws Exception {
        Payment payment = newPayment(UUID.randomUUID());
        int threads = 32;
        ExecutorService pool = Executors.newFixedThreadPool(threads);
        CountDownLatch ready = new CountDownLatch(threads);
        CountDownLatch go = new CountDownLatch(1);
        List<Future<Integer>> futures = new ArrayList<>();
        for (int i = 0; i < threads; i++) {
            futures.add(pool.submit(() -> {
                ready.countDown();
                go.await();
                return repository.transition(
                        payment.getId(),
                        List.of(PaymentStatus.PENDING, PaymentStatus.REQUIRES_CONFIRMATION, PaymentStatus.FAILED),
                        PaymentStatus.SUCCEEDED,
                        Instant.now());
            }));
        }
        ready.await();
        go.countDown();
        int winners = 0;
        for (Future<Integer> f : futures) {
            winners += f.get(30, TimeUnit.SECONDS);
        }
        pool.shutdown();
        assertThat(pool.awaitTermination(10, TimeUnit.SECONDS)).isTrue();

        assertThat(winners).isEqualTo(1);
        assertThat(repository.findById(payment.getId()).orElseThrow().getStatus())
                .isEqualTo(PaymentStatus.SUCCEEDED);
    }

    @Test
    void secondPaymentForTheSameRideIsRejectedByTheDatabase() {
        UUID rideId = UUID.randomUUID();
        newPayment(rideId);
        assertThatThrownBy(() -> newPayment(rideId)).isInstanceOf(DataIntegrityViolationException.class);
    }
}
