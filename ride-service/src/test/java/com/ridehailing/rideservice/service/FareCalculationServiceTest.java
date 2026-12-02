package com.ridehailing.rideservice.service;

import com.ridehailing.rideservice.client.PricingClient;
import com.ridehailing.rideservice.entity.Fare;
import com.ridehailing.rideservice.entity.Ride;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;

class FareCalculationServiceTest {

    private FareCalculationService service() {
        FareCalculationService s = new FareCalculationService(mock(PricingClient.class));
        s.setMinimumFare(new BigDecimal("35.00"));
        return s;
    }

    @Test
    void fallbackFareOfAShortTripIsRaisedToTheMinimumFare() {
        Fare fare = service().pricingFallback(Ride.builder().build(), 1.9, 5, new RuntimeException("down"));

        assertThat(fare.getTotalAmount()).isEqualByComparingTo("35.00");
    }

    @Test
    void fallbackFareOfALongTripIsUnchanged() {
        Fare fare = service().pricingFallback(Ride.builder().build(), 20, 30, new RuntimeException("down"));

        assertThat(fare.getTotalAmount()).isEqualByComparingTo("110.00");
    }
}
