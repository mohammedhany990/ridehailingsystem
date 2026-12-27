package com.ridehailing.contract;

public enum PricingCode implements ApiCode {

    FARE_ESTIMATED("PRICING_FARE_ESTIMATED"),
    FARE_CALCULATED("PRICING_FARE_CALCULATED"),
    PROMO_VALIDATION("PRICING_PROMO_VALIDATION"),
    FARE_FOUND("PRICING_FARE_FOUND"),
    FARE_NOT_FOUND("PRICING_FARE_NOT_FOUND"),
    PROMO_INVALID("PRICING_PROMO_INVALID");

    private final String value;

    PricingCode(String value) {
        this.value = value;
    }

    @Override
    public String value() {
        return value;
    }
}
