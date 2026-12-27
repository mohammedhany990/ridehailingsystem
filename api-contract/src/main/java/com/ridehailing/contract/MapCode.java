package com.ridehailing.contract;

public enum MapCode implements ApiCode {

    ROUTE_CALCULATED("MAP_ROUTE_CALCULATED"),
    PLACES_FOUND("MAP_PLACES_FOUND"),
    PLACE_FOUND("MAP_PLACE_FOUND");

    private final String value;

    MapCode(String value) {
        this.value = value;
    }

    @Override
    public String value() {
        return value;
    }
}
