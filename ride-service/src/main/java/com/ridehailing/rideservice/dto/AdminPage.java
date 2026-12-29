package com.ridehailing.rideservice.dto;

import java.util.List;

public record AdminPage<T>(
        List<T> items,
        long total,
        int page,
        int size
) {
}
