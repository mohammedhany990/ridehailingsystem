package com.ridehailing.paymentservice.service;

import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.util.UUID;

@Slf4j
@Component
@ConditionalOnProperty(name = "stripe.enabled", havingValue = "false", matchIfMissing = true)
public class SimulatedStripeGateway implements StripeGateway {

    @Override
    public GatewayIntent createPaymentIntent(BigDecimal amount, String currency, String idempotencyKey) {
        return new GatewayIntent("sim_pi_" + UUID.randomUUID().toString().replace("-", "").substring(0, 24), null);
    }

    @Override
    public String retrieveStatus(String paymentIntentId) {
        return "succeeded";
    }

    @Override
    public String refund(String paymentIntentId, BigDecimal amount, String idempotencyKey) {
        return "sim_re_" + UUID.randomUUID().toString().replace("-", "").substring(0, 24);
    }

    @Override
    public String resumeClientSecret(String paymentIntentId) {
        return null;
    }

    @Override
    public boolean enabled() {
        return false;
    }
}
