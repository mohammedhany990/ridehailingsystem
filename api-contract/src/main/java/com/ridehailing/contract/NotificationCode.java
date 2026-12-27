package com.ridehailing.contract;

public enum NotificationCode implements ApiCode {

    NOTIFICATIONS_RETRIEVED("NOTIFICATION_LIST_FETCHED"),
    UNREAD_COUNT("NOTIFICATION_UNREAD_COUNT"),
    MARKED_READ("NOTIFICATION_MARKED_READ"),
    ALL_MARKED_READ("NOTIFICATION_ALL_MARKED_READ"),
    NOTIFICATION_NOT_FOUND("NOTIFICATION_NOT_FOUND");

    private final String value;

    NotificationCode(String value) {
        this.value = value;
    }

    @Override
    public String value() {
        return value;
    }
}
