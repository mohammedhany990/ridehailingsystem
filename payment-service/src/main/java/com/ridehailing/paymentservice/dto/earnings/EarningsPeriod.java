package com.ridehailing.paymentservice.dto.earnings;

/** Inclusive calendar-date range the summary was computed for, in ISO form. */
public record EarningsPeriod(String from, String to) {
}
