package com.ridehailing.ratingservice.service;

import com.ridehailing.contract.ApiResponse;
import com.ridehailing.ratingservice.dto.RatingResponse;
import com.ridehailing.ratingservice.dto.SubmitRatingRequest;
import com.ridehailing.ratingservice.entity.PartyType;
import com.ridehailing.ratingservice.repository.RatingRepository;
import com.ridehailing.ratingservice.client.RideClient;
import com.ridehailing.ratingservice.client.RideEnvelope;
import org.junit.jupiter.api.Test;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.jdbc.AutoConfigureTestDatabase;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.TestPropertySource;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;

@DataJpaTest
@Import(RatingService.class)
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.ANY)
@TestPropertySource(properties = {
        "eureka.client.enabled=false",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "spring.datasource.url=jdbc:h2:mem:rating;DB_CLOSE_DELAY=-1;MODE=PostgreSQL"
})
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class RatingConcurrencyTest {

    @Autowired
    RatingService ratingService;

    @Autowired
    RatingRepository ratingRepository;

    @MockitoBean
    RideClient rideClient;

    @MockitoBean
    com.ridehailing.ratingservice.client.AuthClient authClient;

    @MockitoBean
    com.ridehailing.ratingservice.client.UserClient userClient;

    @Test
    void concurrentDuplicateRatingsFromTheSameRaterCreateExactlyOneRow() throws Exception {
        UUID rideId = UUID.randomUUID();
        UUID rater = UUID.randomUUID();
        UUID ratee = UUID.randomUUID();
        int threads = 24;
        RideEnvelope envelope = new RideEnvelope();
        RideEnvelope.RideView view = new RideEnvelope.RideView();
        view.setId(rideId);
        view.setRiderId(rater);
        view.setDriverId(ratee);
        view.setStatus("COMPLETED");
        envelope.setSuccess(true);
        envelope.setData(view);
        when(rideClient.getRide(any(), any())).thenReturn(envelope);

        ExecutorService pool = Executors.newFixedThreadPool(threads);
        CountDownLatch ready = new CountDownLatch(threads);
        CountDownLatch go = new CountDownLatch(1);
        List<Future<ApiResponse<RatingResponse>>> futures = new ArrayList<>();
        for (int i = 0; i < threads; i++) {
            futures.add(pool.submit(() -> {
                SubmitRatingRequest request = new SubmitRatingRequest();
                request.setRideId(rideId);
                request.setRateeId(ratee);
                request.setRateeType(PartyType.DRIVER);
                request.setRating(5);
                ready.countDown();
                go.await();
                return ratingService.submitRating(rater, PartyType.RIDER, request, "Bearer t");
            }));
        }
        ready.await();
        go.countDown();

        long accepted = 0;
        for (Future<ApiResponse<RatingResponse>> f : futures) {
            if (f.get(30, TimeUnit.SECONDS).isSuccess()) {
                accepted++;
            }
        }
        pool.shutdown();
        assertThat(pool.awaitTermination(10, TimeUnit.SECONDS)).isTrue();

        assertThat(accepted).isEqualTo(1);
        assertThat(ratingRepository.findByRideId(rideId)).hasSize(1);
    }
}
