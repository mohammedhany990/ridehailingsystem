package com.ridehailing.paymentservice.service;

import com.stripe.Stripe;
import com.stripe.model.PaymentIntent;
import com.stripe.net.RequestOptions;
import com.stripe.param.PaymentIntentCreateParams;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;

@Slf4j
@Component
@ConditionalOnProperty(name = "stripe.enabled", havingValue = "true")
public class StripeGatewayImpl implements StripeGateway {

    public StripeGatewayImpl(@Value("${stripe.secret-key}") String secretKey) {
        Stripe.apiKey = secretKey;
        Stripe.setConnectTimeout(8000);
        Stripe.setReadTimeout(15000);
        Stripe.setMaxNetworkRetries(0);
    }

    @Override
    public GatewayIntent createPaymentIntent(BigDecimal amount, String currency, String idempotencyKey) {
        try {
            long amountInMinor = amount.movePointRight(2).longValueExact();
            PaymentIntentCreateParams params = PaymentIntentCreateParams.builder()
                    .setAmount(amountInMinor)
                    .setCurrency(currency.toLowerCase())
                    .setAutomaticPaymentMethods(
                            PaymentIntentCreateParams.AutomaticPaymentMethods.builder()
                                    .setEnabled(true)
                                    .build()
                    )
                    .build();
            PaymentIntent intent = PaymentIntent.create(
                    params,
                    RequestOptions.builder().setIdempotencyKey(idempotencyKey).build()
            );
            return new GatewayIntent(intent.getId(), intent.getClientSecret());
        } catch (com.stripe.exception.StripeException e) {
            log.warn("Stripe PaymentIntent creation failed: code={} message={}", e.getCode(), e.getMessage());
            throw new IllegalStateException(friendlyMessage(e.getCode()), e);
        } catch (Exception e) {
            log.warn("Stripe PaymentIntent creation failed: {}", e.toString());
            throw new IllegalStateException(GENERIC_MESSAGE, e);
        }
    }

    static final String GENERIC_MESSAGE = "We could not start the card payment. Please try again in a moment.";
    static final String TOO_SMALL_MESSAGE = "This ride total is below the minimum amount a card payment allows. No charge was made.";

    static String friendlyMessage(String stripeCode) {
        return "amount_too_small".equals(stripeCode) ? TOO_SMALL_MESSAGE : GENERIC_MESSAGE;
    }

    @Override
    public String retrieveStatus(String paymentIntentId) {
        try {
            return PaymentIntent.retrieve(paymentIntentId).getStatus();
        } catch (Exception e) {
            log.warn("Stripe retrieve failed: {}", e.toString());
            throw new IllegalStateException("We could not check the payment status. Please try again in a moment.", e);
        }
    }

    @Override
    public String resumeClientSecret(String paymentIntentId) {
        if (paymentIntentId == null || paymentIntentId.isBlank()) {
            return null;
        }
        try {
            return PaymentIntent.retrieve(paymentIntentId).getClientSecret();
        } catch (Exception e) {
            log.warn("Stripe intent resume failed: {}", e.toString());
            return null;
        }
    }

    @Override
    public boolean enabled() {
        return true;
    }
}
