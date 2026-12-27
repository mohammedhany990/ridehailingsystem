package com.ridehailing.notificationservice.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;

import java.util.LinkedHashMap;
import java.util.Map;

public final class NotificationParameters {

    private static final ObjectMapper MAPPER = new ObjectMapper();

    private NotificationParameters() {
    }

    public static Map<String, String> of(String... namesAndValues) {
        Map<String, String> params = new LinkedHashMap<>();
        for (int i = 0; i + 1 < namesAndValues.length; i += 2) {
            if (namesAndValues[i + 1] != null && !namesAndValues[i + 1].isBlank()) {
                params.put(namesAndValues[i], namesAndValues[i + 1]);
            }
        }
        return params;
    }

    public static String write(Map<String, String> params) {
        if (params == null || params.isEmpty()) {
            return null;
        }
        try {
            return MAPPER.writeValueAsString(params);
        } catch (Exception e) {
            throw new IllegalStateException("Could not store notification parameters", e);
        }
    }

    public static Map<String, String> read(String stored) {
        if (stored == null || stored.isBlank()) {
            return Map.of();
        }
        try {
            return MAPPER.readValue(stored, new TypeReference<LinkedHashMap<String, String>>() { });
        } catch (Exception e) {
            throw new IllegalStateException("Could not read notification parameters", e);
        }
    }
}
