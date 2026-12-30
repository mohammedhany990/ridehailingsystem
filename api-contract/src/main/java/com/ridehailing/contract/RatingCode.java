package com.ridehailing.contract;

public enum RatingCode implements ApiCode {

    RATING_SUBMITTED("RATING_SUBMITTED"),
    RATINGS_FETCHED("RATING_LIST_FETCHED"),
    RATING_SUMMARY_FETCHED("RATING_SUMMARY_FETCHED"),
    SELF_RATING_NOT_ALLOWED("RATING_SELF_NOT_ALLOWED"),
    NOT_A_PARTICIPANT("RATING_NOT_PARTICIPANT"),
    ALREADY_RATED("RATING_ALREADY_SUBMITTED"),
    RATING_STATE_INVALID("RATING_STATE_INVALID");

    private final String value;

    RatingCode(String value) {
        this.value = value;
    }

    @Override
    public String value() {
        return value;
    }
}
