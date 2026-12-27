package com.ridehailing.contract;

public enum LocationCode implements ApiCode {

    LOCATION_UPDATED("LOCATION_UPDATED"),
    LOCATION_UPDATED_BROADCAST_FAILED("LOCATION_UPDATED_BROADCAST_FAILED"),
    NEARBY_DRIVERS_FETCHED("LOCATION_NEARBY_DRIVERS_FETCHED"),
    HISTORY_FETCHED("LOCATION_HISTORY_FETCHED"),
    HEARTBEAT_UPDATED("LOCATION_HEARTBEAT_UPDATED"),
    DRIVER_REMOVED("LOCATION_DRIVER_REMOVED"),
    LOCATION_FETCHED("LOCATION_FETCHED"),
    DRIVER_NOT_FOUND("LOCATION_DRIVER_NOT_FOUND"),
    REQUEST_INVALID("LOCATION_REQUEST_INVALID");

    private final String value;

    LocationCode(String value) {
        this.value = value;
    }

    @Override
    public String value() {
        return value;
    }
}
