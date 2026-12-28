package com.ridehailing.paymentservice.dto;

import java.math.BigDecimal;

public record MoneySettings(
        BigDecimal commissionPercent
) {
}
