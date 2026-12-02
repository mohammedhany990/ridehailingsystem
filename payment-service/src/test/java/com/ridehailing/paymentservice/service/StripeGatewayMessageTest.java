package com.ridehailing.paymentservice.service;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class StripeGatewayMessageTest {

    @Test
    void amountTooSmallGetsAPlainMessageWithoutStripeJargon() {
        String m = StripeGatewayImpl.friendlyMessage("amount_too_small");
        assertThat(m).contains("minimum amount").doesNotContainIgnoringCase("stripe").doesNotContain("cents");
    }

    @Test
    void anyOtherFailureGetsTheGenericMessage() {
        assertThat(StripeGatewayImpl.friendlyMessage("card_declined")).isEqualTo(StripeGatewayImpl.GENERIC_MESSAGE);
        assertThat(StripeGatewayImpl.friendlyMessage(null)).isEqualTo(StripeGatewayImpl.GENERIC_MESSAGE);
        assertThat(StripeGatewayImpl.GENERIC_MESSAGE).doesNotContainIgnoringCase("stripe");
    }
}
