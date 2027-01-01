package com.ridehailing.paymentservice.controller;

import com.ridehailing.paymentservice.dto.PaymentResponse;
import com.ridehailing.paymentservice.entity.Payment;
import com.ridehailing.paymentservice.entity.PaymentStatus;
import com.ridehailing.paymentservice.service.PaymentService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.security.oauth2.jwt.Jwt;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** The rider's own charges: the caller's id comes from the token, never from the request. */
@ExtendWith(MockitoExtension.class)
class RiderPaymentsEndpointTest {

    @Mock
    private PaymentService paymentService;

    @InjectMocks
    private PaymentController controller;

    private Jwt tokenFor(UUID userId) {
        return Jwt.withTokenValue("token").header("alg", "HS256")
                .subject("rider@e2e.test").claim("userId", userId.toString()).build();
    }

    private Payment payment(UUID riderId, String method) {
        Payment p = new Payment();
        p.setId(UUID.randomUUID());
        p.setRideId(UUID.randomUUID());
        p.setRiderId(riderId);
        p.setAmount(new BigDecimal("35.00"));
        p.setCurrency("EGP");
        p.setStatus(PaymentStatus.SUCCEEDED);
        p.setPaymentMethod(method);
        p.setCreatedAt(Instant.parse("2027-01-01T06:00:00Z"));
        return p;
    }

    @Test
    void myPaymentsReadsTheRiderFromTheTokenAndNothingElse() {
        UUID caller = UUID.randomUUID();
        when(paymentService.historyForRider(caller, PageRequest.of(0, 20)))
                .thenReturn(new PageImpl<>(List.of(PaymentResponse.from(payment(caller, "CARD")))));

        var response = controller.myPayments(tokenFor(caller), 0, 20);

        assertEquals(200, response.getStatusCode().value());
        assertEquals(1, response.getBody().getData().getContent().size());
        assertEquals(caller, response.getBody().getData().getContent().get(0).riderId());
        verify(paymentService).historyForRider(caller, PageRequest.of(0, 20));
    }

    @Test
    void aChargeCarriesItsRideAmountCurrencyMethodStatusAndTime() {
        UUID caller = UUID.randomUUID();
        Payment own = payment(caller, "CARD");

        PaymentResponse row = PaymentResponse.from(own);

        assertEquals(own.getRideId(), row.rideId());
        assertEquals(new BigDecimal("35.00"), row.amount());
        assertEquals("EGP", row.currency());
        assertEquals("CARD", row.paymentMethod());
        assertEquals("SUCCEEDED", row.status());
        assertEquals(own.getCreatedAt(), row.createdAt());
    }

    @Test
    void thePageSizeTheCallerAsksForIsThePageSizeTheServiceGets() {
        UUID caller = UUID.randomUUID();
        when(paymentService.historyForRider(caller, PageRequest.of(2, 5)))
                .thenReturn(new PageImpl<>(List.of(PaymentResponse.from(payment(caller, "CASH")))));

        controller.myPayments(tokenFor(caller), 2, 5);

        verify(paymentService).historyForRider(caller, PageRequest.of(2, 5));
    }
}
